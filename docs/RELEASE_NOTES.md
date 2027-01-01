# 发行说明

## Latest — 双端更新源失败自动切换并记忆可用线路（GitHub ⇄ CNB.cool）

- **默认 GitHub + 失败自动切换 CNB.cool 中国站并记忆新默认源（桌面端 + 移动端）**：软件初始默认仍以 GitHub 为首选更新源；当检查更新或下载安装包（Windows Setup EXE / Android APK）遭遇网络超时、断连或 HTTP 异常时，自动切换至另一官方同源站点（GitHub ⇄ CNB.cool，绝不回退旧 Gitee 或第三方源）继续完成更新。只要备用源成功，自动将其持久化记为新的默认更新源并同步刷新设置界面，让海外用户始终走 GitHub、国内直连用户首次自动切源后后续每次更新秒连 CNB.cool。
- **不降级完整性与安全边界**：无论命中 GitHub 还是 CNB.cool，均严格校验固定版本下载 URL、HTTPS 域名白名单（`github.com` / `githubusercontent.com` 或 `cnb.cool` / `asset.cnb.cool`）、精确文件字节数及 SHA-512 / SHA-256 哈希；本地目录保护拦截、用户取消或非法域名重定向立即中止不重试。
- **CNB.cool 镜像流水线稳定性增强**：统一 `cnb-mirror` 仓库级串行并发锁，消除 `push` 与手动补同步并行推送 `main` 时的锁冲突。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [GitHub 五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [CNB.cool 中国站高速镜像](https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
