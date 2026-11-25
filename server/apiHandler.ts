import type { IncomingMessage, ServerResponse } from 'node:http';

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>;

export function apiHandler(middleware: Middleware) {
  return (req: IncomingMessage, res: ServerResponse) => middleware(req, res, () => {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: '接口不存在。' }));
  });
}
