# 发行说明

## Latest — V5 透明底重绘与权重解析修复 + CNB.cool 中国站免登录高速镜像

- **修复 V4/V5 数字结尾权重块触发爆色噪点（双端同步）**：当加权标签以数字结尾且紧跟闭合符 `::`（例如 `0.5::reverse:1999::`）时，NovelAI 解析器会将末尾数字连同 `::` 误判为超高权重前缀，导致重绘或生图区域出现大面积橙/绿噪点团。双端现已在请求组装前自动在数字与闭合 `::` 之间补齐空格，保留合法链式权重且不破坏历史元数据回放。
- **修复 V5 透明底 PNG 重绘偏色与黑边（双端同步）**：V5 默认开启 `straight_alpha` 防止透明背景预乘黑底发散；对不透明原图与二值蒙版执行隐写 Alpha 清理与 3 通道 RGB 编码；对 V5 透明原图执行不透明边界像素 RGB 外扩（杜绝零透明黑底洞），并采用预乘 Alpha 羽化合成与缩放，消除半透明边缘黑环。
- **新增 CNB.cool 中国站免登录高速镜像（双端下载与软件内更新）**：彻底移除旧 Gitee 镜像，改用 CNB.cool 公开镜像站承接五平台发行附件与软件内更新；支持在桌面端和移动端「设置 → 下载与更新源」一键切换 `GitHub` / `CNB.cool`，沿用严格的固定版本 URL、HTTPS 域名白名单及 SHA-512 / SHA-256 完整性校验。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [GitHub 五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [CNB.cool 中国站高速镜像](https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
