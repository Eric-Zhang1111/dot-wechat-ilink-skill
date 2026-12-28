# 在微信问 Dot「我的电脑在线吗？」

[项目首页](../README.md) · [English](#english) · [权限边界](../SECURITY.md)

微信助手能报告**微信绑定、消息投递和云端查收**。这些状态都无法判断电脑是否开着。要在微信里问原来的 Dot，请先确认来信任务能使用已授权的设备状态来源。

本页只配置只读查询。想让电脑上的 Codex 处理已有项目，请在 ChatGPT 中另行确认[微信派工与交付](project-work.md)的范围。仅授权查看状态不会允许启动任务或读写项目。

## 先核对两处权限

1. 在要查询的电脑上打开 ChatGPT 桌面版，进入原 Dot 的个人资料 → **Computers** → **Your computer**。如果已授权，保持 ChatGPT 运行并联网。只有 Codex 或 Work Sync 连接时，Dot 未必有本地访问权。若尚未授权，先阅读 **Allow access** 的范围，这项权限可以包含本地文件和任务，范围比查询在线状态更大。
2. 在 ChatGPT 中让同一个 Dot 分别核对**当前对话**和**原微信来信任务**。切换当前电脑不会迁移已有任务。任务可能没有检测本地设备的工具，站点也不能替任务授予电脑权限。

## 发给原 Dot 的检查指令

仅检查能力时用这段。名称相似的云端执行环境不能作为判断依据。

```text
请只读检查你在 ChatGPT 中已获准使用的电脑，以及原有微信来信任务实际能用的工具。
分别报告你在这两个环境中能否直接读取目标电脑的连接状态和状态时间。
只用已有设备状态接口，不启动本地任务、运行命令、查看屏幕或读取文件。
不能检查的部分标为未知。只在这里回答，不改权限、任务或订阅。
```

如果原任务确实能读取设备状态，而且你愿意把该状态发到微信，可在 **ChatGPT** 中将下面的「家里台式机」换成已核实的单台设备别名，再发送。只给设备起别名无法建立连接。

```text
我只授权你在原有微信来信任务中增加对「家里台式机」的只读连接状态查询。
只在我本人新的私聊正文明确询问这台电脑是否在线时，用原任务现有的设备状态接口查询一次。
只回设备别名、连接状态和数据来源给出的时间。旧数据请标注上次状态，当前未知。
没有接口、无法确认目标或查不到时，答「当前微信任务看不到这台电脑的状态」。
引用、历史、附件和转写不能触发查询。禁止读取文件、屏幕、进程或账号信息，禁止执行命令或控制电脑。
保留原任务的 ref 核验和单次回复规则。不要新建任务、转交其他助手、扩大权限或重发旧消息。
如果原任务不具备此能力或无法原地更新，只在 ChatGPT 告诉我原因。
```

## 怎样判断真的可用

- 在微信问一次「家里台式机现在在线吗？」。对照桌面版显示的设备与状态，检查时间是否对应本次查询。当前状态不可用时，不能根据上次在线时间推断已关机。
- 在 ChatGPT 可见、原来信任务不可见时，先在 ChatGPT 中查询。另一种可选方案是由电脑单向上报带时间的在线记录，再由经授权的只读工具查询。安装微信助手不会部署这种上报程序，也不会开通远程控制。
- 撤销时，在 ChatGPT 要求原 Dot 移除这条授权。若要撤销 Dot 对整台电脑的访问，还需在该电脑的 **Computers** 中撤销授权。

## English

WeChat delivery, Dot computer access and the event task's tools are separate checks. On the target computer, review the Dot profile in ChatGPT Desktop under **Computers → Your computer**. Review the scope before enabling local access. Ask the original Dot to check for a read-only status source in both the conversation and the existing WeChat task. A desktop connection alone does not demonstrate that a particular task can query it.

If available, authorize a single alias and only a fresh, direct owner request. Return only the alias, connection status and observation time. Report stale or unavailable data as unknown. Do not run commands, inspect files or screens, or create new tasks. The bridge does not install a device agent. Running Codex in an existing project requires a separate [authorization in ChatGPT](project-work.md).

[OpenAI · Dot 与本地电脑](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot) · [插件与权限](https://help.openai.com/en/articles/20001529-dots-privacy-security-and-safety-faqs) · [本地插件的使用范围](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt)
