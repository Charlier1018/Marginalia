# AI 导入提示词

当前提示词位于 `server/articleImportPrompt.ts`，输出为 v3 语义结构。

## 任务与结果

将用户提供的自由格式材料整理为英文自然段、已有译文、结构化词汇及补充说明。输入行号只帮助理解顺序，允许从同一行分别提取正文、译文与讲解片段，也允许将文末讲解关联到前面的正文。

- 顶层字段：`version: 3`、`title`、`source`、`url`、`paragraphs`、`unmatched`。
- 段落字段：`english`、`translation`、`notes`、`vocabulary`。
- 词条字段：`term`、`expressionInText`、`explanation`。实际表达必须出现在对应正文中，词典原形可以与正文词形不同。
- 未定位材料保留原文及待确认原因，不因无法分类而丢弃。

提示词要求只引用已有材料，不生成翻译、释义、例句或来源。缺失译文由独立翻译功能补充，不属于整理任务。

## 校验与使用

程序校验输出结构、正文顺序、原文对应与表达锚点；失败向用户说明原因，不自动重试。结构通过仍不代表内容分类正确，保存前需人工核对预览。

模型输出先构建预览，只有用户确认保存后才写入本地文章数据库。阅读端根据结构化词条定位讲解；原始材料和未定位内容仍保留。

实现见 `src/semanticImport.ts`、`src/semanticArticle.ts`、`src/aiImporter.ts`。历史样例、对照与验证边界见[语义导入迭代记录](iterations/2026-11-17-semantic-import/record.md)，历史单篇样例结果不能作为当前整体准确率。
