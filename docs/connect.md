# 让原 Dot 完成接入和升级

[返回首页](../README.md) · [部署与验收](../references/deploy.md) · [本地命令](../scripts/connect.mjs)

## 用户只需说明想做什么

- 「把你接到我的微信，自动回复我发的文字。」新用户使用基础模式。Dot 核对原连接和任务，缺少时在本人私有站点准备接入，订阅生效后提供扫码入口。保持页面打开，第一次普通私聊就能验证收发。已有有效绑定跳过扫码。
- 「关掉页面也要继续收信。」Dot 先检查能否复用已有收信器。有可用的免注册方案时优先评估，确认所需设备、运行条件和授权。当前环境无法持续运行时，保持原接入方式，说明缺少的条件。不会默认注册外部账号。
- 「帮我更新微信助手，保留原设置。」Dot 核对原站点和任务，只升级本人授权的版本。普通连接请求不会触发升级。升级不会自动启用新权限或更换记忆档位。

下面的操作由原 Dot 完成。普通用户不需要运行命令、提供凭据或粘贴诊断结果。

## Dot 从哪里开始

从 [v1.8.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0) 读取完整源码。保留同一版本的 `SKILL.md`、`AGENTS.md`、`agents/`、`assets/`、`docs/`、`references/` 和 `scripts/`。如果已安装的副本缺文件，就直接读取该版本完整仓库。不要要求用户逐个传文件或自己配置服务器。

- 先核对原站点及已保存任务。已有可用连接时复用，已经是 `1.8.0` 就跳过部署。
- 需要部署时，在检出的正式版根目录运行一次 `node scripts/test.mjs --setup`。它会检查文件和环境，并运行 6 组接入测试。私有站点的源码另放一个目录。
- 本人只负责平台要求的授权和微信扫码。原 Dot 负责准备、核对、订阅并提供一个私有入口。用户只要求「检查能否关页」时，不增加账号、设备进程或定时任务。

## 确定下一步

在同一份已审核的仓库代码里运行 `node scripts/connect.mjs`。空输入从 `inspect_site` 开始。每次获得新的事实后，在标准输入传入一个**仅含下列必要字段的 JSON 对象**。不要把微信聊天、私有站点地址、项目编号、二维码、令牌、原始工具响应或任务内容作为输入。以下是检查原订阅的离线示例。

```sh
printf '%s\n' '{"site":"existing","ownerVerified":true,"originalDot":true,"task":"unknown"}' | node scripts/connect.mjs
```

输出 `next=inspect_task`。由 Dot 核对已保存的任务。每次只执行当前允许的一步，根据实际结果重新判断。缺少工具、用户授权或状态证据时停在相应步骤，不自动反复重试。

| 输入 | 按实际核对结果填写 |
| --- | --- |
| `site` | `unknown` 尚未确认、`absent` 已确认没有旧站点、`starter` 已注册的专用空白站点、`existing` 原站点 |
| `ownerVerified` | 本人拥有且仅本人可访问，原站点和本地项目已核对才传 `true`。该布尔值不替代实际访问控制 |
| `originalDot` | 确认是负责来信的原 Dot 才传 `true` |
| `task` | `unknown` 未核对、`absent` 已核对不存在、`matching` 唯一匹配的已保存任务、`conflict` 重复或不匹配 |
| `mode` | 默认 `basic`，用户明确要求关页收信才用 `cloud`。沿用已有云端收信器 |
| `manualOnly` | 本人只要求手动处理时传 `true`，跳过自动流程 |
| `status` | 对已运行站点，取同一次 `wechat_status` 的 `version`、`bound`、`subscribed`、`paused`、`timer`、`timerSource`、`schedule`、`poll`、`error` 和 `receiver`。同时保留可用的 `subscriptionCheck.stage`（无记录时保留 `null`）、`delivery`、`pending`、`uncertain`、`replyQueue`。用站点实际返回的毫秒时间，不自行补写 `receiver.checkedAt`。缺失或超过 130 秒时重新读取 |
| `scheduleInactive` | 有历史定时查收记录时，先核对原定时任务。确实没有启用中的定时查收才传 `true`，不要仅凭记录时间判断 |
| `scheduleVerified` | 仅定时查收使用。在关页状态下，原计划两次独立执行与站点 `schedule` 记录吻合后才传 `true`。不可同时声明计划已停或常驻收信已验证 |
| `upgradeVerified` | 私有发布后实际核对线上版本、工具、绑定、订阅、功能设置及已有流程仍正常才传 `true` |
| `backgroundVerified` | 在当前连接上关闭全部页面后，按[关页验收](../references/deploy.md#closed-page-verification-and-shutdown)确认独立查收持续推进才传 `true` |
| `replyVerified` | 本人确认当前模式下新私聊收到了匹配的一次回复才传 `true`。关页验收不能沿用开页时的结果 |

返回的 `next` 是下一步，`actor` 区分 `dot`、`owner` 和 `done`，`instruction` 给出处理建议。可选的 `source` 只包含本地安装计划或已完成的本地变动。它不会返回站点、账号或来信内容。

- `register_site` 只在已核对没有站点和任务后出现。按[新建站点流程](../references/deploy.md#prepare-a-new-site)注册本人私有站点。
- `subscribe_once` 只在确认没有任务也没有订阅时出现。由原 Dot 按 [AGENTS.md](../AGENTS.md) 执行一次，并实际回读任务、订阅与验证回执。出现 `reconcile` 时先核对已有任务，不能再创建一个。只看到已订阅却缺少验证回执时不出码。若上次是暂时性失败，核实站点和原 Dot 两处都未创建任务或订阅后，按安装说明最多重试一次。保留暂停状态，不重放结果不明的消息。
- `bind` 仅对未绑定用户提供已核对的私有入口。页面自动出码后由本人确认，不把二维码复制到聊天里。已绑定用户直接核对实际收信方式。
- `probe_background` 代表尚未见到有效后台查收。先核对已有收信器，再按[关页收信指南](background.md)探测当前环境可持续使用的后台能力。没有可用能力时不能承诺关页收信。`verify_background` 表示仍需验证，`cloud_ready` 还要求已核实回复。
- `inspect_schedule` 先查已有定时任务。`scheduled_ready` 只表示定时查收验收通过。`connected_ready` 表示收发正常并沿用原收信器，未单独验收关页持续收信。
- `verify_reply` 可用普通私聊验证。不要代替用户发消息，也不用重复发送固定测试口令。

## 原地安装与更新

只有原 Dot 在核对[部署条件](../references/deploy.md#preflight)、本人身份、原任务和本地源码后才可运行。下面每条命令都要通过标准输入传入对应 JSON，由原 Dot 传递。路径是原站点检出目录，不能指向本仓库或其他项目。先审查计划，再按请求范围应用。

```sh
node scripts/connect.mjs /absolute/site --new
node scripts/connect.mjs /absolute/site --new --apply
```

仅限已确认的专用空白站点。输入包含 `site="starter"`、`ownerVerified=true`、`originalDot=true`、`task="absent"`，不传 `status`。第一次应用后按部署指南配置新站点并发布。重复运行时先核对发布结果，保留已有密钥。

```sh
node scripts/connect.mjs /absolute/site --upgrade
node scripts/connect.mjs /absolute/site --upgrade --apply
node scripts/connect.mjs --upgrade
```

仅在用户明确要求升级时使用。输入包含原站点核验结果和新鲜状态。前两条命令复用 [install.mjs](../scripts/install.mjs) 验证完整源码、构建和数据库结构。线上版本与本地已知模板必须相符。正常升级只改 `worker/index.js`。未知或自定义源码、任务不一致、收发异常或状态失效时，先排查，不强制覆盖。

`publish_upgrade` 表示本地更改已完成。由原 Dot 在原项目验证构建、私有发布、保持原有授权及收信器。最后一条命令不传目录，使用发布后的新状态核对。看到 `verify_upgrade` 后，按[升级验收](../references/deploy.md#existing-installations)读回并核对，再传 `upgradeVerified=true`。看到 `upgrade_ready` 表示原地升级已核对，可在下一次普通私聊时验收收发。若本地已更新但线上仍是旧版，会提示 `check_publication`，先查原项目的构建和发布状态，不重写、不重建、不重复部署。微信登录过期时先核对原登录，直接解绑会删除本站数据。

这些命令本身不会联网、创建站点或任务、部署服务或更改线上授权。不传 `--apply` 不改本地源码。出现 `confirm_source`、无有效输入却请求写入或命令失败时，先检查本地差异，不改用直接覆盖。

<a id="device"></a>

## 旧版本机收信器

本分支不再指导向其他设备交付站点凭据。仅核对旧进程的状态和查收时间，不重建或迁移。经本人确认停用时，先结束原进程，确认查收时间停止更新，再按[关页收信](background.md)核对其他任务。保留微信绑定、数据库和原来信订阅。

## 离线测试

运行 `node scripts/connect-test.mjs` 和 `node scripts/receiver-test.mjs`。测试使用模拟状态和临时站点，覆盖连接复用、扫码条件、任务冲突、关页查收、异常中止、安装、只改一个文件的升级、重复执行及输出脱敏。真实扫码、订阅及关页收信仍须在对应账号中核对。
