import type { IncomingMessage } from 'node:http';

// Vercel supplies parsed JSON; Vite supplies the original request stream.
export async function readJsonBody(req: IncomingMessage & { body?: unknown }, maxLength: number): Promise<any> {
  const parsed = req.body;
  if (parsed !== undefined) {
    if (JSON.stringify(parsed).length > maxLength) throw new RangeError('Request body too large');
    return parsed;
  }
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > maxLength) throw new RangeError('Request body too large');
  }
  return JSON.parse(body);
}
