# 发行说明

## Latest — 画风迭代内置脚本封存备份、自动哈希自愈与清晰报错指引

- **画风迭代脚本 `app.asar` 内嵌只读备份与自动自愈**：构建与打包阶段自动为 `artist-detective-live.py` 与 `artist-detective-check.py` 生成带 SHA-256 校验的封存备份并随 `app.asar` 一同受进程句柄锁保护；当外置 `app.asar.unpacked` 脚本因便携版 `%TEMP%` 临时目录清理、杀毒软件误删隔离或截断损坏而缺失时，自动校验哈希并原子恢复到持久目录 `userData\artist-detective-scripts\<sha256>\` 后正常启动，彻底解决 `Artist Detective runner missing` 报错。
- **五语本地化诊断提示与校验报错修正**：若连自愈落盘也被安全软件拦截，按便携版与安装版分别提供五语清晰排查指引（含缺失路径、错误码、杀软隔离区恢复与 Setup 安装版覆盖重装建议，并说明模型与历史记录不受影响）；同步修复校验脚本缺失时可能被误报为缺少模型文件的问题。
- **全平台打包冒烟门禁补齐**：桌面端 `packaged-runtime-probe` 门禁同步核验两个外置画风迭代脚本与 `app.asar` 内嵌封存备份逐字节一致，防止后续发版遗漏或误解包。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
