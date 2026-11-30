# 发行说明

## v3.1.5 — 桌面与手机中转生图修复

- 账户管理显示实际生图地址，区分只读验 Key 和生图权限。检查误填的模型列表、询价或生图操作地址，保留服务商自定义前缀。
- 中转路径异常或流式接口返回网页时给出配置提示，不自动换路重发。批量请求需要核对路径时暂停剩余任务；手动继续才发送下一张，可取消。
- OpenAI 兼容接口区分网页、错误 JSON 和结果下载失败。已收到图片链接但下载失败时，不重新提交生图。

Windows、macOS、Linux、Android 请从 Latest 附件手动下载对应平台包。iOS IPA 未签名，须自行签名，不能直接安装到普通 iPhone。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)
