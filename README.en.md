<!-- release-summary: current-version-only; downloads: Latest -->

Fixed Android cold-start spinner crashes ("keeps stopping", #106) caused by oversized `FlutterSharedPreferences.xml` triggering JVM `OutOfMemoryError`: enabled `android:largeHeap="true"`, added a constant-memory streaming SAX offloader (`LegacyPreferenceOffloader`) that runs before `SharedPreferences` attaches to atomically move large history, Tavern workspace, comic/batch project, settings, and favorites entries into per-key private files (`private_kv`) so affected devices recover losslessly via in-place APK upgrade, routed all large preference readers/writers and low-memory backup snapshots through the spillover store, and added redacted native crash logging plus Android JUnit and Flutter regression tests; also updated the pinned NovelAI official online metadata parser assets and isolated worker bindings to deployment `ed91f21-49668970067-1` across desktop and mobile to fix HTTP 404 failures after NovelAI's site update.

Fixed desktop z-index layering where clicking "Create Reference Preset" inside the Reference Preset modal opened behind its parent dialog, and systematically audited and repaired nested modals, local stacking contexts, and floating popovers across the desktop UI: raised reference preset/catalog/Opus/prompt/character secondary modal backdrops and Pi Agent dialog masks onto the unified semantic layer scale, moved settings confirmation backdrops, Style Library/Comic full-screen lightboxes, and Token Guide previews out of trapped stacking contexts into root portals, and aligned Tavern popovers, style/history/prompt menus, and in-dialog autocomplete dropdowns above shell rail popovers and raised dialogs with automated regression tests.

Added native Android and iOS one-click relay account import via `langbai-novelai://relay/import` (single-use code exchange, atomic SHA-256 replay journal, save-without-switching while busy); upgraded desktop automatic backups to streaming ZIP64 with durable failure backoff and retry notices to prevent >4 GiB gallery OOM loops; added a five-language "Open file location" desktop image context-menu action with missing-file folder fallback and path hardening; and bundled SHA-256-verified sealed `app.asar` self-healing copies for the built-in Artist Detective scripts (`artist-detective-live.py` and `artist-detective-check.py`).

Fixed Windows `EBUSY` file-lock failures during Artist Detective model/runtime verification and promotion by explicitly closing verification file handles, adding abortable retry backoff for antivirus locks, preserving partial/verified archives on transient locks or silent mid-stream truncation, never masking real SHA-256 failures during quarantine, and hardening scorer model renames.

Included the Negative Prompt Library (`negativePromptPresets`) in cross-device `.naisbackup` prompt-preset export/import across desktop and mobile with idempotent non-destructive merging, legacy archive fallback recovery, protection against configuration-only overwrites, and upgrade-safe Android unified-storage persistence.

Preserved and restored character prompts and coordinates when reusing parameters across desktop and mobile (with embedded metadata fallback for older history items), added prominent one-tap controls on mobile to remove img2img reference images and switch back to text-to-image, and upgraded online official metadata extraction with app proxy routing, 4-way concurrent asset downloads, and SHA-256-verified persistent disk caching.

Fixed physical-device iOS path and temporary-directory validation for favorites, photo-library/reference imports, paste/drop, and file mutations (including LiveContainer support and self-healing sandbox bookmarks), and unified all 15 mobile share entrypoints with valid in-bounds iOS popover origins (#102).

Significantly improved style-switching and large-library responsiveness across desktop and mobile with incremental store serialization, async non-blocking disk flushes, and persistent history virtualization; fixed iOS favorites failing after importing desktop backups (#101) and polished desktop UI details across light and dark themes.

Fixed translation and online gallery access with faster loading across desktop and mobile; upgraded the visual artist-string composer with expandable sub-artists, click-to-select wheel/swipe weight tuning, and one-click removal; unified desktop quick-preset UI with a built-in default initial settings card.

When drawing artist strings, fixed tags keep their explicit weight. Random tags get a new weight when drawn; unweighted tags use the configured range in either mode.

Desktop quick cards can apply selected artists, characters, references and image settings. Mobile batch backups store the original images separately and let you keep or replace an existing project on restore.

On desktop, V5 requests to nai.pkppkq.bond omit a disabled quality_boost flag imported from image metadata, preserving the original style.

For native accounts on nai.pkppkq.bond, Vibe encoding can wait up to 10 minutes. An unconfirmed result is not resubmitted and does not start image generation.

Edit the prompt while Find is open on desktop and mobile. Match counts update as you type, and closing Find keeps your editing position.

Mobile remembers which image metadata fields you confirmed. On desktop and mobile, applying the model without Effort preserves the current tier.
On mobile, switch selected style tags to random or always included without losing their custom weights.

For the Langbai relay, the studio recovers timed-out Vibe encodings without resubmitting the paid request. You can cancel the wait.

The desktop prompt editor has a labeled Find button below the text. In narrow panels, the search field and match navigation use separate rows.

In image-to-image mode, choose custom character positioning to drag each marker over a translucent view of the source image.

In the Android full-screen prompt editor, text updates immediately. Saving is coalesced after a pause, and text mode no longer reparses the entire tag list on each edit.

The native TAGs gallery supports search, previews and prompt reuse across nine categories for each of three models. Refreshing QuickTagCloud on mobile also refreshes updated books and entries.

Find text within the current prompt with Ctrl+F (⌘F on macOS) or the magnifier in the mobile full-screen editor. Jump between matches and resume editing at the selected text.

Windows can use an alternative official GitHub endpoint when an update download returns 403. Android and iOS verify their own package for the detected version. If verification metadata is unavailable, the update notice links to the release page instead of offering an unverified download.

Desktop and mobile show the generation endpoint separately from read-only key verification. A relay route error pauses the remaining batch; a failed image download never triggers another generation.

Native Langbai relay accounts show a server quote in points before generation. A confirmed non-submission can show a countdown; retry is manual, never automatic.

While an image is generating on desktop, click an earlier image in History to zoom and browse. New results do not interrupt the preview; close it to return to the canvas.

Desktop relay generation now preserves API path prefixes and recognizes image data even with a mislabeled stream. Account verification checks read access only; ambiguous gateway errors do not trigger another submission.

Already using an older four-language dictionary? Select its language under Offline Tag dictionary in Settings and choose Update dictionary. No data reset is needed.

Desktop tag downloads honor system-trusted certificates. Mobile dictionaries resume interrupted transfers automatically and show saved progress. Android artist draws no longer open to a gray screen when restoring empty favorites.

Android now opens the Danbooru tag catalog with the SQLite library shipped in the app. Desktop and mobile can resume dictionary downloads and try another source without losing progress when a server returns the wrong byte range.

V5 generation and img2img support Precise Reference, including outfit references and the option to prefer the same outfit. The app fits the entire reference on the canvas with white padding as needed. On desktop you can enter the reference strength directly. Switch to V4.5 in the reference panel to use Vibe Transfer.

Confirming an inpainting selection clears the existing mask outside the box. Brushes and erasers affect only the selected area. Removing or enlarging the selection does not bring back discarded strokes.

The desktop Inspiration Capsule keeps separate curated and full-library categories. Expand or collapse subcategories, and see usage counts on full-library tag cards.

On desktop and mobile, conversion, image interrogation and agent chats reuse a session ID for OpenCode Go. Other APIs do not receive this header.

On mobile, pick capsule tags for a single character, preview a bulk fill, and save or apply named character groups. Unlisted characters are kept unless you explicitly remove them.

17 new desktop MCP tools manage artwork, favorites, prompt libraries and reference images in batches. Saving a preset does not mount it; permanent deletion requires approval in the desktop app.

Desktop MCP can organize style presets in batches and set covers or examples. Images are used for generation only when explicitly mounted as workbench references.

Browse curated tags by category and subgroup in the Inspiration Capsule. Search spans the selected dictionary; clearing it returns to your subgroup.
# Langbai NovelAI Studio

On mobile, choose how to use an imported image. Checked parameter fields are remembered; their values come from the new image.

On desktop, switch between Classic and Redesign at any time. The redesigned History & Materials panel floats without moving the canvas. NAX comparisons keep their original aspect ratio and let you copy the current tag in-app.

On mobile, browsing generated images changes only the preview, not the img2img input. Selecting a single-character positive preset applies it to the current character.

V5 extracts quoted lettering from the main prompt and enabled character prompts. An existing manual `Text:` block takes precedence.

> [Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) provides the current release notes and actual assets. See the download section for installation limits.

[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)



Customize the desktop prompt toolbar with up to five configurable main-bar tools. Swap tools with the More menu and use Restore pre-translation text to recover the original prompt.

### From an idea to a collection of images.

A NovelAI image-creation workspace with Simplified Chinese, Traditional Chinese, English, Japanese and Korean interfaces.

![Promotional fan illustration; the interface shown is a visual concept](./docs/assets/readme/furina-workbench.png)

**[Download the latest release](https://github.com/2786886095/novelai-image-desktop/releases/latest)** · [Getting started (Chinese)](./docs/guide/GETTING_STARTED.md) · [Feature guide (Chinese)](./docs/guide/FEATURES.md)

> Bring your own **NovelAI Persistent API Token**. Model access and generation charges depend on your NovelAI account. Optional image analysis, prompt conversion and Tavern AI services require separate configuration.

## This update

For example, with automatic extraction on, `poster "Hello"` appends `teXt: Hello` to the final prompt. Turning it off leaves the prompt unchanged by this feature.

On desktop, open **Generate → Character prompts → Bulk fill**. Paste an AI reply or import a file, preview the characters, then apply. You can also revise current characters or save the group by name.

[Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [Release notes](./docs/RELEASE_NOTES.md)

## Quick start

1. Download the package for your operating system from the release page. End users do not need Node.js or source-build commands.
2. Open **Settings → API configuration**, follow the in-app token guide, and verify the token or refresh your balance.
3. Open **Generate**, choose an available model, enter a prompt, check image size, count and estimated cost, then generate. Desktop results are saved in the output folder and added to history.

```text
1girl, solo, blue hair, blue eyes, white dress, garden, sunlight, smile
```

Start with default parameters. Get one generation working before adding optional AI and tag services. Change the interface language in Settings; your prompts, filenames and conversations are not translated.

## Tools for different tasks

| Task | Tools | Guide (Chinese) |
| --- | --- | --- |
| Create or revise an image | Text-to-image, image-to-image, character prompts and positions | [Generation](./docs/guide/FEATURES.md#generation) |
| Develop ideas in conversation | Tavern AI, confirmed or automatic generation | [Tavern](./docs/guide/FEATURES.md#tavern) |
| Produce a sequence | Comic generator, storyboard parameters, candidates and selected-image ZIP export | [Comics](./docs/guide/FEATURES.md#comic) |
| Reuse character or atmosphere references | Precise references, vibe transfer, online catalog and presets | [References](./docs/guide/FEATURES.md#reference) |
| Explore prompts and styles | Inspiration, image analysis, conversion, Style Lab and personal codex | [Prompts](./docs/guide/FEATURES.md#prompt) |
| Reuse image parameters | Metadata inspection, gallery and compatible parameter import | [Reuse](./docs/guide/FEATURES.md#reuse) |
| Organize your results | History groups, seed-locked variations, renaming and ZIP export | [Management](./docs/guide/FEATURES.md#manage) |

Tavern, comic creation and reference presets have separate workflows. Comic frames can have multiple candidates; export only your selected final images. Reference similarity varies with the model and settings and is not a guarantee of identical results.

The Windows local Artist Detective workflow currently exposes **NAI 4.5 Full only**. The full local scoring model requires at least 8 GB VRAM; the light model targets lower-memory devices, but no universal minimum has been verified. NovelAI generates images in the cloud; local CUDA scores style similarity. A similarity score is **not a reconstruction percentage**. Runtime and model downloads are separate from the desktop application.

On Windows, local Tavern Agent component updates install validated compatible components after confirmation, not arbitrary upstream releases. User-added or modified plugins are preserved; compatibility with every third-party plugin combination is not guaranteed. [Agent update and recovery notes (Chinese)](./docs/TAVERN_AGENT_UPDATES.md).

## Preview

The following existing screenshot is from **2026-08-30 / v2.0.1** and illustrates the layout, not every current feature. The illustration above is promotional artwork, not a functional screenshot.

![Light workspace: prompts, canvas and history](./docs/assets/readme/workbench-light.png)

<details><summary>Settings preview</summary>

![Appearance and layout settings](./docs/assets/readme/settings-light.png)

</details>

## Installation and updates

Open the [Latest release page](https://github.com/2786886095/novelai-image-desktop/releases/latest) and choose the package for your platform from its assets. Use that page's version-specific notes rather than an old version or tag link. Package availability and installation requirements may change between releases.

| Platform | Choose on the Latest page | Installation limits |
| --- | --- | --- |
| Windows x64 | [Setup EXE](https://github.com/2786886095/novelai-image-desktop/releases/latest) / [portable EXE](https://github.com/2786886095/novelai-image-desktop/releases/latest) | Check the Latest signing notes. The currently verified Windows delivery has no Authenticode signature; do not assume that security or trust warnings are suppressed. Back up data and update manually. |
| macOS Intel / Apple silicon | [Universal DMG](https://github.com/2786886095/novelai-image-desktop/releases/latest) / [Universal ZIP](https://github.com/2786886095/novelai-image-desktop/releases/latest) | Check the Latest signing and notarization notes. Notarization has not been confirmed for the currently verified delivery; system trust prompts may apply. |
| Linux x64 | [AppImage](https://github.com/2786886095/novelai-image-desktop/releases/latest) | This release targets Ubuntu 24.04 LTS (x86_64) as its acceptance and support baseline; see same-source Latest evidence for actual results. Ubuntu 26.04 has an observed image-runtime hang and is currently unsupported; other distributions are unverified. Grant execution permission; update manually. |
| Android | [APK](https://github.com/2786886095/novelai-image-desktop/releases/latest) | Follow the Latest installation and signature notes. Install manually; full physical-device and in-place-upgrade acceptance is not established for the currently verified delivery. |
| iOS (additional package) | [Unsigned IPA](https://github.com/2786886095/novelai-image-desktop/releases/latest) | Requires your own signing; it cannot be installed directly on a normal iPhone. |

**Manual updates:** download the current package yourself unless the Latest notes explicitly confirm a supported updater path. An updater manifest is not guaranteed, and package versions or tag naming may not trigger an in-app update; do not assume the updater will offer new bytes. Back up settings and works before replacement. Do not uninstall or delete existing data merely to force an update.

Use the verification and checksum files attached to the [Latest page](https://github.com/2786886095/novelai-image-desktop/releases/latest) for the assets you download; their names and availability can change between releases. [Repository source on main](https://github.com/2786886095/novelai-image-desktop/tree/main) is the current repository branch, not proof of a particular binary's exact build source; use the release verification records for that identity. Full physical-device validation across all supported devices is not complete. [Release notes (Chinese)](./docs/RELEASE_NOTES.md).

Windows installer and portable builds share `%APPDATA%\novelai-image-desktop\`. Portable does **not** mean all user data is stored beside the executable. Back up settings and images before replacing packages. Desktop and mobile features may differ; local Agent components and Artist Detective iteration are Windows-only. [Platform differences](./docs/guide/FEATURES.md#platforms).

## FAQ

- **Does open source mean free generation?** No. NovelAI account permissions, subscription limits and actual Anlas charges still apply. Displayed costs are estimates.
- **Do I need optional AI APIs for basic generation?** No. Start with a NovelAI token. Image analysis, prompt conversion and conversation models have independent configuration and billing.
- **Does reading SD or ComfyUI metadata run those models?** No. The metadata tool only reads and reuses compatible values. The separate desktop Local ComfyUI workspace needs a configured, connected environment to execute supported workflows; NovelAI does not run those models.
- **Is mobile limited to basic generation?** No. It also includes Tavern, comics, references, gallery, image analysis and metadata tools; platform feature sets are not identical.

[Connection and saving troubleshooting (Chinese)](./docs/guide/GETTING_STARTED.md#troubleshooting).

## Data and connections

- The application connects to NovelAI through APIs, not browser automation or cookie extraction. Desktop requests run in Electron's main process; credentials and settings are stored locally.
- Generation sends prompts and required reference images to NovelAI. Optional AI features send their inputs to the providers you configure. Gallery, reference and tag services contact their respective sources.
- Metadata inspection runs locally and does not spend Anlas. Viewing saved references or offline dictionaries does **not** imply offline image generation.
- Remove tokens, API keys, private conversations and sensitive images before submitting an issue. Upstream diagnostic logs may retain their original language.

## Development and community

Desktop: Electron + React + TypeScript. Mobile: Flutter.

[Build guide (Chinese)](./docs/guide/DEVELOPMENT.md) · [Contributing](./CONTRIBUTING.md) · [Third-party notices](./THIRD_PARTY_NOTICES.md) · [MIT code license](./LICENSE)

[Report an issue](https://github.com/2786886095/novelai-image-desktop/issues/new) · [Existing issues](https://github.com/2786886095/novelai-image-desktop/issues) · QQ group: **921985070**

The mascot is Furina from Genshin Impact. Promotional art is unofficial AI-generated fan art; there is no official partnership or endorsement by HoYoverse or NovelAI. The code's MIT license does not grant rights to third-party characters, trademarks or artwork. [Visual asset notes](./docs/assets/readme/ASSETS.md).
