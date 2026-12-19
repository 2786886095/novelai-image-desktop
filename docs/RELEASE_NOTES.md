# 发行说明

## Latest — 修复 NAI V5 剩余免费生图额度条异常消失与同步恢复

- **修复网络波动导致 V5 免费生图额度条彻底消失**：桌面端与移动端在账号刷新遇到临时超时或失败时，不再清空已缓存的 Opus 订阅等级、会员状态与上次 V5 电量读数，额度条保持可见并标记为缓存态，且双端定时轮询会在网络恢复及兼容反代上报电量时自动重新同步。
- **桌面端折叠账户栏时持续显示 V5 剩余额度**：收起左下角账户详情后，折叠标题行仍会紧凑展示 `V5 XX%` 剩余比例，避免折叠面板后误以为免费额度条消失。
- **双端统一兼容更多反代/中转的额度字段位置**：桌面端与移动端除 `subscription.usage` 外，均能解析位于 `/user/data` 顶层、`information` 或 `data` 包装层以及字符串数字格式的 `usage` 电量字段，账号自带的 `subscription.usage` 仍优先；不返回电量的积分站点不再误展示空白额度条。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
