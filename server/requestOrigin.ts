const localOrigins = ['http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:4173', 'http://127.0.0.1:8787', 'http://localhost:8787'];

export function isAllowedOrigin(origin: string | undefined, configured = process.env.APP_ALLOWED_ORIGINS || ''): boolean {
  if (!origin) return false;
  if (localOrigins.includes(origin)) return true;
  return configured.split(',').some(value => {
    try {
      const url = new URL(value.trim());
      return url.protocol === 'https:' && !url.hostname.includes('*') && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash && url.origin === origin;
    } catch { return false; }
  });
}
