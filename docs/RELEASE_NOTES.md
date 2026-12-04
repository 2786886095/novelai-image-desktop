# 发行说明

## Latest — 拼车站氛围参考编码不再被短超时打断

使用 nai.pkppkq.bond 原生中转账号时，桌面和手机现在最多等待 10 分钟完成氛围参考编码；桌面端还会按编码地址使用与生图一致的代理设置。未收到有效编码不会继续生图，超时或断线不会自动重发付费编码。结果不确定时，请先在站点核对任务与扣点记录。

只调整该站的氛围编码，不改变普通生图、官方直连、其他中转或计费规则。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 为未签名 IPA，需要自行签名，不能直接安装到普通 iPhone。
