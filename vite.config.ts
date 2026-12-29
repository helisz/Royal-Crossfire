import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Production builds carry the exact checked-out commit. The hash distinguishes
// multiple commits within the same minute; the date is shown in UTC+8.
export function formatBuildVersion(seconds: string, hash: string): string {
  if (!/^\d+$/.test(seconds) || !/^[0-9a-f]+$/.test(hash)) return 'development';
  const date = new Date(Number(seconds) * 1000 + 8 * 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return 'development';
  const stamp = date.toISOString().replace(/[-:]/g, '');
  return `${stamp.slice(0, 4)}.${stamp.slice(4, 6)}.${stamp.slice(6, 8)}.${stamp.slice(9, 13)}-${hash}`;
}
function buildVersion(): string {
  try {
    const [seconds, hash] = execFileSync('git', ['log', '-1', '--format=%ct %h'], { encoding: 'utf8' }).trim().split(/\s+/);
    return formatBuildVersion(seconds, hash);
  } catch {
    return 'development';
  }
}

export default defineConfig({
  define: { __BUILD_VERSION__: JSON.stringify(buildVersion()) },
  // Relative base keeps the static build portable: GitHub Pages subpath, local preview, or any host.
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    // three.js + React are intentionally shipped as one self-contained game floor.
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        muzzleFlashPreview: resolve(__dirname, 'muzzle-flash-preview.html'),
        throwablesPreview: resolve(__dirname, 'throwables-preview.html'),
      },
    },
  },
});
