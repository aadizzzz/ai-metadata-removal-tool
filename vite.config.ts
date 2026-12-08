import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const observabilityConfig = process.env.VERCEL_OBSERVABILITY_CLIENT_CONFIG ?? '';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __VERCEL_DEPLOYMENT__: JSON.stringify(process.env.VERCEL === '1' || !!observabilityConfig),
    __VERCEL_OBSERVABILITY_CONFIG__: JSON.stringify(observabilityConfig),
  },
  build: {
    rollupOptions: {
      input: {
        app: path.resolve(projectRoot, 'index.html'),
        guide: path.resolve(projectRoot, 'guide.html'),
      },
    },
  },
  resolve: {
    alias: { '@': path.resolve(projectRoot, 'src') },
  },
});
