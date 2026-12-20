import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { buildCsp } from './csp.js';

export default defineConfig(function config({ mode }) {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.API_PROXY_TARGET || 'http://localhost:4000';
  // Same-origin /api in development, exactly like the Render rewrite to EC2
  // in production: the refresh cookie is first-party in both.
  const proxy = {
    '/api': { target: apiTarget, changeOrigin: false },
    '/socket.io': { target: apiTarget, ws: true }
  };
  return {
    plugins: [react()],
    server: { port: 5173, strictPort: true, proxy },
    preview: {
      port: 4173,
      strictPort: true,
      proxy,
      // Lets every page be checked under the production policy before deploying.
      headers: {
        'Content-Security-Policy': buildCsp(env.VITE_SOCKET_URL || ''),
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      }
    },
    // Source maps make errors on the live site readable. The code is public
    // on GitHub anyway, so they reveal nothing new (Lighthouse asks for them).
    build: { sourcemap: true }
  };
});
