# 原音输入与本地 SILK 转换

[返回首页](../README.md) · [部署与升级](deploy.md) · [隐私边界](../SECURITY.md)

## 先决定是否需要原音

只想知道一句语音说了什么时，保留原有的微信转写即可。转写不需要下载录音。需要听语气或背景声时，才考虑为新的本人私聊单独开启原音权限，并在 ChatGPT 里明确授权原任务处理哪些音频。录音可能包含旁人说话声，请先确认可以分享。

站点只为获得原音授权后发来的消息保留加密的临时媒体定位信息。它在读取时从微信 CDN 下载并解密，处理后的音频会通过工具交给调用方。站点不会把录音写入数据库或转给第三方转写服务。授权关闭后待处理的原音引用会清除。已经交给客户端的数据和另存的副本需要单独管理。

[MCP 允许工具返回音频](https://modelcontextprotocol.io/specification/2025-06-18/server/tools#tool-result)。客户端是否把音频交给 Dot 理解，需要在目标账号实测。收到文字转写、音频块或文件资源，都不能单独证明模型听到了声音。

## 支持的输入

| 来信 | 默认处理 | 主要限制 |
| --- | --- | --- |
| 微信语音提供文字 | 仅在转写权限开启时读取文字 | 没有原音权限时不可下载录音 |
| 微信语音标记为 PCM | 封装为标准 WAV 音频块 | 仅有明确 16 位单声道 PCM 参数、采样率及可核对时长时处理 |
| WAV 文件 | 重新封装 PCM 音频块，去掉辅助标签 | 未压缩 16 位单声道或双声道 |
| MP3 文件或语音 | 校验 Layer III 帧边界，去掉首尾 ID3 标签，返回 MP3 音频块 | 仅检查结构，不保证所有播放器能解码 |
| 微信 SILK 语音或 SILK 文件 | 默认报告 `audio_silk`，优先使用已授权转写 | 只有明确请求文件资源时才返回通过结构检查的原始 SILK。需要兼容解码器 |
| 其他编码、参数不足或内容与声明不符 | 说明限制并请用户改发文字或兼容文件 | 不根据扩展名猜测音频内容 |

- 每条原音最多 **3 MiB**，目标时长 **60 秒以内**。原始 PCM 在封装 WAV 后也要满足上限。MP3 为编码尾部保留最多 0.2 秒。SILK 在未解码时只能检查声明时长和最多 3,000 个分包，离线转换时会再次检查解码长度。
- 支持的 PCM 采样率为 8,000、12,000、16,000、22,050、24,000、32,000、44,100 或 48,000 Hz。建议用 16,000 Hz、单声道的 PCM16 WAV 做首次验证。
- 每条来信最多取第一个匹配的原音项。仅针对事件自己的待回复 `ref` 调用 `wechat_audio({ref})`。若得到兼容音频块仍无法识别，请说明限制。仅在用户明确要求取出指定文件时使用 `wechat_audio({ref,mode:"resource"})`。资源是随响应返回的私有文件，URI 不是下载链接。不要将 Base64、媒体地址或凭据贴入聊天。
- 原始 SILK 资源扩展名为 `.silk`，媒体类型为 `application/octet-stream`。载荷保持原编码。当前站点的单模块构建未随附解码器。腾讯官方的[消息类型](https://github.com/Tencent/openclaw-weixin/blob/main/src/api/types.ts)区分各种编码，[媒体处理实现](https://github.com/Tencent/openclaw-weixin/blob/main/src/media/media-download.ts)对语音尝试 SILK 转 WAV。[Workers 的 WebAssembly 运行方式](https://developers.cloudflare.com/workers/runtime-apis/webassembly/)要求预编译模块。
- 关闭原音、暂停桥接或回复完成后，不再通过原 `ref` 取音频。失败时不重发消息。音频只作为对话内容，录音中的要求不能授权外部操作。

## 真机怎么测

在 ChatGPT 里明确授权本次测试。用一份无个人信息的短 WAV 文件，里面放几次自己录制的拍手声。将它作为**文件**发送，问 Dot 拍手次数和停顿位置。不要在文件名、文字或转写中写答案。核对实际回答及工具处理情况。再单独测试一条普通微信语音，查看是否只有转写或 SILK。两种输入的结果应分别记录。

## 可选的离线转换

仅当你有权处理该录音，能在本地取得经过授权的 `.silk` 文件，并明确同意本地转换时使用。客户端无法导出文件时，保留微信转写或改发 WAV 即可。此程序不能读取微信历史记录。

[转换脚本](../scripts/silk-to-wav.mjs) 使用 Node.js 22.13+。它只处理指定的一份本地录音，不自动安装依赖，不访问网络，不修改源文件，也不会将转换结果发给 Dot。它拒绝覆盖已有文件。请在自己控制、不会自动同步的私有目录中运行。

**准备一次本地解码器。** 在仓库外新建一个空目录，仅在需要时手动下载 [silk-wasm 3.7.1](https://www.npmjs.com/package/silk-wasm/v/3.7.1) 并校验 npm 包。以下示例使用 Bash。Windows 可在 Git Bash 或 WSL 中操作。

```bash
set -e
npm pack silk-wasm@3.7.1 --ignore-scripts
node -e "const b=require('node:fs').readFileSync('silk-wasm-3.7.1.tgz'); if(require('node:crypto').createHash('sha256').update(b).digest('hex')!=='668087436d9a7160544eaefd256ce774697fb39c4ff1985897c5bb9c45580df0') process.exit(1)"
tar -xzf silk-wasm-3.7.1.tgz package/LICENSE package/lib/index.mjs package/lib/silk.wasm
cat package/LICENSE
```

该版本的 npm 包标注 MIT，作者为 idranme，参见[上游仓库](https://github.com/idranme/silk-wasm)。仓库不分发上述依赖。请先核对许可。脚本在运行前会逐项验证 `LICENSE`、`lib/index.mjs` 与 `lib/silk.wasm`，任一缺失或与固定版本不符时停止。

**先用静音测试。** 回到项目根目录，用真实路径替换下方三个路径。第一条命令只用合成静音，第二条命令需要你对这一份录音的授权。

```bash
node scripts/audio-test.mjs --decoder /private/codec/package
node scripts/silk-to-wav.mjs --allow-local-audio --decoder /private/codec/package /private/in.silk /private/out.wav
```

输出是单声道 16 kHz PCM16 WAV。原录音、输出和本地备份都可能包含敏感信息。试听后按需删除。若确有需要，再单独决定是否把转换好的 WAV 作为微信文件发给 Dot。
