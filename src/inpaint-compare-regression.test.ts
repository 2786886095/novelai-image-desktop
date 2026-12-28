import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

describe("desktop inpaint comparison alignment, drag coordinates, and metadata-copy setting placement", () => {
  it("measures stageRef for InpaintCanvas compare divider drag and prevents self-comparison", () => {
    const inpaint = fs.readFileSync(path.join(root, "src", "InpaintCanvas.tsx"), "utf8");
    expect(inpaint).toContain("comparisonBeforeImage.fileUrl !== currentImage.fileUrl");
    expect(inpaint).toContain("compareRectRef.current ?? stageRef.current?.getBoundingClientRect()");
    expect(inpaint).toContain("compareRectRef.current = stageRef.current?.getBoundingClientRect()");
  });

  it("centers .inpaint-compare-after-clip and matches .inpaint-compare-img box sizing to .inpaint-base-img in both layouts", () => {
    for (const file of ["styles.css", "styles-redesign.css"]) {
      const css = fs.readFileSync(path.join(root, "src", file), "utf8");
      const clipMatch = css.match(/\.inpaint-compare-after-clip\s*\{[^}]*\}/s);
      const imgMatch = css.match(/\.inpaint-compare-img\s*\{[^}]*\}/s);
      expect(clipMatch, `${file} should define .inpaint-compare-after-clip`).not.toBeNull();
      expect(imgMatch, `${file} should define .inpaint-compare-img`).not.toBeNull();
      expect(clipMatch![0]).toContain("display: flex;");
      expect(clipMatch![0]).toContain("align-items: center;");
      expect(clipMatch![0]).toContain("justify-content: center;");
      expect(clipMatch![0]).toContain("contain: paint;");
      expect(imgMatch![0]).toContain("max-width: 100%;");
      expect(imgMatch![0]).toContain("max-height: 100%;");
      expect(imgMatch![0]).not.toMatch(/(?:^|[;\s])width:\s*100%/);
    }
  });

  it("places copyImageMetadata toggle in storage settings next to keepImageMetadata and guards self-comparison in ZoomableImageStage", () => {
    const app = fs.readFileSync(path.join(root, "src", "App.tsx"), "utf8");
    expect(app).toContain("compareBeforeImage.fileUrl !== image.fileUrl");

    const storageStart = app.indexOf('section === "storage"');
    const perfStart = app.indexOf('section === "performance"');
    expect(storageStart).toBeGreaterThan(-1);
    expect(perfStart).toBeGreaterThan(storageStart);

    const storageSlice = app.slice(storageStart, perfStart);
    const perfSlice = app.slice(perfStart, perfStart + 2500);
    expect(storageSlice).toContain('update("keepImageMetadata"');
    expect(storageSlice).toContain('update("copyImageMetadata"');
    expect(perfSlice).not.toContain('update("copyImageMetadata"');
  });
});
