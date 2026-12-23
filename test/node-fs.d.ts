// The project has no @types/node. This is the one Node call the tests use.
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8'): string;
}
