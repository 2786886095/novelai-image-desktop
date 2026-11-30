# 发行说明

## Latest — 更新下载遇到 HTTP 403 时的恢复

- Windows：版本查询的 API 被拒时改读官方更新清单；发行附件直链被拒时可尝试同一附件的 GitHub API 入口。下载跳转按实际域名匹配代理，安装前仍核对大小和 SHA-512。
- Android、iOS：已发现新版本但附件 API 不可用时，改读该版本的 verification.json，仅使用对应 APK 或 IPA 的大小和 SHA-256。无可靠校验信息时保留更新提示与官方发行页，不在应用内下载或安装未经验证的包。
- macOS、Linux 仍通过发行页手动下载。所有官方入口均可能受当地网络限制；修复不会自动关闭代理或跳过完整性校验。已安装的旧版若卡在 403，可先从本页手动更新。
- iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)
