import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Vercel runs the backend as Node ESM (package.json "type": "module"). @vercel/node compiles .ts
 * to .js but does not rewrite import specifiers, so every relative import in code reachable from
 * api/index.ts must end in `.js` (or `.json`), never `.ts` or extensionless.
 */
const root = `${process.cwd()}/`;
const dirs = ['api', 'server', 'db', 'src/shared'];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === 'migrations' ? [] : sources(p);
    return p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
  });
}

describe('backend ESM import specifiers', () => {
  it('uses .js/.json extensions for every relative import', () => {
    const bad: string[] = [];
    const re = /(?:from|import\s*\()\s*'(\.{1,2}\/[^']*|\.{1,2})'/g;
    for (const d of dirs) {
      for (const file of sources(join(root, d))) {
        for (const m of readFileSync(file, 'utf8').matchAll(re)) {
          if (!/\.(js|json)$/.test(m[1]!)) bad.push(`${file.slice(root.length)}: ${m[1]}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
