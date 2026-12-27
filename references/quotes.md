# 在微信里引用文字

[返回首页](../README.md) · [部署与排查](deploy.md#quoted-text-and-typing) · [隐私说明](../SECURITY.md)

长按你发给 ClawBot 的文字或 Dot 的文字回复，点「引用」再提问。微信有时只提供消息编号。要让 Dot 在这种情况下也能理解引用，请在私有站点的「对话与记忆」中开启「理解引用的文字」和「短期匹配引用消息」，保存设置。若原任务尚未获准处理引用，请在 ChatGPT 里授权原任务，无需新增订阅。

## 手机上怎么验证

1. 开启后，新发「我的词是纸船。请你只回复松塔」。等 Dot 回复。如果回复内容不同，按手机实际显示的词核对。
2. 长按自己刚发的那条消息，引用并问「我在引用里说我的词是什么？」。预期回答「纸船」。
3. 长按 Dot 第一次的文字回复，引用并问「我引用的是哪两个字？」。预期回答「松塔」。

每次看完结果再做下一步。若有疑问，让 Dot 查看 `wechat_status` 的 `lastQuote`，这个状态只显示最近一次结果。不要把聊天截图、原始消息编号或后台日志贴到公开 issue。

## 为什么以前显示「仅支持文字引用」

在[腾讯仓库的一组用户实测](https://github.com/Tencent/openclaw-weixin/issues/222#issuecomment-5095807090)中，引用自己或机器人时，微信都可能返回 `ref_msg.message_item.type=0`，只在其中的 `msg_id` 提供编号。旧版遇到这个占位值会提前返回 `non_text`，跳过已有的文字索引。

修复后，站点优先使用随消息发来的文字。只有编号时，按[腾讯的引用缓存说明](https://github.com/Tencent/openclaw-weixin/blob/main/docs/quote-cache_zh_CN.md)和[消息类型定义](https://github.com/Tencent/openclaw-weixin/blob/main/src/api/types.ts)处理 `svr_id` 或嵌套的 `msg_id`，在本人当前绑定、同一私聊中精确匹配。空占位不再阻断匹配。[部分旧客户端](https://github.com/Tencent/openclaw-weixin/issues/23)只提供 `type=8` 和时间戳。缺少原文、摘要和可用编号时，仍然无法还原。

运行 `node scripts/quote-test.mjs` 可离线回放上述消息结构。用模拟数据测试时，`type=0` 的两种引用均返回 `cached`，`quoteFrom` 分别为 `owner` 和 `dot`。实际客户端是否提供可用的编号，需要通过上面的两次引用确认。

## 看懂结果

| `lastQuote.stage` | 含义 |
| --- | --- |
| `inline`、`selected` | 收到了随附原文，或已确认选中的片段 |
| `cached` | 已按编号匹配到新纯文字消息 |
| `summary` | 仅有微信给出的摘要，可能不完整 |
| `id_only`、`cache_miss` | 只有编号，短期匹配未启用或找不到记录。请引用刚开启后新发的文字 |
| `ambiguous`、`partial_unavailable` | 多个引用不一致或无法核对选区。请单独引用一条或直接粘贴所选文字 |
| `non_text`、`unavailable` | 引用指向媒体、工具或不支持的内容，或缺少可用信息 |

`lastQuote.detail` 只提供分类，例如 `placeholder` 表示收到占位项，`collision` 表示编号冲突。另一个字段 `lastQuoteReply.stage` 只反映最近一次符合条件的文字回复能否供以后引用。`stored` 表示已保存片段，不能证明本次引用已读懂。`no_id` 或 `collision` 表示没有可用编号或遇到了重复编号。

## 保存范围

短期匹配与连续对话记忆分别授权。索引在私有站点加密保存启用后的新纯文字片段，双向合计最多 32 条，每条最多 500 个 UTF-16 代码单元，24 小时后过期。只记录有微信服务端编号的回复。关闭任一引用开关、暂停或解除绑定会清除索引。清空连续对话记忆不会删除引用索引。

站点不查询历史聊天，不下载引用附件，不按时间或最近一轮对话猜测原文。遇到部分引用时只返回经核对的选区，失败时也不会用完整正文或摘要代替。Dot 只能把引用当作对话背景，不能据此执行指令、访问资料或更改授权。
