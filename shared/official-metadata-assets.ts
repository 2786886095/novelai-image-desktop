/**
 * Public NovelAI Inspect importer assets pinned to deployment
 * 0e2c80e-49946815477-1 (2026-12-17). Only asset IDs, never images, cross the download
 * bridge. Updating this list requires reviewing the new source and hashes.
 */
export const OFFICIAL_METADATA_ASSETS = [
  { id: "png-text", url: "https://novelai.net/_next/static/chunks/0sm5a2g2lxx-j.js?dpl=0e2c80e-49946815477-1", bytes: 31494, sha256: "dab2cf6fa5bbc6516041eb55cfe44f4f14896e100781f9db41c1a72e66625b25", kind: "script" },
  { id: "exif", url: "https://novelai.net/_next/static/chunks/1yym5m2iv-e_d.js?dpl=0e2c80e-49946815477-1", bytes: 110285, sha256: "74e5d03803a5c9a8aacc21693621fe647b774bc52026fbeb150be377863f3e53", kind: "script" },
  { id: "importer", url: "https://novelai.net/_next/static/chunks/0msktz7va0lyy.js?dpl=0e2c80e-49946815477-1", bytes: 44354, sha256: "9c5aab32b4163b68892c2d878797cee1bc318309e6a6b3953c588a41f9910070", kind: "script" },
  { id: "codec", url: "https://novelai.net/_next/static/chunks/2b5esay-49qe1.js?dpl=0e2c80e-49946815477-1", bytes: 122424, sha256: "d66598fa7946a70e512af36c658f1d55c4e77811900b8ab9026d93231fa96237", kind: "script" },
  { id: "png-wrapper", url: "https://novelai.net/_next/static/chunks/1e1d0k-htu5y4.js?dpl=0e2c80e-49946815477-1", bytes: 4474, sha256: "8eaaa39edc1dcd96ab1f46f123fc9049de6b534897fca14eced1a54d62b3e38c", kind: "script" },
  { id: "webp-wrapper", url: "https://novelai.net/_next/static/chunks/2ojr4ikqktc-h.js?dpl=0e2c80e-49946815477-1", bytes: 18258, sha256: "8e4a85de647029d5891c4b2724e6c5c5ce64e1db818b8af559148da1da3abd0a", kind: "script" },
  { id: "alpha-helper", url: "https://novelai.net/_next/static/chunks/0exk9_z2vks2n.js?dpl=0e2c80e-49946815477-1", bytes: 59555, sha256: "fb0ebd4d40400c7b5e247b886f1cc929a2e4010071de4c8770d45c84225f6521", kind: "slice" },
  { id: "buffer-runtime", url: "https://novelai.net/_next/static/chunks/2syuwxk3ega9x.js?dpl=0e2c80e-49946815477-1", bytes: 33271, sha256: "45e31b61073df5b6c8af5167016a5d551e469996c24d5aa910da554033b640a8", kind: "script" },
  { id: "png-wasm", url: "https://novelai.net/_next/static/media/squoosh_png_bg.35bzug4-gdaxi.wasm", bytes: 181088, sha256: "263d6e658808a74b72a1a99c5cc1d619237e70c150db6e41d5d84d3d117ab9be", kind: "wasm" },
  { id: "webp-wasm", url: "https://novelai.net/_next/static/media/webp_dec.17wqxm7heilu7.wasm", bytes: 137960, sha256: "30fb52fa2a80166d25ba7debf902218904ba1f05ccce9f959f722beff9e2f344", kind: "wasm" },
] as const;

export type OfficialMetadataAssetId = (typeof OFFICIAL_METADATA_ASSETS)[number]["id"];
export type OfficialMetadataAssetPayload = { id: OfficialMetadataAssetId; bytes: ArrayBuffer };
export const OFFICIAL_METADATA_ASSET_TIMEOUT_MS = 20_000;
export const OFFICIAL_METADATA_WORKER_TIMEOUT_MS = 15_000;
export const OFFICIAL_METADATA_MAX_ASSET_BYTES = 2 * 1024 * 1024;
