import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DETECTIVE_SCRIPT_SPECS = [
  { name: "artist-detective-live.py", marker: "def configure_parameters" },
  { name: "artist-detective-check.py", marker: "DETECTIVE_CHECK_OK:" },
];

export const DETECTIVE_SCRIPTS_BUNDLE_RELATIVE = [
  "dist-electron",
  "electron",
  "ipc",
  "detective-scripts-bundle.json",
];

function sha256Hex(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

export function bundleDetectiveScripts(projectRoot = process.cwd()) {
  const root = path.resolve(projectRoot);
  const scripts = {};
  for (const spec of DETECTIVE_SCRIPT_SPECS) {
    const file = path.join(root, "scripts", spec.name);
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`Detective script must be a regular file: ${file}`);
    }
    const bytes = fs.readFileSync(file);
    if (!bytes.length) {
      throw new Error(`Detective script is empty: ${file}`);
    }
    if (!bytes.toString("utf8").includes(spec.marker)) {
      throw new Error(`Detective script missing expected marker (${spec.marker}): ${file}`);
    }
    scripts[spec.name] = {
      sha256: sha256Hex(bytes),
      bytes: bytes.length,
      base64: bytes.toString("base64"),
    };
  }
  const output = path.join(root, ...DETECTIVE_SCRIPTS_BUNDLE_RELATIVE);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const payload = `${JSON.stringify({ schema: 1, scripts }, null, 2)}\n`;
  const temp = `${output}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temp, payload, { encoding: "utf8", flag: "wx" });
  try {
    fs.renameSync(temp, output);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* ignore cleanup errors */ }
    throw error;
  }
  return { output, scripts };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const { output, scripts } = bundleDetectiveScripts(process.cwd());
  const summary = Object.entries(scripts)
    .map(([name, entry]) => `${name} (${entry.bytes} bytes, ${entry.sha256.slice(0, 12)})`)
    .join(", ");
  console.log(`DETECTIVE_SCRIPTS_BUNDLED ${output}: ${summary}`);
}
