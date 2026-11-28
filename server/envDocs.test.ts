import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const SKIP = new Set(['node_modules', 'dist', '.data']);
// Provided by the platform/bundler, not configured by operators.
const BUILTIN = new Set(['PROD', 'DEV', 'MODE', 'SSR', 'BASE_URL']);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

function referencedVars(): Set<string> {
  const found = new Set<string>();
  const re = /\benv\.([A-Z][A-Z0-9_]+)|\benv\[['"]([A-Z][A-Z0-9_]+)['"]\]|\bset\(((?:['"][A-Z][A-Z0-9_]+['"],?\s*)+)\)/g;
  for (const d of ['api', 'server', 'db', 'scripts', 'src']) {
    for (const f of walk(join(root, d))) {
      for (const m of readFileSync(f, 'utf8').matchAll(re)) {
        if (m[3]) for (const v of m[3].matchAll(/[A-Z][A-Z0-9_]+/g)) found.add(v[0]);
        else found.add((m[1] ?? m[2]) as string);
      }
    }
  }
  for (const b of BUILTIN) found.delete(b);
  return found;
}

describe('.env.example documents every referenced environment variable', () => {
  const documented = readFileSync(join(root, '.env.example'), 'utf8');
  it('finds a sensible set of variables in code', () => {
    const vars = referencedVars();
    expect(vars.has('DATABASE_URL')).toBe(true);
    expect(vars.has('LLM_API_KEY')).toBe(true);
  });
  it('lists each variable as a KEY= line in the root .env.example', () => {
    const missing = [...referencedVars()].filter((v) => !new RegExp(`^${v}=`, 'm').test(documented));
    expect(missing).toEqual([]);
  });
  it('records an honesty status for the optional provider variables', () => {
    expect(documented).toMatch(/Local demo mode/i);
    expect(documented).toMatch(/awaiting configuration/i);
    expect(documented).toMatch(/accounts and cloud sync unavailable/i);
  });
});
