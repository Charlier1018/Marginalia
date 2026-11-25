// Explicit manual smoke check: this script makes two paid calls via the local server.
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const base = { title: 'Teaching sample', paragraphs: [{ number: 1, text: 'They swept T1 in the semifinals to reach the grand finals.' }], quote: 'swept T1', question: '用一两句话解释这里 swept 的意思，并注明依据的段落。', history: [] };
  async function ask(payload) {
    const started = Date.now();
    const response = await fetch('http://127.0.0.1:5173/api/assistant-chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(100000) });
    if (!response.ok) throw new Error(`Local API ${response.status}: ${await response.text()}`);
    const lines = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
    const answer = lines.filter(e => e.delta).map(e => e.delta).join('');
    if (!lines.some(e => e.done) || lines.some(e => e.error) || !answer.trim()) throw new Error('Incomplete smoke result');
    return { answer, deltaEvents: lines.filter(e => e.delta).length, seconds: (Date.now() - started) / 1000 };
  }
  const first = await ask(base);
  const second = await ask({ ...base, question: '接着刚才的解释，说一个英文近义表达即可。', history: [{ question: base.question, quote: base.quote, answer: first.answer }] });
  const result = { source: 'Two real DeepSeek requests through local API; self-authored sample.', first, second };
  fs.writeFileSync(path.join(__dirname, 'assistant-chat-live.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
})().catch(e => { console.error(e.message); process.exitCode = 1; });
