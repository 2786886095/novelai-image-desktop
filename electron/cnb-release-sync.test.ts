import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("CNB.cool release mirror workflow & script", () => {
  it("removes legacy Gitee mirror scripts and workflows", () => {
    for (const removed of [
      ".github/workflows/gitee-mirror.yml",
      ".github/workflows/sync-gitee-release.yml",
      "scripts/sync-gitee-release.mjs",
      "scripts/prepare-gitee-update.mjs",
      "scripts/prune-gitee-release-assets.mjs",
    ]) {
      expect(fs.existsSync(path.resolve(removed)), removed).toBe(false);
    }
  });

  it("uses CNB.cool official 3-step upload API and uploads metadata last", () => {
    const script = fs.readFileSync(path.resolve("scripts/sync-cnb-release.mjs"), "utf8");
    expect(script).toContain("https://api.cnb.cool");
    expect(script).toContain("langbai-studio/novelai-image-desktop");
    expect(script).toContain("/-/releases/");
    expect(script).toContain("/asset-upload-url");
    expect(script).toContain("overwrite: true");
    expect(script).toContain("ttl: 0");
    expect(script).toContain("verification.json");
    expect(script).toContain("latest.yml");
    expect(script).not.toContain("gitee.com");
  });

  it("hooks CNB.cool sync into both dedicated workflow and verified release publish job", () => {
    const workflow = fs.readFileSync(path.resolve(".github/workflows/cnb-mirror.yml"), "utf8");
    expect(workflow).toContain("CNB_TOKEN");
    expect(workflow).toContain("CNB_REPO: langbai-studio/novelai-image-desktop");
    expect(workflow).toContain("@cnb.cool/${CNB_REPO}.git");
    expect(workflow).toContain("scripts/sync-cnb-release.mjs");
    expect(workflow).not.toContain("gitee");

    const buildWorkflow = fs.readFileSync(path.resolve(".github/workflows/build.yml"), "utf8");
    expect(buildWorkflow).toContain("scripts/sync-cnb-release.mjs");
    expect(buildWorkflow).toContain("secrets.CNB_TOKEN");
  });
});
