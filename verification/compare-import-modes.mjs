import fs from 'node:fs/promises';
import { loadEnv } from 'vite';
import { articleImportPrompt } from '../server/articleImportPrompt.ts';

const dir = 'verification/import-mode-comparison';
await fs.mkdir(dir, { recursive: true });
const worlds = JSON.parse(await fs.readFile('verification/worlds-article-result.json', 'utf8'));
const outage = JSON.parse(await fs.readFile('verification/outage-live-result.json', 'utf8'));
const china = await fs.readFile('verification/link-import-probe/china-daily-extracted.txt', 'utf8');
const appendix = `

本次整理的执行顺序：
一、先通读全部材料，在内部判断全文结构：识别文章讨论的事件/论点、正文的开始和结束，以及段落之间的关系。不要边看到英文就边输出正文。
二、先明确正文边界。新闻叙述、论证和文章结论属于正文；作者简介、作者身份介绍、免责声明、观点归属声明、联系方式、投稿邀请、版权、导航与广告属于文章附加信息，不放进 english。附加信息必须保留在 unmatched，reason 写明“文章附加信息”或具体类型。不要因为附加信息紧接文章结尾，就把它算作正文。
三、结构确定后，再按语义对应已有译文，提取完整词汇讲解。教学例句、词典英文定义、影视台词属于讲解而非文章正文；已有词条的所有义项和补充都要保留。没有讲解的纯英文文章不要生成讲解。
四、最后生成既定的 version=3 JSON。保持所有引用内容来自原文，不能用你的文章理解改写英文或补充事实。
五、提交前检查正文是否混入作者简介/声明、是否遗漏真正的结尾、译文是否错位、讲解与实际表达是否匹配，以及 JSON 引号和字段是否完整。
这些步骤在内部完成，不输出思考过程；只返回既定格式的最终JSON。`;
const modes = [
  { name: 'A-current', prompt: articleImportPrompt, thinking: 'disabled' },
  { name: 'B-structure-first', prompt: articleImportPrompt + appendix, thinking: 'disabled' },
  { name: 'C-structure-thinking', prompt: articleImportPrompt + appendix, thinking: 'enabled' },
];
await fs.writeFile(`${dir}/prompts.json`, JSON.stringify(modes, null, 2));
const key = loadEnv('development', process.cwd(), 'DEEPSEEK_').DEEPSEEK_API_KEY;
if (!key) throw new Error('Missing local DeepSeek configuration');
for (const sample of [{ name: 'china-daily', text: china }, { name: 'worlds', text: worlds.text }, { name: 'outage', text: outage.text }]) {
  await Promise.all(modes.map(async mode => {
    const started = Date.now();
    const record = { sample: sample.name, mode: mode.name, thinking: mode.thinking, model: 'deepseek-flash', timeoutSeconds: 90, maxTokens: 32768 };
    try {
      const response = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: record.model, messages: [{ role: 'system', content: mode.prompt }, { role: 'user', content: JSON.stringify(sample.text.split(/\r\n?|\n/).map((text, line) => ({ line, text }))) }], response_format: { type: 'json_object' }, thinking: { type: mode.thinking }, ...(mode.thinking === 'enabled' ? { reasoning_effort: 'high' } : {}), max_tokens: 32768, stream: false }),
        signal: AbortSignal.timeout(90000),
      });
      record.status = response.status;
      const data = await response.json();
      record.finishReason = data.choices?.[0]?.finish_reason;
      record.content = data.choices?.[0]?.message?.content;
      record.usage = data.usage;
      record.reasoningReturned = Boolean(data.choices?.[0]?.message?.reasoning_content);
      if (!response.ok) record.error = `HTTP ${response.status}`;
    } catch (error) { record.error = error.name === 'TimeoutError' ? 'timeout' : error.message; }
    record.seconds = (Date.now() - started) / 1000;
    await fs.writeFile(`${dir}/${sample.name}-${mode.name}.json`, JSON.stringify(record, null, 2));
    console.log(JSON.stringify({ ...record, content: undefined }));
  }));
}
