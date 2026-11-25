import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { deepseekImportPlugin } from './server/vitePlugin';

export default defineConfig(({ mode }) => ({
  envDir: mode === 'test' ? false : undefined,
  plugins: [react(), ...(mode === 'test' ? [] : [deepseekImportPlugin()])],
  server: { port: 5173, strictPort: true },
  test: { environment: 'jsdom', env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '', AI_ALLOWED_USER_ID: '' } },
}));
