import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Throwaway build for the Task 1 spike only. Output: dist-spike/index.html (single file).
export default defineConfig({
  root: 'spike',
  plugins: [viteSingleFile()],
  build: { outDir: '../dist-spike', emptyOutDir: true, target: 'es2022' },
});
