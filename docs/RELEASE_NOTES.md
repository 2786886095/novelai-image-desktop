# 发行说明

## Latest — 支持中转/反代展示 V5 电池电量信息

- **全端保留并展示中转/反代返回的 V5 电池（`subscription.usage`）信息**：修复桌面端与移动端此前检测到中转账号时主动丢弃服务端返回电量读数的问题；当兼容反代或双池中转通过 `/user/data` 或 `/user/subscription` 返回电量字段时，现在会完整保留并显示 V5 电量进度条、剩余可生图张数估算、详情弹窗与定时同步（未返回电量字段的普通中转仍保持空白不伪造，且中转账号计费判定继续保持 `hasActiveSubscription: false` 的原有安全边界）。
- **兼容仅返回百分比及非 Tier 3 的双池反代**：当反代仅提供 `usage.percent` 而省略 `timeUntilNextPercent` 时同样支持解析展示（并隐藏无意义的 0% 日恢复文案）；若仅返回电量未返回 Anlas 余额，不再误标为缓存过期态，临时刷新失败时保留上次电量读数并提示缓存状态；切换至非 V5 模型时仍保持界面精简隐藏。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
