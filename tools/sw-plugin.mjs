// Vite plugin: after a normal build, write dist/sw.js from tools/sw-template.js with the list of built
// files to cache and a version taken from their contents (so any change makes a new cache).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const VERSION_LINE = "const VERSION = 'dev';";
const PRECACHE_LINE = 'const PRECACHE = [];';

export function renderServiceWorker(template, version, urls) {
  if (!template.includes(VERSION_LINE) || !template.includes(PRECACHE_LINE)) {
    throw new Error('sw-template.js is missing its VERSION or PRECACHE line');
  }
  return template
    .replace(VERSION_LINE, () => `const VERSION = ${JSON.stringify(version)};`)
    .replace(PRECACHE_LINE, () => `const PRECACHE = ${JSON.stringify(urls)};`);
}

function listFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full, base) : [full.slice(base.length + 1).split('\\').join('/')];
  });
}

export function swPlugin() {
  let root = process.cwd();
  let outDir = '';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      const files = listFiles(outDir)
        .filter((file) => file !== 'sw.js' && !file.split('/').some((part) => part.startsWith('.')))
        .sort();
      const hash = createHash('sha256');
      for (const file of files) hash.update(file).update(readFileSync(join(outDir, file)));
      const template = readFileSync(join(root, 'tools/sw-template.js'), 'utf8');
      const urls = ['/', ...files.map((file) => `/${file}`)];
      writeFileSync(join(outDir, 'sw.js'), renderServiceWorker(template, hash.digest('hex').slice(0, 12), urls));
    },
  };
}
