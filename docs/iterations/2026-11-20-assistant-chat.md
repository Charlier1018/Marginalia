# 页边助手接入真实对话：2026-11-20

## 交付范围

将叶子悬浮助手的界面演示改为真实 DeepSeek 多轮对话。支持围绕当前文章或选区提问、流式显示、停止生成、失败重试。按用户要求，不实现回答加入批注，不写入文章或批注数据库。

关闭面板时停止当前请求，已显示的对话暂留在内存，重新展开可查看。离开文章后组件卸载，清除对话并取消请求；不提供跨刷新或跨文章的聊天记录存储。

## 方法与文件

- src/ReadingAssistant.tsx：演示状态替换为真实问答状态机（loading/done/error/stopped）。用户点击发送或重试才请求；快捷问题只填入输入框。同步请求锁避免双发。保留部分回答，明确错误/停止状态；重试替换末轮而非重复添加问题。
- src/assistantChat.ts：使用现有 TextAnchor 校验引用。无选区发送编号后的当前英文正文；有选区只发送涉及段落及引用。仅保留最近最多 6 轮完整问答，按 24,000 字符预算进一步裁减，不把失败和停止的回答传入历史。文章正文上限 60,000 字符，引用上限 6,000 字符，问题上限 2,000 字符。过长文章明确要求缩小引用范围，不静默截断正文。
- src/chatStream.ts：共享异步行读取器，使用 TextDecoder 增量解码，处理网络分包、中文跨字节和 CRLF。结束或取消后释放流读取器。
- server/assistantChat.ts：独立 /api/assistant-chat 本地中间件，校验来源、方法、输入及历史；在服务端读取密钥并调用 DeepSeek。服务端生成系统提示词，不接受前端自定义 system 角色。沿用 deepseek-flash、关闭思考模式，开启 stream，回答上限 4096 tokens、90 秒超时。解析上游 SSE，将正文增量转成 NDJSON 交给前端。只有收到正常结束和非空正文才标记完成；截断、异常、断流会报告失败并保留前端已有内容。
- server/deepseek.ts：将新中间件挂接到现有 Vite 开发及预览服务，沿用同一密钥配置。
- src/readingAssistant.css：真实回答的排版及生成状态样式。输出通过 React 纯文本渲染，不执行模型生成的 HTML。

这是提示词与上下文管理的工程接入，没有训练、微调、向量检索或工具调用。提示词要求依据原文标注段落编号、区分背景补充、材料不足时说明、不假装联网或保存数据；目前段落标注是模型生成文本，不是可点击或经过事实校验的引用。

流式协议依据 [DeepSeek 官方 Chat Completions 文档](https://api-docs.deepseek.com/api/create-chat-completion/)。前端使用 fetch/ReadableStream 与 AbortController；服务端监听连接关闭，尝试取消上游请求。这不保证已产生的供应商费用被撤销。

## 验证

新增 server/assistantChat.test.ts（13 项）、src/assistantChat.test.ts（4 项）、src/ReadingAssistant.test.tsx（3 项）。覆盖中文跨字节分包、完整流与异常流、HTTP 来源/输入/密钥边界、两次以上增量转发、上下文选择、最近历史、追问、错误重试不重复问题、停止片段不进入历史、关闭保留与换篇清除。

全量回归 42 个测试文件、219 项测试全部通过；TypeScript 与生产构建通过。测试日志：verification/assistant-chat-tests.log。构建仍有主包超过 500 kB 的提示，本轮未扩大为打包重构。

verification/reading-assistant-preview.cjs 已更新为真实界面的模拟接口检查，覆盖两轮对话的历史传输、桌面/390×844 手机/暗色模式、引用移除与 Escape。截图中的回答明确标注模拟内容，不代表模型效果。

另执行 verification/assistant-chat-live.cjs，用自编短句经本地真实接口发起两次付费 DeepSeek 请求，结果保存在 verification/assistant-chat-live.json。首轮将比赛语境中的 swept 解释为横扫并标注第1段；第二轮依据历史给出近义表达。分别返回 37 与 24 个文本增量，耗时约 1.536 秒、1.145 秒。它们只是两次连通性和语境冒烟检查，不是速度指标、准确率或真实用户效果评估。脚本不包含 API 密钥，重复运行会再次产生请求费用。

## 局限

当前是文本阅读对话，未接联网、批注保存或工具执行。上下文范围和近期完整对话会在面板底部提示；模型回答仍需核对。手机已做浏览器视口验证，原生键盘和长按仍待真机验证。
