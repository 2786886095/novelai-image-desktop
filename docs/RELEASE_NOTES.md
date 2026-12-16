# 发行说明

## Latest — 修复 Android 启动转圈闪退（SharedPreferences OOM）与无损自动迁出救援

- **修复 Android 端因历史/酒馆/漫画/批量数据膨胀导致的启动转圈闪退与「屡次停止运行」（#106）**：在 `MainActivity` 注册 `SharedPreferences` 插件之前新增低内存流式 SAX 迁出器（`LegacyPreferenceOffloader`），以恒定约 2 MiB 内存将 `FlutterSharedPreferences.xml`（兼容 `.xml.bak` 日志优先语义）中超限的大型数据项（生图历史索引、酒馆对话、漫画/批量工程、预设配置、图库收藏与画师索引缓存等）原子迁出至应用私有目录的独立按需读取文件（`private_kv`），仅在原 XML 中保留极小指针并完成校验后原子替换；已出现启动闪退的用户直接覆盖安装即可无损恢复启动并保留全部本地数据。
- **开启 Android 大堆支持并接入全链路按需私有文件键值层**：在 `AndroidManifest.xml` 中启用 `android:largeHeap="true"` 提升 JVM 内存裕度；扩展 `UnifiedStorage` / `UnifiedPreferences` 实现阈值自动溢写、透明解引用、收缩回迁与删除清理，同步将图库收藏、画师标签缓存、画师身份索引、画师实验室/修复收藏、跨端备份恢复、Agent 备份校验与低内存抢救快照（`BackupPreferenceSnapshot`）全部打通，并新增原生崩溃脱敏日志记录与 Android JUnit / Flutter 自动化回归测试。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
