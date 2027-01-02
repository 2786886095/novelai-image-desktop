import { afterEach, describe, expect, it, vi } from "vitest";
import { extensionsFromAccept, pickImageFileWithMemory } from "./picker-memory-client";

describe("picker-memory-client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses image accept strings to safe lowercase extensions", () => {
    expect(extensionsFromAccept("image/png,image/jpeg,image/webp")).toEqual(["png", "jpg", "jpeg", "webp"]);
    expect(extensionsFromAccept(".png,.webp")).toEqual(["png", "webp"]);
    expect(extensionsFromAccept(undefined)).toEqual(["png", "jpg", "jpeg", "webp"]);
  });

  it("returns handled=false when native IPC bridge is unavailable", async () => {
    vi.stubGlobal("window", {});
    const res = await pickImageFileWithMemory("preciseReference");
    expect(res).toEqual({ handled: false, file: null });
  });

  it("wraps IPC-returned bytes into a File for preciseReference and metadataRestore independently", async () => {
    const pickImageWithMemory = vi.fn().mockResolvedValue({
      ok: true,
      fileName: "char-ref.png",
      mimeType: "image/png",
      bytes: new Uint8Array([99, 137, 80, 78, 71, 99]).subarray(1, 5),
      lastModified: 123456789,
      filePath: "D:/refs/char-ref.png",
    });
    vi.stubGlobal("window", { naiDesktop: { pickImageWithMemory } });

    const picked = await pickImageFileWithMemory("preciseReference", {
      title: "精准参考",
      accept: "image/png,image/jpeg,image/webp",
    });

    expect(pickImageWithMemory).toHaveBeenCalledWith({
      slot: "preciseReference",
      title: "精准参考",
      extensions: ["png", "jpg", "jpeg", "webp"],
    });
    expect(picked.handled).toBe(true);
    expect(picked.file).toBeInstanceOf(File);
    expect(picked.file?.name).toBe("char-ref.png");
    expect(picked.file?.type).toBe("image/png");
    expect(picked.file?.lastModified).toBe(123456789);
    expect(new Uint8Array(await picked.file!.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
    const replacement = await pickImageFileWithMemory("metadataRestore", { title: "替换图片", accept: ".png" });
    expect(pickImageWithMemory).toHaveBeenLastCalledWith({ slot: "metadataRestore", title: "替换图片", extensions: ["png"] });
    expect(replacement.file?.name).toBe("char-ref.png");
    expect(replacement.file).not.toBe(picked.file);
  });

  it("distinguishes failed reads and rejected IPC from cancellation without starting a second picker", async () => {
    const pickImageWithMemory = vi.fn()
      .mockRejectedValueOnce(Error("IPC failure"))
      .mockResolvedValueOnce({ ok: false, message: "read failed" })
      .mockResolvedValueOnce({ ok: true, fileName: "empty.png", bytes: new Uint8Array() });
    vi.stubGlobal("window", { naiDesktop: { pickImageWithMemory } });
    for (let i = 0; i < 3; i++) {
      expect(await pickImageFileWithMemory("metadataRestore")).toEqual({ handled: true, file: null });
    }
  });

  it("returns canceled=true without fallback when the user cancels the native picker", async () => {
    const pickImageWithMemory = vi.fn().mockResolvedValue({ ok: false, canceled: true });
    vi.stubGlobal("window", { naiDesktop: { pickImageWithMemory } });

    const picked = await pickImageFileWithMemory("metadataRestore", { title: "选择图片" });
    expect(picked).toEqual({ handled: true, file: null, canceled: true });
  });
});
