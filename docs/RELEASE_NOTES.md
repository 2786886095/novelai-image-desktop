# 发行说明

## Latest — 手机端原生一键导入、桌面大图库流式 ZIP64 自动备份、右键打开文件位置与画风迭代脚本自愈

- **手机端（Android / iOS）补齐原生一键导入中转账号**：Android（`AndroidManifest.xml` / `MainActivity.kt`）与 iOS（`Info.plist` / `AppDelegate.swift`）注册 `langbai-novelai://relay/import` 自定义协议，完整支持冷/热启动、单次导入码固定 POST 兑换、SHA-256 原子防重落盘与敏感信息脱敏；任务进行中仅保存不切换账号，空闲时自动选中并尝试只读积分刷新，支持五语全局提示。
- **桌面端流式 ZIP64 自动备份与失败退避（#103）**：基于 `yazl` / `yauzl` 改为逐文件流式写入与校验，彻底解决包含图片且图库超过 4 GiB 时因整包缓冲触发的内存溢出（OOM）；新增持久化失败退避策略（1h 至 24h 指数退避）避免重启死循环扫描，补充失败 Toast、设置页下次重试时间显示，并确保仅在新备份校验成功后才轮转清理旧备份。
- **桌面端图片右键菜单新增「打开文件位置」（#104）**：支持五国语言，点击后在系统文件管理器中定位并高亮选中本地图片；原文件被移动或删除（含页面图裂态）时自动降级打开原目录并提示，同时保持白名单、UNC/ADS 与符号链接安全边界。
- **画风迭代脚本 `app.asar` 内嵌只读备份与自动自愈**：构建与打包阶段自动为 `artist-detective-live.py` 与 `artist-detective-check.py` 生成带 SHA-256 校验的封存备份并随 `app.asar` 一同受进程句柄锁保护；外置文件因 `%TEMP%` 清理或杀软误删损坏时自动恢复到持久 `userData` 目录并正常启动，提供五语排查指引，且打包冒烟门禁逐字节核验。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
