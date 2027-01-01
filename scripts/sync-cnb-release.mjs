import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const token = process.env.CNB_TOKEN?.trim();
const repo = (process.env.CNB_REPO || "langbai-studio/novelai-image-desktop").trim().replace(/^\/+|\/+$/g, "");
const tag = (process.env.CNB_RELEASE_TAG || process.argv[2] || "").trim();
const apiBase = (process.env.CNB_API_BASE || "https://api.cnb.cool").replace(/\/+$/, "");
const webBase = (process.env.CNB_WEB_BASE || "https://cnb.cool").replace(/\/+$/, "");
const repoApi = `${apiBase}/${repo}`;

if (!token || !/^v\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(tag)) {
  throw new Error("CNB_TOKEN and a valid vX.Y.Z release tag are required");
}

function argsFor(name) {
  const values = [];
  for (let i = 3; i < process.argv.length; i += 1) {
    if (process.argv[i] === `--${name}` && process.argv[i + 1]) {
      values.push(process.argv[++i]);
    }
  }
  return values;
}

function singleArg(name) {
  const values = argsFor(name);
  return values.length > 0 ? values[values.length - 1] : "";
}

async function apiRequest(url, options = {}, attempts = 4, timeoutMs = 60_000) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.cnb.api+json, application/json",
          ...options.headers,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok || response.status === 404 || response.status === 409) {
        return response;
      }
      const detail = (await response.text()).slice(0, 600);
      throw new Error(`CNB API ${options.method || "GET"} ${url} -> HTTP ${response.status}: ${detail}`);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
  }
  throw lastError;
}

async function ensureRelease(releaseTitle, releaseBody) {
  const existingRes = await apiRequest(`${repoApi}/-/releases/tags/${encodeURIComponent(tag)}`, {}, 2);
  if (existingRes.ok) {
    const existing = await existingRes.json();
    if (existing?.id) {
      console.log(`Reusing existing CNB release ${tag} (id=${existing.id}).`);
      return existing;
    }
  }
  const createRes = await apiRequest(`${repoApi}/-/releases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tag_name: tag,
      target_commitish: tag,
      name: releaseTitle || `Langbai NovelAI Studio ${tag}`,
      body: releaseBody || `Langbai NovelAI Studio ${tag}\n\n中国大陆免登录高速镜像发行版（同步自 GitHub Releases）。`,
      draft: false,
      prerelease: false,
      make_latest: "true",
    }),
  });
  if (createRes.ok) {
    const created = await createRes.json();
    if (created?.id) {
      console.log(`Created CNB release ${tag} (id=${created.id}).`);
      return created;
    }
  }
  const recoverRes = await apiRequest(`${repoApi}/-/releases/tags/${encodeURIComponent(tag)}`, {}, 3);
  if (!recoverRes.ok) {
    throw new Error(`Failed to create or recover CNB release ${tag} (HTTP ${createRes.status})`);
  }
  return recoverRes.json();
}

async function putFile(uploadUrl, filePath, size, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Length": String(size),
        },
        body: createReadStream(filePath),
        duplex: "half",
        signal: AbortSignal.timeout(600_000),
      });
      if (response.ok) return;
      const detail = (await response.text()).slice(0, 400);
      throw new Error(`CNB asset PUT HTTP ${response.status}: ${detail}`);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        console.warn(`Retry ${attempt}/${attempts - 1} for ${basename(filePath)}: ${error.message}`);
        await new Promise((r) => setTimeout(r, attempt * 3000));
      }
    }
  }
  throw lastError;
}

async function uploadAsset(releaseId, filePath, existingAssets) {
  const name = basename(filePath);
  const info = await stat(filePath);
  if (!info.isFile() || info.size <= 0) {
    throw new Error(`Invalid release asset: ${filePath}`);
  }
  const existing = existingAssets.find((a) => a?.name === name);
  const isManifest = name === "latest.yml" || name === "verification.json";
  if (existing && Number(existing.size) === info.size && !isManifest) {
    console.log(`Skipping unchanged CNB asset ${name} (${info.size} bytes).`);
    return;
  }

  console.log(`Uploading ${name} (${(info.size / (1024 * 1024)).toFixed(2)} MiB)...`);
  const urlRes = await apiRequest(`${repoApi}/-/releases/${encodeURIComponent(releaseId)}/asset-upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      asset_name: name,
      size: info.size,
      overwrite: true,
      ttl: 0,
    }),
  });
  if (!urlRes.ok) {
    throw new Error(`Failed to request CNB upload URL for ${name}: HTTP ${urlRes.status}`);
  }
  const { upload_url: uploadUrl, verify_url: verifyUrl } = await urlRes.json();
  if (!uploadUrl || !verifyUrl) {
    throw new Error(`CNB asset-upload-url response missing upload_url/verify_url for ${name}`);
  }

  await putFile(uploadUrl, filePath, info.size);

  const verifyTarget = verifyUrl.includes("ttl=")
    ? verifyUrl
    : `${verifyUrl}${verifyUrl.includes("?") ? "&" : "?"}ttl=0`;
  const verifyRes = await apiRequest(verifyTarget, { method: "POST" }, 4, 60_000);
  if (!verifyRes.ok) {
    throw new Error(`CNB asset verification failed for ${name}: HTTP ${verifyRes.status}`);
  }
  console.log(`Uploaded and verified ${name} (${info.size} bytes).`);
}

const files = [];
for (const dirArg of argsFor("dir")) {
  const dirPath = resolve(dirArg);
  for (const entry of await readdir(dirPath, { withFileTypes: true })) {
    if (entry.isFile()) files.push(join(dirPath, entry.name));
  }
}
for (const fileArg of argsFor("file")) {
  files.push(resolve(fileArg));
}
const uniqueFiles = [...new Set(files)];
if (uniqueFiles.length === 0) {
  throw new Error("No release files supplied (--dir or --file)");
}

// Upload binaries first; upload manifests (`verification.json`, `latest.yml`) last
// so clients never observe a manifest pointing to missing binaries.
const manifestOrder = (filePath) => {
  const name = basename(filePath);
  if (name === "verification.json") return 1;
  if (name === "latest.yml") return 2;
  return 0;
};
uniqueFiles.sort((a, b) => manifestOrder(a) - manifestOrder(b) || basename(a).localeCompare(basename(b)));

const title = singleArg("title") || `Langbai NovelAI Studio ${tag}`;
const notesFile = singleArg("notes-file");
const body = notesFile
  ? await readFile(resolve(notesFile), "utf8")
  : `Langbai NovelAI Studio ${tag}\n\n中国大陆免登录高速镜像发行版（同步自 GitHub Releases）。`;

const release = await ensureRelease(title, body);
const releaseId = String(release.id);
const existingAssets = Array.isArray(release.assets) ? release.assets : [];

for (const filePath of uniqueFiles) {
  await uploadAsset(releaseId, filePath, existingAssets);
}

// Read back the release and verify every file + anonymous public access on latest.yml
const checkRes = await apiRequest(`${repoApi}/-/releases/tags/${encodeURIComponent(tag)}`, {}, 3);
if (!checkRes.ok) {
  throw new Error(`CNB release readback failed (HTTP ${checkRes.status})`);
}
const finalRelease = await checkRes.json();
const remoteAssets = Array.isArray(finalRelease.assets) ? finalRelease.assets : [];
for (const filePath of uniqueFiles) {
  const name = basename(filePath);
  const expectedSize = (await stat(filePath)).size;
  const found = remoteAssets.find((a) => a?.name === name);
  if (!found || Number(found.size) !== expectedSize) {
    throw new Error(`CNB asset readback mismatch for ${name}: expected ${expectedSize}, got ${found?.size}`);
  }
}

if (uniqueFiles.some((f) => basename(f) === "latest.yml")) {
  const publicUrl = `${webBase}/${repo}/-/releases/download/${encodeURIComponent(tag)}/latest.yml`;
  const anon = await fetch(publicUrl, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(30_000) });
  if (!anon.ok) {
    throw new Error(`Public anonymous CNB download check failed for ${publicUrl}: HTTP ${anon.status}`);
  }
  const yml = await anon.text();
  if (!/version\s*:/i.test(yml)) {
    throw new Error(`Public CNB latest.yml returned unexpected body (${yml.slice(0, 120)})`);
  }
  console.log(`Public anonymous CNB download verified: ${publicUrl}`);
}

console.log(`CNB_RELEASE_SYNCED ${webBase}/${repo}/-/releases/tag/${tag} (${uniqueFiles.length} assets)`);
