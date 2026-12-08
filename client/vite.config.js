import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Same toolchain as Saarthi. In production Express serves client/dist; in dev Vite proxies /api.
export default defineConfig({
  plugins: [react()],
  server: { port: 3000, proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: true } } },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'chart-vendor': ['chart.js', 'react-chartjs-2'],
        },
      },
    },
  },
});
