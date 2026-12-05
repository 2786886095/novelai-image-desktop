# 发行说明

## Latest — 修复桌面端拼车中转 V5 生图返回 422

使用 nai.pkppkq.bond 原生中转时，桌面端 V5 生图不再发送从图片元数据导入的 quality_boost: false。保留风格、提示词和保存的原图参数，流式与非流式请求都适用。官方直连和其他中转不变。桌面端还会在中转返回可识别的校验字段时显示该字段，不回显提示词或密钥。

修复在 Windows 上使用相同中转实测：V5 Full High，832×1216，28 步，CFG 5.5，仅一次请求，HTTP 200 并完整解码 PNG。Android 与 iOS 同步发行版本，不将此次桌面修复列为移动端新增功能。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 为未签名 IPA，需要自行签名，不能直接安装到普通 iPhone。
