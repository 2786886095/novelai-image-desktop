# 发行说明

## Latest — 跨端数据导入导出正式支持负面提示词库与 Android 统一目录兼容修复

- **负面提示词库纳入跨端数据导出与安全合并（全端）**：将 `negativePromptPresets` 正式纳入桌面端与移动端 `.naisbackup` 的「提示词、风格、负面词库与预设图」（`promptPresets`）分类并移出「应用配置」（`configuration`），实现非破坏幂等合并、权重与换行原样保留、重名自动编号并满足 100 字符上限校验，且导入应用配置不再误覆盖本机负面提示词库。
- **兼容旧版 `.naisbackup` 归档回退恢复（全端）**：导入旧版本生成的备份时，若 `data/prompt-presets.json` 不含 `negativePromptPresets`，自动从旧归档的配置项中回退读取并安全合并，不丢失历史负面预设。
- **Android 统一目录兼容加固**：将 `negativePromptPresets` 纳入 Android 统一目录的 `presets/prompt-presets.json` 管理，并修复已迁移老用户升级读取时的回退逻辑，确保已有负面提示词库无缝保留不丢失。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
