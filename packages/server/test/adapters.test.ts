import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// MCP (for agents) and REST (for apps and other infrastructure) are two adapters side by side over
// the same core tools (tool-set.ts). Neither goes through the other, and the core knows neither:
// nothing the core reaches imports the MCP SDK, and the REST adapter imports no MCP at all.

const here = dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = resolve(here, '../src');
const REST = resolve(here, '../../../apps/hosted/src/rest.ts');

/** Every module a file reaches by relative imports, itself included. */
function reached(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const m of readFileSync(file, 'utf8').matchAll(/from '(\.{1,2}\/[^']+\.ts)'/g))
      visit(resolve(dirname(file), m[1] as string));
  };
  visit(entry);
  return [...seen];
}

const importsMcp = (file: string) =>
  /from '@modelcontextprotocol\//.test(readFileSync(file, 'utf8'));

describe('MCP and REST stand side by side', () => {
  it('the core tools reach no MCP code', () => {
    const core = reached(resolve(SERVER_SRC, 'tool-set.ts'));
    expect(core.length).toBeGreaterThan(20);
    expect(core.filter(importsMcp).map((f) => f.slice(SERVER_SRC.length + 1))).toEqual([]);
  });

  it('the REST adapter imports no MCP, and builds no MCP server', () => {
    const rest = reached(REST);
    expect(rest.filter(importsMcp)).toEqual([]);
    const text = readFileSync(REST, 'utf8');
    expect(text).not.toMatch(/\bcreateServer\b|\bMcpServer\b|\bCONTRACT_ARG\b/);
  });
});
