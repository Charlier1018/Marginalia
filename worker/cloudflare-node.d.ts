// The deployed runtime provides this adapter; use DOM Request/Response types so
// Workers' global declarations do not conflict with the existing browser app.
declare module 'cloudflare:node' {
  export function httpServerHandler(options: { port: number }): {
    fetch(request: Request): Response | Promise<Response>;
  };
}
