# 发行说明

## Latest — iOS 真机收藏、相册选图导入、侧载临时目录与全端分享全面修复

- **iOS 真机 `/private/var` 路径兼容与原生文件桥接加固（#102）**：修复 iOS 真机上 `URL.standardizedFileURL` 自动剥离前导 `/private` 与 `/private/var/...` 路径冲突导致的收藏与读图报 `Image unavailable` 问题；同步排查并修复原生写入、重命名、删除、WebP 恢复与书签恢复等全链路同源路径校验，以及本地收藏目录路径规范化。
- **iOS 容器与侧载环境相册选图/粘贴/导入修复（#102）**：将 `NSTemporaryDirectory()`（含容器级 `tmp` 软链映射）纳入只读安全授权范围，同时保留禁止嵌套软链、`O_NOFOLLOW` 与 64 MB 大小上限检查，解决 LiveContainer 等环境下加载图片、导入参考图预设与粘贴/拖放图片失败的问题。
- **iOS 自有沙盒目录书签自愈**：用户选择应用自有沙盒目录时不再写入会过期的外部 security-scoped 书签，并在启动时自动清理历史遗留的自有目录书签，避免重启后出现权限过期提示。
- **移动端全部 15 处分享入口统一适配新版 iOS / iPadOS（#102）**：封装统一的 `shareFilesSafely` 安全分享辅助方法，自动为收藏、图库、备份、Agent、酒馆角色卡、批量重绘、漫画、元数据、模板库与词库等全部 15 处分享入口计算合法的非零视口内 `sharePositionOrigin`，彻底消除 `share_plus` 分享报错。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
