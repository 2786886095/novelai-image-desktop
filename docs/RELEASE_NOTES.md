# 发行说明

## Latest — 修复超分 / 导演工具 / 氛围编码与更新检查静态代理缓存超时（双端同步）

- **全量接口升级按目标 URL 实时解析系统代理 / PAC（桌面端 + 移动端）**：修复在「先启动软件后开代理」或「从国内中转账号切回官方账号」后，生图正常但超分（`/ai/upscale`）、导演工具（`/ai/augment-image`）、官方氛围编码（`/ai/encode-vibe`）、官方询价（`/ai/generate-image/request-price`）、模型列表探测（`/models`）以及更新检查沿用启动时旧静态代理缓存而卡死 180 秒超时的问题；切换或移除账户后自动刷新系统代理缓存；移动端旧版超分与导演工具同步传入目标 URL 解析代理。
- **优化超分 180 秒超时提示**：超时报错在保留原有诊断信息的前提下，补充清晰中文排查提示并明确说明未自动重发、请先核对账单与代理节点。
- **保留双端更新源失败自动切换并记忆可用线路（GitHub ⇄ CNB.cool）**：PAC 模式下 `cnb.cool` 与 `github.com` 各自按真实目标域名解析代理或直连，避免国内镜像被误送至 GitHub 代理。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [GitHub 五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [CNB.cool 中国站高速镜像](https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
