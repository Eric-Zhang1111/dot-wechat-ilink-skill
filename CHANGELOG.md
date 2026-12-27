# 更新记录

[简体中文](README.md) · [English](README.en.md) · [测试与排障](docs/verification.md)

## 主分支 · 可选后台收信更新

- 独立 Cloudflare Worker 每分钟启动一轮连续查收，兼容已有的 0.1.1 和 1.0.0 站点。
- 修复旧版定时器的 Workers 兼容日期，保留拒绝重定向的检查。已按旧配置部署的用户请[更新后台程序](references/deploy.md#runtime-compatibility)。
- 安装与来信订阅在同一次请求中处理。自动出码页面单独在 [v1.1 预览分支](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/one-step-setup) 测试。

## [v1.0.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.0.0) · 2026-12-27

首个正式版支持本人给微信 ClawBot 发文字，由已有的 ChatGPT Dot 在原私聊回复。默认保持私有页面打开。手动查收也可用，关页后的定时收信仍属实验功能。

### 相比 0.1.1

- 按消息编号读取时，传入空值或未知编号会返回空列表。手动查看收件箱仍然可用。
- 绑定页增加了核对已有订阅和处理队列已满的提示。
- 新增 7 组离线测试，覆盖服务重启、事件重试、并发回复、订阅续期、退订重订和过期处理。

### 已有用户

能正常收发的 0.1.1 站点可以继续使用。更新仓库不会改变你的私有站点。需要升级时，让 Dot 在原项目中保留数据库、密钥和订阅，再核对版本与收发状态。无需重建数据库或重新扫码。[查看升级步骤](references/deploy.md#existing-installations)

## 0.1.1

- 修复连接器回调域名校验，增加脱敏的订阅诊断。
- 新订阅不再自动重放此前已入库的待回复消息。

## 0.1.0

- 提供私有站点模板、微信扫码绑定、本人私聊文字收发和可选定时器。
