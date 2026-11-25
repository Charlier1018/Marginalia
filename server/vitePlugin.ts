import { apiHandler } from './apiHandler';
import { protectAI } from './auth';
import { loadEnv, type Plugin } from 'vite';
import { importMiddleware } from './deepseek';
import { assistantChatMiddleware } from './assistantChat';

export function deepseekImportPlugin(): Plugin {
  let key = '';
  let origins = '';
  return {
    name: 'deepseek-article-import',
    configResolved(config) {
      key = process.env.DEEPSEEK_API_KEY || loadEnv(config.mode, config.envDir, 'DEEPSEEK_').DEEPSEEK_API_KEY || '';
      const authEnv = loadEnv(config.mode, config.envDir, ['VITE_SUPABASE_', 'AI_']);
      for (const name of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'AI_ALLOWED_USER_ID']) {
        if (process.env[name] === undefined && authEnv[name]) process.env[name] = authEnv[name];
      }
      origins = process.env.APP_ALLOWED_ORIGINS || loadEnv(config.mode, config.envDir, 'APP_').APP_ALLOWED_ORIGINS || '';
    },
    configureServer(server) { server.middlewares.use((req, res, next) => {
      if (!['/api/import-article', '/api/translate-article', '/api/translate-selection', '/api/assistant-chat'].includes(req.url?.split('?')[0] || '')) { next(); return; }
      const handler = apiHandler(req.url?.split('?')[0] === '/api/assistant-chat' ? assistantChatMiddleware(() => key, () => origins) : importMiddleware(() => key, () => origins));
      void protectAI(handler, () => origins)(req, res);
    }); },
    configurePreviewServer(server) { server.middlewares.use((req, res, next) => {
      if (!['/api/import-article', '/api/translate-article', '/api/translate-selection', '/api/assistant-chat'].includes(req.url?.split('?')[0] || '')) { next(); return; }
      const handler = apiHandler(req.url?.split('?')[0] === '/api/assistant-chat' ? assistantChatMiddleware(() => key, () => origins) : importMiddleware(() => key, () => origins));
      void protectAI(handler, () => origins)(req, res);
    }); },
  };
}

