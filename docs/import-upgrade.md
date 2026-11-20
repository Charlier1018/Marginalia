# 整篇粘贴导入：第一、二步

本文保留初期导入阶段的设计。当前 AI 语义导入能力与数据结构详见 [v3 迭代记录](iterations/2026-11-17-semantic-import/record.md)。

当前版本支持 DeepSeek 辅助归段，也保留本地基础规则。不会生成翻译或讲解，也不读取文章链接。

## 统一结果

沿用 Article：title、source、url、paragraphs（html、translation、notes）、unmatchedReference。
referenceText 保留完整原始材料；可选 importData 记录 method=paste-rules 或 deepseek、rawText 和 contentOrigin=provided，兼容原有文章和备份。AI 只引用原始行号，文章文字由程序从原始材料取回，不使用模型生成的替代文本。contentOrigin 表示文字来源，不代表分类一定准确。

## 规则与边界

- 默认整篇粘贴，可切换到原有手动导入；两种输入分别保留。
- 标题、来源支持明确标签，标题也支持 Markdown 一级标题。缺少标题时使用可编辑的“未命名文章”，来源留空。
- 英文按换行分段。译文和讲解使用明确标签，连续内容归到上一英文段落，空行结束该类内容；新标签切换类别。
- 未标注中文、孤立链接和无法归段的内容进入待确认区。基础规则无法可靠识别无标签的混排文章、复杂版式或无空行的英文例句，不宣称智能识别。
- 预览允许修改标题、来源、译文、讲解和待确认内容。返回后输入未变化时保留预览修改；修改输入后重新整理。
- 原始材料完整保存，并可随文章备份恢复。关闭导入窗口不保存草稿。

## 验收材料

src/pasteSamples.ts 中提供纯英文、中英对照、附带词汇讲解三类自编样例。它们是功能测试材料，不代表真实文章的识别准确率；接入 AI 时另用用户真实文章验收。

检查：英文不改写、明确译文与讲解归段正确、英文例句不混入正文、不确定内容不丢失、原始输入可完整还原。手动导入保持原有行为。

## DeepSeek 本地配置

1. 在实际运行目录 `C:\Users\任齐翔\Desktop\ENGlearningWeb` 的 `.env.local` 中填写 `DEEPSEEK_API_KEY=你的密钥`（不要加 VITE_ 前缀）。文件已被 Git 忽略；不把密钥贴进聊天或前端。
2. 重启 `Start-Marginalia.cmd` 对应的 Vite 服务，然后打开 `http://127.0.0.1:5173/`。
3. 导入文章 → 整篇粘贴 → AI 整理并预览 → 检查所有段落和待确认内容 → 保存。

服务端固定调用 DeepSeek 官方 `https://api.deepseek.com/chat/completions`，模型 `deepseek-flash`，关闭思考、开启 JSON 输出。单次最多 60,000 个字符，90 秒超时；不自动重试，避免重复计费。点击 AI 整理会将材料发送给 DeepSeek。取消会中断本地请求并尝试中断上游请求，已经处理的用量仍可能计费。

模型按行分类，不能拆开同一行中混排的多个类别；这些内容应留在待确认区。未引用的行自动保留；引用越界、重复、正文顺序错误等结果会被拒绝。模型可能分类错误，程序不能自动证明正文识别完整，用户必须检查待确认内容。

本地 API 由 Vite 的 Node 进程提供，在 dev 和 preview 模式可用。`dist` 是静态资源，不包含可独立部署的后端；将来上线需另外部署 API 并配置服务端密钥。

官方文档：https://api-docs.deepseek.com/ 、https://api-docs.deepseek.com/guides/json_mode/
