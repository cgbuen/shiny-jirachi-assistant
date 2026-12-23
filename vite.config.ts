import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { swPlugin } from './tools/sw-plugin.mjs';

// Default build (`npm run build`, what gets deployed): a normal multi-file site in
// dist/, with the icons in public/ copied alongside and a sw.js (tools/sw-plugin.mjs) so the
// site opens offline after a first visit.
//
// Offline build (`npm run build:offline`, for people who clone the repo): one
// self-contained dist-offline/index.html with no external files, so it opens from
// file:// with no network access. Public icons are skipped to keep it one file.
export default defineConfig(({ mode }) => {
  const offline = mode === 'offline';
  return {
    base: offline ? './' : '/',
    publicDir: offline ? false : 'public',
    plugins: [
      preact(),
      ...(offline
        ? [
            viteSingleFile(),
            {
              // No public/ in this build, so drop the icon links instead of leaving dead ones. The Adobe
              // Fonts stylesheet goes too: this build makes no network requests, so it uses the system fonts.
              name: 'strip-icon-links',
              transformIndexHtml: (html: string) =>
                html.replace(/^\s*<link rel="(?:icon|apple-touch-icon)"[^>]*>\n/gm, '').replace(/^\s*<link rel="stylesheet" href="https:\/\/use\.typekit\.net\/[^"]*"[^>]*>\n/gm, ''),
            },
          ]
        : [swPlugin()]),
    ],
    build: {
      target: 'es2022',
      ...(offline && {
        outDir: 'dist-offline',
        assetsInlineLimit: Number.MAX_SAFE_INTEGER,
        cssCodeSplit: false,
      }),
    },
    test: {
      include: ['test/**/*.test.{ts,tsx}'],
      setupFiles: ['test/setup.ts'],
    },
  };
});
