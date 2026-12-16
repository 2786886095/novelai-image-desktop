<!-- release-summary: current-version-only; downloads: Latest -->

修复 Android 端因 `FlutterSharedPreferences.xml` 体积膨胀导致的启动转圈闪退与「屡次停止运行」（#106）：开启 `android:largeHeap="true"`，在插件加载前通过低内存流式 SAX 迁出器将历史记录、酒馆对话、漫画/批量工程、预设与收藏等大数据原子迁出至独立私有文件（`private_kv`），实现覆盖安装无损恢复且全链路读写不再撑爆 `SharedPreferences`，并补齐原生崩溃脱敏日志与 Android/Flutter 自动化测试；同时全端同步 NovelAI 官网新版部署（`ed91f21-49668970067-1`）的官方原数据在线解析器锁定资源与 SHA-256 校验，修复官网发版导致的在线原数据提取 HTTP 404 问题。

修复桌面端在「参考图快捷预设」弹窗内点击「创建参考预设」时新弹窗被母弹窗遮挡的问题，并系统性治理全端多层弹窗、局部层叠上下文与悬浮菜单层级：统一提升参考预设/目录/Opus/提示词与角色次级弹窗及 `Pi Agent` 遮罩层级，将数据备份/资源库确认框、画风库/漫画全屏灯箱和 Token 指南预览移出局部层叠上下文至根 Portal，同时将酒馆浮层、画风/历史/提示词菜单与对话框内标签补全对齐全局语义层级并补齐自动化回归校验。

移动端（Android / iOS）补齐原生 `langbai-novelai://relay/import` 一键导入中转账号（单次码安全兑换、SHA-256 原子防重、忙碌任务仅保存不切换）；桌面端自动备份升级为流式 ZIP64 并加入持久化失败退避与提示（解决超 4 GiB 图库 OOM 与重启死循环），图片右键菜单新增五语「打开文件位置」（支持丢失降级打开原目录）；同时为画风迭代内置脚本（`artist-detective-live.py` / `artist-detective-check.py`）新增封存于 `app.asar` 内的 SHA-256 只读备份与自动自愈能力。

修复 Windows 画风迭代运行包与模型包校验/改名时的 `EBUSY` 文件锁冲突（显式关闭校验文件句柄、新增杀软占用退避重试、区分静默断流续传/占用保留/真实损坏隔离，且不再吞掉原始 SHA-256 校验错误），并同步加固评分模型下载落盘。

全端跨端数据导出导入（`.naisbackup`）正式纳入负面提示词库（归入「提示词、风格、负面词库与预设图」非破坏安全合并，兼容旧版归档回退恢复，导入应用配置不再覆盖本机负面词库），并同步补齐 Android 统一目录的负面提示词库兼容存储。

全端修复复用历史参数丢失角色提示词与位置的问题（兼容旧图本地元数据回退），移动端导入图生图参考图后可直接一键移除并切回文生图，全端官方原数据在线提取接入应用代理、4 路并发拉取与 SHA-256 持久化磁盘缓存以显著降低超时与网络错误。

修复 iOS 真机收藏、重命名/删除与相册选图/粘贴导入的原生路径及临时目录校验问题（含 LiveContainer 容器兼容与自有沙盒书签自愈），并统一加固移动端全部 15 处分享入口的新版 iOS 弹窗锚点（#102）。

全端深度优化切画风与大历史库流畅度，桌面端采用增量序列化缓存与异步非阻塞落盘并持续虚拟化历史列表，修复 iOS 导入电脑端备份后图片收藏失败（#101）及多项桌面界面细节。

全端修复翻译与在线画廊并加速加载，画师串支持点击展开/收回内部画师、点击选中后滚轮微调权重与一键删除，桌面快捷预设统一视觉并内置软件初始配置卡片。

画师串抽卡中，固定标签保留手写权重，随机标签抽中时替换权重；不写权重就按设置范围抽取。

桌面快捷卡可按项填入画师串、角色、参考图和画面设置。手机批量工程备份独立保存原图，恢复时可选保留或替换现有工程。

桌面端在 nai.pkppkq.bond 使用 V5 时可保留原图风格，不再因导入关闭的 quality_boost 参数而被拒绝。

使用 nai.pkppkq.bond 的原生账号时，氛围参考编码最多等待 10 分钟；未确认编码结果不会自动重发或继续生图。

桌面和手机均可在查找提示词时直接修改正文；匹配数随输入更新，关闭查找后光标留在刚编辑的位置。

手机端应用图片元数据前可逐项勾选，并记住上次确认的选择。桌面与手机均可只应用模型、不改变当前生成档位。
手机端画师串抽卡可将已选画风标签全部设为随机或每串必加，切换时保留自定义权重。

本站中转的氛围参考编码超时后，工作室只查询原结果，不自动重复提交付费编码；可取消等待。

桌面提示词编辑器在底部显示「查找」按钮；窄面板将搜索框与匹配导航分为两行。

图生图导入原图后，在角色提示词中选择「自定义拖动」，即可对照半透明原图摆放角色位置标记。

安卓全屏输入长提示词时，文字立即更新，停笔后合并保存；文本模式不再反复解析整段标签。

工作室原生画廊支持 TAGs 三种模型、各九类标签的搜索、预览和应用；手机 QuickTagCloud 刷新后会读取新版图鉴与详情。

在当前提示词中查找：桌面按 Ctrl+F（macOS 为 ⌘F），手机在全屏编辑器点放大镜，按匹配项跳转后可继续编辑。

Windows 更新下载遇到 403 时可尝试 GitHub 官方备用入口；Android 和 iOS 会按版本核对本平台安装包。无法取得校验信息时仍提示新版，并提供官方发行页，不跳过校验。

桌面端与手机端显示实际生图路径，区分验 Key 与生图。中转路径异常会暂停剩余批次；结果图片下载失败不会重新生图。

本站中转账户支持生成前查看站内积分报价。请求明确未提交时显示倒计时，归零后可手动重试，不会自动发起生成。

桌面生成图片时，单击右侧「历史与素材」的旧图可独立放大、缩放和翻页。新图生成完成不会打断浏览；关闭预览即可回到画布。

桌面端修复第三方中转的生图地址和流式图片识别；账户验证只检查读取权限，不会试生图。遇到不确定的网关错误时不自动重发。

已有旧版四语词库？在设置的「离线 Tag 词库」选择原语言，点击「更新词库」，无需清空数据。

桌面标签下载支持系统信任的证书。手机四语离线词典支持断流后自动续传并提示已保留进度；修复了安卓抽卡恢复空收藏夹时的灰屏。

Android 使用应用随附的 SQLite 安装并搜索基础 Danbooru 标签目录。桌面和手机都支持语言词库断点续传；服务器返回错误片段时会保留已有进度并尝试备用线路。

V5 生成和图生图支持精准参考，可选服装参考或优先相同服装。参考图等比缩放，比例不符时补白。桌面端可直接输入参考强度，使用氛围迁移时可切换到 V4.5。

重绘时，确认选区会清除框外旧蒙版。画笔和橡皮只影响框内，取消或扩大选区不会恢复已清除的笔迹。

桌面灵感胶囊保留精选和全库两套分类。小类可展开、收起；全库标签卡显示使用量。

桌面和手机的转换、反推和智能体在使用 OpenCode Go 时会自动复用会话标识，其他 API 不发送这个请求头。

手机角色卡可从灵感胶囊选词，批量填充时默认保留未列出的角色。可命名、保存和应用角色组合；旧组合也可通过角色名、正面词或负面词找到。

桌面 MCP 新增 17 个工具：可批量整理作品、收藏、提示词和参考图。永久删除须在桌面确认；保存预设不等于挂载到工作台。

桌面 MCP 可以批量整理画风预设、设置封面和示例图。预设图片不参与生图；明确指定用途后才会挂载为工作台参考图。

灵感胶囊默认按两级分类浏览；搜索会查整个已选词库，清空后回到刚才的小类。
# Langbai NovelAI Studio

手机端导入图片可选择用途。上次确认勾选的参数项会保留，值来自本次图片。

桌面端可随时切换经典与新版界面。新版右侧「历史与素材」悬浮，不挤动中间画布；NAX 对照图在软件内按原比例显示，可直接复制当前标签。

手机端翻看生成结果只切换预览，不会替换图生图底图。在角色卡中选择单角色正面预设即可应用到当前角色。

V5 可从主提示词和已启用角色的引号中提取要画的文字。已有手写 `Text:` 时不重复追加。

[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)


**下载入口：** [GitHub Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) 提供当前发行说明与实际附件；安装方式与限制见下方下载区。

桌面提示词工具栏支持自定义布局：主栏最多 5 个可配置工具，满栏可与「更多」换位；「翻译还原」可恢复翻译前的提示词。

### 从一句灵感，到一组作品。

NovelAI 图像创作工作台，界面支持简体中文、繁体中文、英语、日语、韩语。语言切换只改变界面，不翻译用户提示词、文件名与对话内容。第三方诊断日志保留原文。

![芙宁娜主题宣传插画，软件界面为视觉示意](./docs/assets/readme/furina-workbench.png)

<a href="https://github.com/2786886095/novelai-image-desktop/releases/latest"><img src="https://img.shields.io/badge/下载最新版-GitHub-2563EB?style=for-the-badge&amp;labelColor=2563EB" width="216" alt="下载最新版 · GitHub" /></a>
&nbsp; **[首次使用教程](./docs/guide/GETTING_STARTED.md)** · **[查看全部功能](./docs/guide/FEATURES.md)**

> 需配置自己的 **NovelAI Persistent API Token**，生成费用与模型权限以 NovelAI 账号为准。[反推、转换和酒馆等可选 AI 服务需另行配置](./docs/guide/GETTING_STARTED.md#optional)。

[![Release](https://img.shields.io/github/v/release/2786886095/novelai-image-desktop?color=2563eb)](https://github.com/2786886095/novelai-image-desktop/releases/latest)
[![Build](https://github.com/2786886095/novelai-image-desktop/actions/workflows/build.yml/badge.svg)](https://github.com/2786886095/novelai-image-desktop/actions/workflows/build.yml)
[![Build Mobile](https://github.com/2786886095/novelai-image-desktop/actions/workflows/build-mobile.yml/badge.svg)](https://github.com/2786886095/novelai-image-desktop/actions/workflows/build-mobile.yml)
[![License: MIT](https://img.shields.io/badge/Code-MIT-586069)](./LICENSE)

## 本次更新

例如，输入 `poster "Hello"` 时，开启自动提取就会在最终提示词末尾追加 `teXt: Hello`；关闭则不追加。

桌面端：在「生成 → 角色提示」底部点 **批量填充**。粘贴 AI 回复或导入文件，预览后应用；也可以读取已有角色再修改，或把角色组合命名保存。

[Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [Release notes](./docs/RELEASE_NOTES.md)

## 先完成你的第一张图

1. **下载客户端**：从[下载区](#download)选择适合系统的安装包。普通使用者不需要安装 Node.js，也不需要运行源码命令。
2. **连接账号**：打开「设置 → API 配置」，按软件内图文教程获取并填写 Token，点击「验证 Token / 刷新积分」。
3. **开始创作**：进入「生成」，选择账号可用模型，输入提示词，检查尺寸、张数与预计费用，然后生成。桌面端结果会保存到输出目录并进入历史与素材。

第一次使用可以从一段简单的英文提示词开始，其余参数先保留默认值：

```text
1girl, solo, blue hair, blue eyes, white dress, garden, sunlight, smile
```

连接失败、Token 获取方式和结果保存位置见[首次使用教程](./docs/guide/GETTING_STARTED.md)。先跑通一次生成，再配置可选的 AI 和标签服务。

<a id="features"></a>
## 按创作任务找到工具

| 你想做什么 | 使用功能 | 从哪里开始 |
| --- | --- | --- |
| 从描述生成图片，或调整已有图片 | 文生图、图生图、角色提示词与位置 | [生成与修图](./docs/guide/FEATURES.md#generation) |
| 边聊边构思，再把方案变成图 | 酒馆 AI 生图、确认后生图 / 全自动生图 | [酒馆对话创作](./docs/guide/FEATURES.md#tavern) |
| 批量制作连续画面并挑选终稿 | 漫画生成器、分镜参数、候选图、主图 ZIP | [漫画与批量任务](./docs/guide/FEATURES.md#comic) |
| 让角色或氛围更接近参考 | 精准参考、氛围迁移、在线参考目录、预设库 | [角色参考](./docs/guide/FEATURES.md#reference) |
| 找到合适的描述和画风 | 灵感胶囊、反推、转换、画风实验室、个人法典 | [提示词与画风](./docs/guide/FEATURES.md#prompt) |
| 复用一张图的生成参数 | 原数据读取、在线画廊、兼容参数选择应用 | [素材与参数复用](./docs/guide/FEATURES.md#reuse) |
| 整理结果、继续迭代 | 历史分组、参数复用、锁种变体、重命名、ZIP 导出 | [记录与管理](./docs/guide/FEATURES.md#manage) |

### 对话、分镜、参考，各有自己的工作流

- **生图助手**：聊天/附图、软件内标签与素材工具、四种实际保存的提示词模板、公开网页来源查询、上下文压缩、方案确认后生图。生图方案绑定账户与参数；切换账户须重新准备，不自动重试收费请求。旧角色卡、世界书和组件资料保留，不作为新助手的默认入口。
- **漫画生成器**：导入逐行 Tag 或 JSON/CSV 分镜，统一全局风格与负面词，再单独微调某个分镜。每个分镜可以生成多张候选、追加尝试、选定主图，最后只导出选中的主图。
- **角色参考预设库**：按游戏、角色与形态寻找参考，将精准参考或氛围迁移配置保存为预设，分组管理、导入导出，下次创作直接复用。参考效果取决于所用模型及参数，并不保证每张图完全一致。

<a id="screenshots"></a>
## 看看实际工作台

下面是 **2026-08-30 / v2.0.1 的历史实际界面截图**，仅展示旧版布局，不代表当前发行版；功能与入口以当前包为准。顶部芙宁娜配图是宣传插画，不作为功能截图。

![生成工作台：左侧提示词与参数、中间画布、右侧历史与素材](./docs/assets/readme/workbench-light.png)

<details>
<summary>展开查看设置与外观</summary>

![设置中心：主题与工作台布局配置](./docs/assets/readme/settings-light.png)

</details>

<a id="download"></a>
## 下载与安装

### Latest · 当前发行文件

[最新发行说明与附件](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [更新记录](./docs/RELEASE_NOTES.md) · [默认分支源码](https://github.com/2786886095/novelai-image-desktop/tree/main)

| 平台 | 下载入口 | 在 Latest 附件中选择 |
| --- | --- | --- |
| Windows x64 · 安装版 | [安装版](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 文件名含 Setup 的 EXE；安装前备份设置与作品 |
| Windows x64 · 便携版 | [便携版](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 不含 Setup 的便携 EXE；下载新包替换，便携版不等于零痕迹 |
| macOS · Intel / Apple Silicon | [Universal DMG](https://github.com/2786886095/novelai-image-desktop/releases/latest) / [ZIP](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 通用 DMG 或 ZIP；签名 / 公证状态以 Latest 说明为准 |
| Linux x86_64 | [AppImage](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 本次验收与支持基线为 Ubuntu 24.04 LTS（x86_64），实际通过情况见同源 Latest 证据。Ubuntu 26.04 已观察到图像运行时卡住，目前不支持；其他发行版未验收。添加执行权限后运行，手动更新。 |
| Android | [APK](https://github.com/2786886095/novelai-image-desktop/releases/latest) | APK，手动安装；先核对签名与升级说明，勿为更新而删除旧数据 |
| iOS（附加包） | [未签名 IPA](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 需自行签名后安装，不能直接安装到普通 iPhone |

校验清单、SHA256、签名和安装限制以 [Latest 的说明与附件](https://github.com/2786886095/novelai-image-desktop/releases/latest)为准；首页不写死发行版本、日期标签、校验文件名或带版本的安装包名。历史四端预览校验文件不用于替代当前发行清单。

**本次请手动下载安装。** 将 GitHub 发布页设为 Latest 不会自动产生新版本、更新清单或有效的自动更新标签；是否支持软件内更新应按 Latest 的真实说明核对，不能仅凭 Latest 标记保证自动升级。

尚未完成所有机型的完整实机验收。Windows 签名与 macOS 签名／公证状态以 [Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) 的实际说明为准。

#68 全角逗号分隔、#70 翻译方向保存、#71 翻译状态布局位移的具体缺陷已关闭；#69 真实环境 TLS 根因仍未确认，保持开放。不声称解决所有网络故障或所有 422。

Windows 便携版与安装版共享本机用户数据目录 `%APPDATA%\novelai-image-desktop\`。**便携版不等于零痕迹，也不是所有数据都写在程序旁边。** 更换包前建议备份设置和作品。

各平台文件统一从 GitHub 下载，本次按上表手动安装；一般更新机制见[安装与更新](./docs/guide/GETTING_STARTED.md#updates)，不要将一般机制当成本次已支持自动升级。

<a id="faq"></a>
## 常见问题

<details>
<summary><b>软件开源，是不是就能免费生图？</b></summary>

客户端代码开源不等于 NovelAI 服务免费。需要自己的 NovelAI 账号、Token 和对应模型权限；Anlas、订阅额度与实际扣费以官方为准。软件显示的预计费用用于辅助判断。

</details>

<details>
<summary><b>只想生成图片，也要配置反推、转换和酒馆 API 吗？</b></summary>

不需要。基础 NovelAI 生图先配置 NovelAI Token 即可。图片反推使用视觉模型 API，提示词转换使用文本模型 API，酒馆对话使用对话模型配置；这些是可选能力，费用与连接状态分别计算。

</details>

<details>
<summary><b>能读取 ComfyUI / SD 图片参数，是不是也能运行这些模型？</b></summary>

原数据工具只读取图片保留的元数据，不会因读取而执行模型。兼容的提示词、尺寸、Seed 等可应用到 NovelAI；模型、VAE、LoRA 和工作流信息用于查看。桌面端另有独立的本地 ComfyUI 工作台，需准备并连接实际环境后才能执行受支持的工作流，不等于 NovelAI 能运行这些模型。

</details>

<details>
<summary><b>手机端只有基础生图吗？</b></summary>

不止。移动端已有酒馆、漫画、参考预设、在线画廊、反推与原数据等功能。桌面端和移动端不保证每个工具完全相同；例如桌面的本地画风相似度迭代仅 Windows 提供。各项平台差异见[功能指南](./docs/guide/FEATURES.md#platforms)。

</details>

更多连接、保存与报错排查见[首次使用教程](./docs/guide/GETTING_STARTED.md#troubleshooting)。

<a id="privacy"></a>
## 数据与连接方式

- 客户端通过 API 连接 NovelAI，不依赖网页登录自动化、Cookie 抓取或浏览器点击。
- 桌面端由 Electron 主进程处理 NovelAI 请求，渲染进程不直接持有 Token；凭据与设置保存在本机配置中。
- 生成会将提示词与所需参考图片发送给 NovelAI；使用反推、转换或酒馆时，相应输入会发送到你配置的模型服务。在线画廊、参考目录和 Tag/MCP 服务各自访问对应数据源。
- 原数据读取在本地完成，不调用生图接口、不消耗 Anlas；部分离线词库和已保存的参考预设也可离线查看。**离线查看不代表离线生图。**
- 提交 Issue 前请移除 Token、API Key、私人对话与敏感图片。

<a id="development"></a>
## 给开发者

桌面端：Electron + React + TypeScript。移动端：Flutter。

[源码运行与构建](./docs/guide/DEVELOPMENT.md) · [贡献指南](./CONTRIBUTING.md) · [第三方声明](./THIRD_PARTY_NOTICES.md) · [MIT 代码许可证](./LICENSE)

<a id="community"></a>
## 交流与反馈

[提交问题](https://github.com/2786886095/novelai-image-desktop/issues/new) · [查看已有问题](https://github.com/2786886095/novelai-image-desktop/issues)

NovelAI 交流群：**921985070**。欢迎交流软件使用、提示词和创作经验。

<details>
<summary>展开 QQ 群二维码</summary>

<img src="./docs/assets/qq-group-921985070.jpg" width="280" alt="NovelAI 交流群二维码，群号 921985070" />

</details>

---

看板娘为《原神》角色芙宁娜，宣传图为 AI 生成的非官方同人视觉，与 HoYoverse / NovelAI 无官方合作或背书关系。项目代码的 MIT 许可不授予第三方角色、商标或素材权利。配图说明见[视觉素材记录](./docs/assets/readme/ASSETS.md)。
