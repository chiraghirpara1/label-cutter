import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const page = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));

export default defineConfig({
  base: './',
  build: {
    target: 'esnext',
    rollupOptions: { input: { main: page('index.html'), accounts: page('accounts.html'), scan: page('scan.html'), login: page('login.html') } }
  },
  optimizeDeps: { esbuildOptions: { target: 'esnext' } },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
});