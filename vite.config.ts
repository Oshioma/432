import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Offline support, made at build time:
 *  - sw.js: the service worker (src/sw/sw.template.js) with this build's list of app files to keep on the device;
 *  - sound-sizes.json: the size of every built-in recording, so “Download sounds for offline” can say how much
 *    it will fetch before it starts.
 */
function offline(): Plugin {
  const PUBLIC = ['/', '/index.html', '/favicon.svg', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest', '/recorder-worklet.js', '/padfx-worklet.js', '/sound-sizes.json'];
  return {
    name: '432-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html').map((f) => `/${f}`);
      const precache = [...PUBLIC, ...files];
      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12);
      const sw = readFileSync('src/sw/sw.template.js', 'utf8').replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(precache));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
      const sizes: Record<string, number> = {};
      const walk = (dir: string) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f), st = statSync(p);
          if (st.isDirectory()) walk(p); else sizes[`/${relative('public', p).split('\\').join('/')}`] = st.size;
        }
      };
      walk('public/samples');
      this.emitFile({ type: 'asset', fileName: 'sound-sizes.json', source: JSON.stringify(sizes) });
    },
  };
}

export default defineConfig({
  plugins: [react(), offline()],
  worker: { format: 'es' },
  // Vercel sets VERCEL_ENV=production|preview|development at build time; previews never touch production data
  define: { 'import.meta.env.VITE_DEPLOY_ENV': JSON.stringify(process.env.VERCEL_ENV ?? 'local') },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any);
