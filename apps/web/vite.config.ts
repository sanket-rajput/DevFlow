import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-astryx-theme': ['@astryxdesign/theme-neutral'],
          'vendor-astryx-code': ['@astryxdesign/core/CodeBlock'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api/worker': {
        target: 'http://localhost:3002',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/worker/, ''),
      },
      '/api/mcp': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/mcp/, ''),
      },
    },
  },
});
