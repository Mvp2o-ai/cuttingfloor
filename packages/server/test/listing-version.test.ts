import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { createServer, SERVER_VERSION, type ServerDeps } from '@cuttingfloor/server';
import { McpServer } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';
import { recordListing } from '../src/server.ts';
import { connectTo, testRuntime } from './helpers.ts';

// serverInfo.version carries a digest of what the caller is listed, so a host that keeps a tool
// list across connections can key it on the version: it changes when the list does, even in a
// release that isn't versioned, and callers listed differently get different versions.

async function listed(deps: ServerDeps) {
  const client = await connectTo(createServer(deps));
  return {
    version: client.getServerVersion()?.version ?? '',
    text: JSON.stringify({ tools: (await client.listTools()).tools, i: client.getInstructions() }),
  };
}

describe('serverInfo.version', () => {
  it('is the release with a digest of the list, the same for callers listed the same', async () => {
    const { runtime } = await testRuntime({ mode: 'hosted' });
    const base = { runtime, credentials: new LocalCredentialStore({}, false) };
    const anon = await listed({ ...base, owner: () => 'anonymous' });
    const user = await listed({ ...base, owner: () => 'user_a', access: async () => {} });
    const kazi = await listed({
      ...base,
      owner: () => 'user_a',
      payer: 'kazi',
      kazi: { left: 3, charged: 0 },
    });
    const kazi2 = await listed({
      ...base,
      owner: () => 'user_b',
      payer: 'kazi',
      kazi: { left: 900, charged: 0 },
    });
    expect(anon.version).toMatch(
      new RegExp(`^${SERVER_VERSION.replaceAll('.', '\\.')}\\+[0-9a-f]{12}$`),
    );
    // The same list, the same version; whoever the caller is.
    expect(user.text).toBe(anon.text);
    expect(user.version).toBe(anon.version);
    expect(kazi2.text).toBe(kazi.text);
    expect(kazi2.version).toBe(kazi.version);
    // Kazi's people are listed differently (credits), so their version differs.
    expect(kazi.text).not.toBe(anon.text);
    expect(kazi.version).not.toBe(anon.version);
    // Other instructions (a local server), another version.
    const local = await testRuntime();
    const own = await listed({ ...base, runtime: local.runtime, owner: () => 'local' });
    expect(own.version).not.toBe(anon.version);
  });

  it("changes when a tool's words or schema change, and only then", () => {
    const digest = (description: string, input: z.ZodObject, instructions = 'Edit video.') => {
      const server = new McpServer({ name: 't', version: '0' });
      const listing = recordListing(server, instructions);
      server.registerTool('clip.nudge', { description, inputSchema: input }, async () => ({
        content: [],
      }));
      return listing();
    };
    const input = z.object({ clip_id: z.string() });
    const first = digest('Moves a clip.', input);
    expect(digest('Moves a clip.', z.object({ clip_id: z.string() }))).toBe(first);
    expect(digest('Moves a clip later.', input)).not.toBe(first);
    expect(digest('Moves a clip.', z.object({ clip_id: z.string(), by: z.number() }))).not.toBe(
      first,
    );
    expect(digest('Moves a clip.', input, 'Edit video and sound.')).not.toBe(first);
  });
});
