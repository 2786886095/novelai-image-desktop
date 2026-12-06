import { createHash } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const axiosGet = vi.hoisted(() => vi.fn());

vi.mock("axios", () => ({ default: { get: axiosGet } }));
vi.mock("./gallery-network", async () => {
  const actual = await vi.importActual<typeof import("./gallery-network")>("./gallery-network");
  return { ...actual };
});
vi.mock("./proxy", () => ({ proxyConfig: () => ({}), proxyConfigForUrl: async () => ({ proxy: false }) }));
vi.mock("./store", () => ({ getSettings: () => ({ proxyMode: "direct" }), setSetting: vi.fn() }));

import { clearOnlineGalleryDataCache, getOnlineGalleryDetail, searchOnlineGallery, readNaxGallery } from "./online-gallery";

beforeEach(() => {
  clearOnlineGalleryDataCache();
  axiosGet.mockReset();
});

describe("online gallery adapters", () => {
  it("normalizes Safebooru search and detail into one source-neutral shape", async () => {
    const post = {
      id: 42,
      rating: "g",
      preview_file_url: "https://cdn.donmai.us/180x180/demo.jpg",
      large_file_url: "https://cdn.donmai.us/sample/demo.jpg",
      file_url: "https://cdn.donmai.us/original/demo.jpg",
      image_width: 832,
      image_height: 1216,
      tag_string: "1girl solo smile",
      tag_string_artist: "artist_name",
      tag_string_character: "character_name",
      tag_string_copyright: "series_name",
      tag_string_general: "1girl solo smile",
      tag_string_meta: "highres",
      score: 8,
      fav_count: 3,
    };
    axiosGet.mockImplementation(async (url: string) => url.includes("/counts/posts.json")
      ? { data: { counts: { posts: 25 } } }
      : { data: [post] });

    const page = await searchOnlineGallery({ source: "safebooru", page: 1, pageSize: 12, query: "smile", safeOnly: true });
    expect(page.items).toHaveLength(1);
    expect(page.pageSize).toBe(12);
    expect(page.total).toBe(25);
    expect(page.hasMore).toBe(true);
    expect(page.items[0]).toMatchObject({
      source: "safebooru",
      id: "42",
      prompt: "1girl, solo, smile",
      author: "artist_name",
    });
    expect(axiosGet).toHaveBeenCalledWith(
      "https://safebooru.donmai.us/posts.json",
      expect.objectContaining({ params: expect.objectContaining({ tags: "smile rating:g", limit: 12 }) }),
    );
    expect(axiosGet).toHaveBeenCalledWith(
      "https://safebooru.donmai.us/counts/posts.json",
      expect.objectContaining({ params: { tags: "smile rating:g" } }),
    );

    axiosGet.mockResolvedValueOnce({ data: post });
    const detail = await getOnlineGalleryDetail({ source: "safebooru", id: "42" });
    expect(detail.media[0]).toMatchObject({ width: 832, height: 1216 });
    expect(detail.item.tags.characters).toEqual(["character_name"]);
  });

  it("loads QuickTagCloud collections, entries, assets and details with manifest verification", async () => {
    const codex = {
      id: "demo",
      title: "演示图鉴",
      author: "Tester",
      version: "1.0",
      entries: [{
        id: "demo_1",
        title: "柔和日光",
        tags: "1girl, solo, soft lighting",
        negative: "lowres",
        path: ["光线"],
        image: "demo.jpg",
        original: "demo.png",
        imageWidth: 832,
        imageHeight: 1216,
        images: [{ path: "demo.jpg", original: "demo.png" }],
      }],
    };
    const bytes = Buffer.from(JSON.stringify(codex));
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const manifestEntry = { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
    axiosGet.mockImplementation(async (url: string) => {
      if (url.endsWith("/data-source.json")) return { data: { baseUrl: "https://assets.quicktagcloud.com/data", pointer: "current.json" } };
      if (url.endsWith("/data/current.json")) return { data: { release: "r-test", manifest: "releases/r-test/manifest.json" } };
      if (url.endsWith("/manifest.json")) return { data: { files: { "demo.json": manifestEntry } } };
      if (url.endsWith("/codexes.json")) return { data: [{ id: "demo", title: "演示图鉴", author: "Tester", version: "1.0", entryCount: 1, imagedCount: 1, cover: "demo.jpg" }] };
      if (url.endsWith("/media.json")) return { data: { baseUrl: "https://assets.quicktagcloud.com", imagePrefix: "images", originalPrefix: "originals" } };
      if (url.endsWith("/demo.json")) return { data: arrayBuffer };
      throw new Error(`Unexpected URL: ${url}`);
    });

    const collections = await searchOnlineGallery({ source: "quicktag", page: 1, safeOnly: true });
    expect(collections.items[0]).toMatchObject({ kind: "collection", id: "demo", title: "演示图鉴" });
    expect(collections.items[0].cover.previewUrl).toBe("https://assets.quicktagcloud.com/images/demo/demo.jpg");

    const entries = await searchOnlineGallery({ source: "quicktag", page: 1, collectionId: "demo", safeOnly: true });
    expect(entries.items[0]).toMatchObject({ id: "demo_1", prompt: "1girl, solo, soft lighting" });
    expect(entries.items[0].cover.downloadUrl).toBe("https://assets.quicktagcloud.com/originals/demo/demo.png");

    const detail = await getOnlineGalleryDetail({ source: "quicktag", collectionId: "demo", id: "demo_1" });
    expect(detail.negativePrompt).toBe("lowres");
    expect(detail.categoryPath).toEqual(["光线"]);
  });
});

it("loads and coalesces an allowed NAX chapter and rejects unknown collections before network",async()=>{
 const collection="danbooru-hair-tags-v5";
 const url="https://cdn.zele.st/data/NAX/Images/"+collection+"/side%2520bun.webp";
 axiosGet.mockResolvedValue({data:'<img src="'+url+'" alt="An image depicting side bun">'});
 const [a,b]=await Promise.all([readNaxGallery(collection,2),readNaxGallery(collection,2)]);
 expect(a.images).toEqual([{tag:"side bun",url}]);expect(a).toEqual(b);
 expect(axiosGet).toHaveBeenCalledExactlyOnceWith("https://nax.moe/?gallery="+collection+"&sort=date&page=2",expect.objectContaining({maxRedirects:0,responseType:"text"}));
 await expect(readNaxGallery("unknown",1)).rejects.toThrow("Unknown NAX collection");
 expect(axiosGet).toHaveBeenCalledTimes(1);
});

it("falls back Safebooru queries to Danbooru with rating:g when Safebooru returns HTTP 403", async () => {
  const post = {
    id: 99,
    rating: "g",
    preview_file_url: "https://cdn.donmai.us/180x180/safe.jpg",
    large_file_url: "https://cdn.donmai.us/sample/safe.jpg",
    file_url: "https://cdn.donmai.us/original/safe.jpg",
    image_width: 832,
    image_height: 1216,
    tag_string: "1girl solo",
    tag_string_artist: "demo_artist",
    tag_string_character: "",
    tag_string_copyright: "",
    tag_string_general: "1girl solo",
    tag_string_meta: "",
    score: 5,
    fav_count: 2,
  };
  axiosGet.mockImplementation(async (url: string) => {
    if (url.startsWith("https://safebooru.donmai.us")) {
      throw Object.assign(new Error("Request failed with status code 403"), { response: { status: 403 } });
    }
    if (url.includes("/counts/posts.json")) return { data: { counts: { posts: 10 } } };
    return { data: [post] };
  });

  const page = await searchOnlineGallery({ source: "safebooru", page: 1, pageSize: 12, query: "1girl", safeOnly: false });
  expect(page.items).toHaveLength(1);
  expect(page.items[0].source).toBe("safebooru");
  expect(axiosGet).toHaveBeenCalledWith(
    "https://danbooru.donmai.us/posts.json",
    expect.objectContaining({ params: expect.objectContaining({ tags: "1girl rating:g" }) }),
  );
});
