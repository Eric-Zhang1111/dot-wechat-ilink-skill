# 原地升级到 v2.0.0-rc.1

仅适用于已经部署的 **2.0.0-alpha.2 或 2.0.0-alpha.3**。先让原来的 Dot 在同一个插件里检查 `wechat_status.version`。已经是 rc.1 就直接到第二步。V1.8 私有站点请看[切换说明](cloud-v2.md#switch)。

初次部署时 Cloudflare 会把模板复制到个人 Git 账号。上游更新不会替换这个副本。**不要再点新建部署，也不要解除微信绑定。** 等当前来信和交付处理完再更新。替换订阅时可能短暂中断收信，旧的待答引用将失效。

## 第一步 · 只更新原 Worker 的运行文件

下面两种方式任选一种。

### 让能写 GitHub 的 Dot 处理

将这一段发给负责收信的原 Dot，无需终端。GitHub 插件需能访问你的部署副本。

```text
请把我的 Dot 微信助手从 V2 alpha.2 或 alpha.3 原地升级到 2.0.0-rc.1。
只按 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/v2-cloud/docs/upgrade-v2.md 操作。
先用 wechat_status 核对原版本，确认原 Worker 唯一对应的个人部署仓库和生产分支，固定上游 v2-cloud 提交。核对文末六个路径的旧版 Git blob ID。
匹配后，我授权你仅在个人部署副本中，以刚核对的分支头为前提，一次性提交这六个新版运行文件，核对新版 ID 并等待原 Worker 构建。若已经是新版，不重复提交。
不新建 Worker、Site 或收信任务，不改原地址、数据库、管理密钥、绑定、定时器或上游仓库。不使用终端，不索取密钥。目标不唯一、文件不符或分支已变时先停下。
线上版本确认后引导我在原插件授权多媒体和进阶设置并刷新工具。核对原订阅，复用并更新对应来信任务。绑定仍有效就跳过扫码。每条本人新私聊只按当前事件 ref 回复一次。
先只做普通问答，其他功能按已确认的设置和单独授权执行。不要开启新派工、定时任务或主动推送。
```

### 在网页手动更新

1. 下载 [alpha-to-rc1.zip](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/raw/refs/heads/v2-cloud/updates/alpha-to-rc1.zip) 并解压。仅用于下方文件未做定制的安装。
2. 打开 Cloudflare 项目连接的**自己的 GitHub 仓库**，核对生产分支。在根目录点 **Add file → Upload files**，把解压出来的 `cloud`、`scripts` 两个文件夹一起拖进去。不要上传 ZIP 本身或删除原文件夹。
3. 核对下面六个路径，一次性提交。GitLab 用户可以在网页编辑器更新同样的文件。只覆盖对应文件，保留 `wrangler.jsonc` 和所有部署配置。
4. 等原 Worker 构建完成。若未启用自动发布，在 Cloudflare 对原 Worker 构建这次提交。刷新原网址，页眉和 `wechat_status.version` 应显示 **2.0.0-rc.1**。

精简包只替换运行文件。个人副本的说明、测试和 package.json 可能还显示旧版本，请以线上状态为准。已在同一构建环境对照过两个旧版应用更新包后的 Worker，均与完整 rc.1 构建产物逐字节相同。

## 第二步 · 在原插件确认新增权限

1. 沿用现有能力就无需扩大授权。要测试所有功能，在 [ChatGPT 插件](https://chatgpt.com/plugins) 重新连接原微信助手，核对域名，勾选「开启多媒体」和「允许进阶设置」。曾关闭多媒体时，先在自己的 Worker「多媒体授权」中重新开启。若用新连接替换订阅时未选择进阶授权，之前的进阶记录和配置会被清理。
2. 连接后在原插件点 **Refresh** 更新工具。在原 Dot 的新对话里选择同一插件，核对原来的来信任务并恢复原订阅。已有有效绑定无需再扫。若出现 `subscriptionConflict`，先核实并处理原连接，勿重复建任务或抢占另一条有效订阅。
3. 检查 `bound`、`subscriptionAuthorized`、`mediaAuthorized`、`advancedAuthorized` 均为真，`paused` 为假。打开原助手页的「管理连接、功能与收发记录」→「功能设置」，选好项目并确认保存。
4. 将「复制进阶接入指令」发给原 Dot。确认已有任务看得到对应工具且不会重复回复。需要原生派工和主动发件时，按[进阶用法](dot-workflows-v2.md)另行确认范围。

<a id="test"></a>

## 第三步 · 发新消息验收

用[真机清单](rc-checks.md)验证关页收信、照片、语音、文件、连续记忆和独立交付。旧图不会自动补读。无需把私聊或凭据发到 GitHub。

## 更新文件清单

同一列为一个版本的 Git blob ID。「新增」表示该路径原本不存在。先确认个人仓库及目标分支，再核对同一上游提交。已定制或混合版本需审阅差异，不能盲目覆盖。

| 路径 | alpha.2 | alpha.3 | rc.1 |
| --- | --- | --- | --- |
| `cloud/features.mjs` | 新增 | 新增 | `d8432452e63e2932bf1f288b8ff2b26437ed1e71` |
| `cloud/index.mjs` | `1ac22466b4c53b68d7a78bc9cb063993fc9b71f3` | `612fda102b06b952b8b64f8a27365db91be64e1c` | `74005eaf6fa49cadd92d16b15dd9e96f5888294c` |
| `cloud/oauth.mjs` | `291006f0a9091b96c8107e54351700afa57bcfa5` | `d18ec4c3196f164f2c59490c30986f9c8182d7f1` | `dc0afbdf093518808acb9b0ae0ec6dca16513168` |
| `cloud/page.mjs` | `0909f1efb28cc835be3c9aff2e68c51834097b60` | `a3078760b2d3fd597362a1504afabedc4f6ed1cf` | `aad64fbe8736468079dc62edebd1c932c83ec7f4` |
| `cloud/receiver.mjs` | `16d2eb22293a30fb4aacb43dc80545d3b0b6b21a` | `fa2e3d0b0bfc0543a1e2a540bfbbb5accd0e0e85` | `fa2e3d0b0bfc0543a1e2a540bfbbb5accd0e0e85` |
| `scripts/cloud-build.mjs` | `bc289f2bbda50ea84f5469c74bc7b0d0c3d1db70` | `aeb731af0c58772eda6a570f8ac398b7e3b55f22` | `851d0dce8a51c357874b6511b973e7757ad2b512` |

升级包 SHA-256 为 `1f0408aad717c09b934d0884415372aac58c58fcbbaf9022f4f21be96ce6b8a7`。

[生成脚本](../scripts/cloud-upgrade-zip.py) · [Cloudflare 部署按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/) · [GitHub 网页上传](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository) · [刷新 ChatGPT 插件](https://developers.openai.com/plugins/deploy/connect-chatgpt)
