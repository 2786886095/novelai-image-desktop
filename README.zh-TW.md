<!-- release-summary: current-version-only; downloads: Latest -->

修復 Android 端因 `FlutterSharedPreferences.xml` 體積膨脹導致的啟動轉圈閃退與「屢次停止執行」（#106）：啟用 `android:largeHeap="true"`，於外掛載入前透過低記憶體串流 SAX 遷出器將歷史紀錄、酒館對話、漫畫/批次專案、預設與收藏等大型資料原子遷出至獨立私有檔案（`private_kv`），支援覆蓋安裝無損救回且全鏈路讀寫不再撐爆 `SharedPreferences`，並補齊原生崩潰脫敏日誌與 Android/Flutter 自動化測試。

修復桌面端於「參考圖快捷預設」彈窗內點選「建立參考預設」時新彈窗被母彈窗遮擋的問題，並系統性治理全端多層彈窗、局部層疊上下文與懸浮選單層級：統一提升參考預設/目錄/Opus/提示詞與角色次級彈窗及 `Pi Agent` 遮罩層級，將資料備份/資源庫確認框、畫風庫/漫畫全螢幕燈箱與 Token 指南預覽移出局部層疊上下文至根 Portal，同時將酒館浮層、畫風/歷史/提示詞選單與對話框內標籤補全對齊全域語意層級並補齊自動化回歸校驗。

行動端（Android / iOS）補齊原生 `langbai-novelai://relay/import` 一鍵匯入中轉帳戶（單次碼安全兌換、SHA-256 原子防重、忙碌任務僅儲存不切換）；桌面端自動備份升級為串流 ZIP64 並加入持久化失敗退避與提示（解決逾 4 GiB 圖庫 OOM 與重啟死循環），圖片右鍵選單新增五語「開啟檔案位置」（支援遺失降級開啟原資料夾）；同時為畫風迭代內建腳本（`artist-detective-live.py` / `artist-detective-check.py`）新增封存於 `app.asar` 內的 SHA-256 唯讀備份與自動自癒能力。

修復 Windows 畫風迭代執行包與模型包校驗/改名時的 `EBUSY` 檔案鎖衝突（明確關閉校驗檔案控制代碼、新增防毒佔用退避重試、區分靜默斷流續傳/佔用保留/真實損壞隔離，且不再吞掉原始 SHA-256 校驗錯誤），並同步加固評分模型下載寫入。

全端跨端資料匯出匯入（`.naisbackup`）正式納入負面提示詞庫（歸入「提示詞、風格、負面詞庫與預設圖」非破壞安全合併，相容舊版封存回退還原，匯入應用設定不再覆蓋本機負面詞庫），並同步補齊 Android 統一目錄的負面提示詞庫相容儲存。

全端修復復用歷史參數遺失角色提示詞與位置的問題（相容舊圖本機中繼資料回退），行動端匯入圖生圖參考圖後可直接一鍵移除並切回文生圖，全端官方原資料線上提取接入應用代理、4 路並發拉取與 SHA-256 持久化磁碟快取以大幅降低逾時與網路錯誤。

修復 iOS 實機收藏、重新命名/刪除與相簿選圖/貼上匯入的原生路徑及暫存目錄校驗問題（含 LiveContainer 容器相容與自有沙盒書籤自癒），並統一加固行動端全部 15 處分享入口的新版 iOS 彈窗錨點（#102）。

全端深度最佳化切換畫風與大型歷史庫的流暢度，桌面端導入增量序列化快取與非同步非阻塞寫盤並持續虛擬化歷史清單，修復 iOS 匯入電腦端備份後圖片收藏失敗（#101）及多項桌面介面細節。

全端修復翻譯與線上畫廊並加速載入，畫師串支援點擊展開/收合內部畫師、點擊選中後滾輪微調權重與一鍵刪除，桌面快捷預設統一視覺並內建軟體初始設定卡片。

在畫師串抽卡中，固定標籤保留手寫權重，隨機標籤抽中時替換權重；未指定權重時按設定範圍抽取。

桌面快捷卡可依選項套用畫師串、角色、參考圖及畫面設定。手機批次專案備份會獨立儲存原圖，還原時可選擇保留或取代現有專案。

桌面端在 nai.pkppkq.bond 使用 V5 時可保留原圖風格，不再因匯入已關閉的 quality_boost 參數而遭拒。

使用 nai.pkppkq.bond 的原生帳戶時，氛圍參考編碼最多等待 10 分鐘；未確認編碼結果不會自動重送或繼續生圖。

桌面與手機都能在尋找提示詞時直接修改內文；符合項目數會即時更新，關閉尋找後游標停留在剛編輯的位置。

手機套用圖片中繼資料前可逐項勾選，並記住上次確認的選擇。桌面與手機均可只套用模型，不變更目前的生成檔位。
手機端畫師串抽卡可將已選畫風標籤全部設為隨機或每串必加，切換時保留自訂權重。

本站中轉的氛圍參考編碼逾時後，工作室只查詢原結果，不自動重送付費編碼；可取消等待。

桌面提示詞編輯器在底部顯示「尋找」按鈕；窄面板會將搜尋框與符合項目的導覽分成兩列。

圖生圖匯入原圖後，在角色提示詞中選擇自訂拖曳，即可對照半透明原圖放置角色位置標記。

Android 全螢幕輸入長提示詞時，文字立即更新，停頓後再合併儲存；文字模式不再重複解析整段標籤。

工作室原生畫廊支援 TAGs 三種模型、各九類標籤的搜尋、預覽與套用；手機 QuickTagCloud 重新整理後會讀取新版圖鑑及詳情。

在目前提示詞中尋找：桌面按 Ctrl+F（macOS 為 ⌘F），手機在全螢幕編輯器點放大鏡，可跳到符合的文字後繼續編輯。

Windows 更新下載遇到 403 時可嘗試 GitHub 官方備用入口；Android 與 iOS 會依版本核對各自的安裝包。無法取得校驗資訊時仍提示新版並提供官方發行頁，不略過校驗。

桌面與手機版顯示實際生圖路徑，區分驗證金鑰與生圖。中轉路徑異常會暫停剩餘批次；下載結果圖片失敗不會重新生圖。

本站中轉帳戶可在生成前查看站內積分報價。確認未提交時顯示倒數，歸零後可手動重試，不會自動生成。

桌面生圖時，點選右側「歷史與素材」的舊圖即可放大、縮放及翻頁。新圖完成不會打斷瀏覽；關閉預覽即可回到畫布。

桌面端修正第三方中轉的生圖位址與串流圖片辨識；帳戶驗證僅檢查讀取權限，不會試生圖。遇到不確定的閘道錯誤時不會自動重送。

已安裝舊版四語詞庫時，在設定的「離線 Tag 詞庫」選擇原語言並點「更新詞庫」，無需清除資料。

桌面標籤下載支援系統信任的憑證。手機四語離線詞典會自動續傳並提示已保留進度；修正 Android 抽卡還原空收藏夾時的灰畫面。

Android 使用應用程式隨附的 SQLite 安裝並搜尋基礎 Danbooru 標籤目錄。桌面與手機皆支援語言詞庫續傳；伺服器傳回錯誤片段時，會保留進度並嘗試備用線路。

V5 生圖和圖生圖支援精準參考，可選服裝參考或優先相同服裝。參考圖等比縮放，比例不符時補白。桌面版可直接輸入參考強度，使用氛圍轉移時可切換至 V4.5。

重繪時，確認選區會清除框外原有的遮罩。筆刷和橡皮擦只影響框內，取消或擴大選區不會恢復已清除的筆跡。

桌面靈感膠囊保留精選與全庫兩套分類。小類可展開、收合；全庫標籤卡會顯示使用量。

桌面與手機的轉換、反推和智慧代理使用 OpenCode Go 時會自動沿用工作階段識別碼；其他 API 不傳送此標頭。

手機角色卡可從靈感膠囊選詞、預覽批次填入，並儲存或套用具名角色組合。預設保留未列出的角色，移除前須另行確認。

桌面 MCP 新增 17 個工具，可批次整理作品、收藏、提示詞和參考圖。永久刪除須在桌面確認；儲存預設不會自動掛載。

桌面 MCP 可批次整理畫風預設、設定封面和範例圖；只有明確指定用途後才會掛載為工作台參考圖。

靈感膠囊預設按兩層分類瀏覽；搜尋會查詢整個已選詞庫，清除搜尋後回到原來的小類。
# Langbai NovelAI Studio

手機版匯入圖片時可選擇用途。會保留上次確認勾選的參數項目，數值取自本次圖片。

桌面版可以隨時切換經典與新版介面。新版「歷史與素材」以浮動視窗呈現，不會擠動畫布，NAX 對照圖可在軟體內按原比例顯示並複製目前的標籤。

手機版瀏覽生成結果只會切換預覽，不會更換圖生圖底圖。在角色卡選取單角色正面預設即可套用到目前角色。

V5 可從主提示詞和已啟用角色的引號中擷取要繪製的文字。已有手寫 `Text:` 時不會重複附加。

> [Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) 提供目前的發行說明與實際附件；安裝方式與限制請見下方下載區。

[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)



桌面提示詞工具列支援自訂版面：主列最多 5 個可設定工具，滿列可與「更多」交換位置；「翻譯還原」可復原翻譯前的提示詞。

### 從一句靈感，到一組作品。

NovelAI 圖像創作工作臺，介面支援簡體中文、繁體中文、英語、日語與韓語。

![主題宣傳插畫，軟體介面為視覺示意](./docs/assets/readme/furina-workbench.png)

**[下載最新發行版](https://github.com/2786886095/novelai-image-desktop/releases/latest)** · [首次使用教學（簡體中文）](./docs/guide/GETTING_STARTED.md) · [功能指南（簡體中文）](./docs/guide/FEATURES.md)

> 需設定自己的 **NovelAI Persistent API Token**。模型權限與生成費用依 NovelAI 帳號而定。圖片反推、提示詞轉換與酒館等選用 AI 服務需另外設定。

## 本次更新

例如輸入 `poster "Hello"` 時，啟用自動擷取就會在最終提示詞末尾加上 `teXt: Hello`；停用則不會附加。

桌面版：在「生成 → 角色提示」底部點選 **批次填入**。貼上 AI 回覆或匯入檔案，預覽後再套用；也可以修改現有角色或為角色組合命名並儲存。

[Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [Release notes](./docs/RELEASE_NOTES.md)

## 快速開始

1. 從發行頁下載適合系統的安裝套件。一般使用者不需安裝 Node.js 或執行原始碼建置命令。
2. 開啟「設定 → API 設定」，依軟體內教學取得並填寫 Token，再驗證 Token 或重新整理餘額。
3. 進入「生成」，選擇可用模型、輸入提示詞，確認尺寸、張數與預估費用後生成。桌面端結果會儲存至輸出目錄並加入歷史紀錄。

```text
1girl, solo, blue hair, blue eyes, white dress, garden, sunlight, smile
```

先保留預設參數，成功生成一次後再設定選用服務。介面語言可在設定中切換；使用者提示詞、檔名與對話內容不會被翻譯。

## 依創作任務選擇工具

| 任務 | 功能 | 指南（簡體中文） |
| --- | --- | --- |
| 生成或修改圖片 | 文生圖、圖生圖、角色提示詞與位置 | [生成與修圖](./docs/guide/FEATURES.md#generation) |
| 透過對話構思 | 酒館 AI、確認後生成或自動生成 | [酒館](./docs/guide/FEATURES.md#tavern) |
| 製作連續畫面 | 漫畫生成器、分鏡參數、候選圖、主圖 ZIP | [漫畫](./docs/guide/FEATURES.md#comic) |
| 重用角色與氛圍參考 | 精準參考、氛圍遷移、線上目錄、預設庫 | [角色參考](./docs/guide/FEATURES.md#reference) |
| 探索描述與畫風 | 靈感、反推、轉換、畫風實驗室、個人法典 | [提示詞](./docs/guide/FEATURES.md#prompt) |
| 重用圖片參數 | 中繼資料、圖庫、相容參數匯入 | [參數重用](./docs/guide/FEATURES.md#reuse) |
| 整理作品 | 歷史分組、鎖定種子變體、重新命名、ZIP 匯出 | [管理](./docs/guide/FEATURES.md#manage) |

酒館、漫畫與參考預設有各自的流程。漫畫分鏡可生成多張候選，最後只匯出選定主圖。參考效果取決於模型與參數，不保證結果完全一致。

Windows 本機 Artist Detective 流程目前僅開放 **NAI 4.5 Full**。完整版本機評分模型至少需要 8 GB 顯示記憶體；輕量版供低顯示記憶體裝置試用，尚未驗證通用最低需求。NovelAI 負責雲端生成，本機 CUDA 負責畫風評分。相似度**不是還原百分比**。模型與執行環境需另外下載。

Windows 本機酒館 Agent 經確認後安裝已驗證的相容元件，不直接安裝任意官方新版。使用者新增或修改的外掛會保留，但不保證所有第三方外掛組合都相容。[Agent 更新與復原說明（簡體中文）](./docs/TAVERN_AGENT_UPDATES.md)。

## 介面預覽

以下既有截圖來自 **2026-08-30 / v2.0.1**，用於展示版面，不代表所有現行功能。上方宣傳插畫不是實際功能截圖。

![淺色工作臺：提示詞、畫布、歷史與素材](./docs/assets/readme/workbench-light.png)

<details><summary>設定預覽</summary>

![外觀與版面設定](./docs/assets/readme/settings-light.png)

</details>

## 下載與更新

發行版本、適用平臺、簽署狀態及更新限制以 [Latest 發行頁](https://github.com/2786886095/novelai-image-desktop/releases/latest)的最新說明為準。各下載連結皆開啟附件清單，請依下表選擇套件格式。[原始碼（main）](https://github.com/2786886095/novelai-image-desktop/tree/main) · [更新紀錄（簡體中文）](./docs/RELEASE_NOTES.md)。

| 平臺 | 在 Latest 選擇的附件 | 說明 |
| --- | --- | --- |
| Windows x64 | [安裝 EXE（Setup）](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 選擇安裝版；目前未確認發布者程式碼簽署已完成。 |
| Windows x64 | [可攜 EXE](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 下載可攜套件後手動替換。 |
| macOS Intel／Apple 晶片 | [通用 DMG](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 目前未確認 Apple 簽署或公證已完成；依系統安全提示與安裝教學處理。 |
| macOS Intel／Apple 晶片 | [通用 ZIP](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 選擇通用 ZIP 套件；簽署與公證狀態以 Latest 說明為準。 |
| Linux x64 | [AppImage](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 本次驗收與支援基線為 Ubuntu 24.04 LTS（x86_64），實際結果見同源 Latest 證據。Ubuntu 26.04 已觀察到影像執行環境卡住，目前不支援；其他發行版未驗收。加入執行權限後開啟，手動更新。 |
| Android | [APK](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 從 Latest 附件下載 APK 並手動安裝。 |
| iOS（附加套件） | [未簽名 IPA](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 需自行簽署後安裝，無法直接安裝至一般 iPhone。 |

**請手動從 Latest 下載與安裝。** 不能僅靠 GitHub 的 Latest 標記推斷軟體內自動更新可用；是否提供更新清單、版本能否辨識及各平臺更新方式，請確認該次發行的說明。

校驗資料、檔案雜湊及執行紀錄以 [Latest 頁](https://github.com/2786886095/novelai-image-desktop/releases/latest)提供的附件或說明為準，下載後請核對對應套件雜湊。尚未完成所有機型的完整實機驗證。

Windows 安裝版與可攜版共用 `%APPDATA%\novelai-image-desktop\`。可攜版**不表示所有資料都存在程式旁**。替換套件前請備份設定與作品。桌面與行動端功能不完全相同，本機畫風迭代僅 Windows 提供。[平臺差異](./docs/guide/FEATURES.md#platforms)。

## 常見問題

- **開源等於免費生成嗎？** 不等於。仍需 NovelAI 帳號、模型權限及額度，實際 Anlas 費用依服務計算；顯示金額為預估。
- **基本生圖需要額外 AI API 嗎？** 不需要。先設定 NovelAI Token 即可。反推、提示詞轉換與對話服務分別設定與計費。
- **讀取 SD／ComfyUI 參數會執行模型嗎？** 不會。中繼資料工具僅讀取及重用相容參數；桌面版另有獨立的本機 ComfyUI 工作臺，須準備並連接實際環境後才能執行支援的工作流程，並非 NovelAI 能執行這些模型。
- **手機只有基本生成嗎？** 不是。另有酒館、漫畫、參考、圖庫、反推與中繼資料工具；各平臺功能仍有差異。

[連線與儲存問題排查（簡體中文）](./docs/guide/GETTING_STARTED.md#troubleshooting)。

## 資料與連線

- 軟體使用 API 連接 NovelAI，不透過網頁自動化或擷取 Cookie。桌面端由 Electron 主程序處理請求，憑證與設定儲存在本機。
- 生成會將提示詞及必要參考圖傳送給 NovelAI。選用 AI 功能會把輸入傳送給你設定的供應商。圖庫、參考目錄與標籤服務各自連接對應來源。
- 中繼資料解析在本機執行，不消耗 Anlas。離線查看參考與詞庫**不等於離線生圖**。
- 提交問題前請移除 Token、API Key、私人對話與敏感圖片。上游診斷日誌可能保留原始語言。

## 開發與交流

桌面端：Electron + React + TypeScript。行動端：Flutter。

[建置教學（簡體中文）](./docs/guide/DEVELOPMENT.md) · [貢獻指南](./CONTRIBUTING.md) · [第三方聲明](./THIRD_PARTY_NOTICES.md) · [MIT 程式碼授權](./LICENSE)

[回報問題](https://github.com/2786886095/novelai-image-desktop/issues/new) · [已有問題](https://github.com/2786886095/novelai-image-desktop/issues) · QQ 群：**921985070**

看板角色為《原神》芙寧娜。宣傳圖為 AI 生成的非官方同人視覺，與 HoYoverse／NovelAI 無官方合作或背書關係。程式碼 MIT 授權不授予第三方角色、商標或素材權利。[視覺素材紀錄](./docs/assets/readme/ASSETS.md)。
