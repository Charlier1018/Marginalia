import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { deepseekImportPlugin } from './server/deepseek';

export default defineConfig({
  plugins: [react(), deepseekImportPlugin()],
  server: { port: 5173, strictPort: true },
  test: { environment: 'jsdom' },
});
