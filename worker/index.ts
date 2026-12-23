import { createServer } from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import importArticle from '../api/import-article';
import translateArticle from '../api/translate-article';
import translateSelection from '../api/translate-selection';
import assistantChat from '../api/assistant-chat';
import productEvents from '../api/product-events';
import feedback from '../api/feedback';

const routes = {
  '/api/import-article': importArticle,
  '/api/translate-article': translateArticle,
  '/api/translate-selection': translateSelection,
  '/api/assistant-chat': assistantChat,
  '/api/product-events': productEvents,
  '/api/feedback': feedback,
};

const server = createServer((req, res) => {
  const path = req.url?.split('?')[0] || '';
  const handler = routes[path as keyof typeof routes];
  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: '接口不存在。' }));
    return;
  }
  void handler(req, res).catch(() => {
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) { res.end(JSON.stringify({ error: '服务暂时不可用，请稍后重试。' }) + '\n'); return; }
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: '服务暂时不可用，请稍后重试。' }));
  });
});

server.listen(8080);
export default httpServerHandler({ port: 8080 });
