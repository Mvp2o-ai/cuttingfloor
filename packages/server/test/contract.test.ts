import { McpServer } from '@modelcontextprotocol/server';
import { describe, expect, it, vi } from 'vitest';
import * as z from 'zod/v4';
import { requireContract } from '../src/contract.ts';
import { call, connect, connectTo, ok, SEQ_720P25, testRuntime } from './helpers.ts';

// Every tool requires a `contract` argument whose only allowed value is the hash of the tool's
// name and input structure. A host's model copies it from the tool in the list the host cached.
// The key never blocks a call: one whose arguments fit runs, and one that sent an older key (the
// tool's arguments changed since) also gets a warning to refresh. Rewording keeps the key.

/** A server with one tool, `clip.nudge`, taking the given input: a release as a test can make. */
async function nudgeServer(input: z.ZodObject, description = 'Moves a clip.') {
  const server = new McpServer({ name: 'test', version: '0' });
  requireContract(server);
  server.registerTool(
    'clip.nudge',
    { title: 'Nudge', description, inputSchema: input },
    async (args: Record<string, unknown>) => ({
      content: [{ type: 'text' as const, text: JSON.stringify(args) }],
    }),
  );
  return connectTo(server);
}

type Listed = {
  name: string;
  inputSchema: { properties?: Record<string, { const?: string }>; required?: string[] };
};

async function keyOf(client: Awaited<ReturnType<typeof connect>>, name: string): Promise<string> {
  const { tools } = (await client.listTools()) as { tools: Listed[] };
  return tools.find((t) => t.name === name)?.inputSchema.properties?.contract?.const as string;
}

describe('contract key', () => {
  it('is required on every tool, one per tool, the same on every connection', async () => {
    const { runtime } = await testRuntime();
    const { tools } = (await (await connect(runtime)).listTools()) as { tools: Listed[] };
    expect(tools.length).toBeGreaterThan(90);
    const keys = tools.map((t) => t.inputSchema.properties?.contract?.const);
    for (const key of keys) expect(key).toMatch(/^[0-9a-f]{12}$/);
    expect(new Set(keys).size).toBe(tools.length);
    for (const t of tools) expect(t.inputSchema.required).toContain('contract');
    // A server with the same configuration lists the same tools, so the same keys.
    const same = await testRuntime({
      mediaRoots: runtime.config.mediaRoots,
      exportsDir: runtime.config.exportsDir,
    });
    const again = (await (await connect(same.runtime)).listTools()) as { tools: Listed[] };
    expect(again.tools.map((t) => t.inputSchema.properties?.contract?.const)).toEqual(keys);
  });

  it('converts a schema to JSON once per process, however many servers list it', async () => {
    const input = z.object({ clip_id: z.string(), by: z.number() });
    const convert = vi.spyOn(input['~standard'].jsonSchema, 'input');
    const lists = [];
    for (let i = 0; i < 3; i++)
      lists.push(((await (await nudgeServer(input)).listTools()) as { tools: Listed[] }).tools);
    expect(lists[0]?.[0]?.inputSchema.properties).toHaveProperty('by');
    expect(lists[1]).toEqual(lists[0]);
    expect(lists[2]).toEqual(lists[0]);
    // Each conversion the first listing needed (the key's structure, the listed schema); none after.
    const first = convert.mock.calls.length;
    expect(first).toBeGreaterThan(0);
    await (await nudgeServer(input)).listTools();
    expect(convert.mock.calls.length).toBe(first);
    // A different input (another release) is converted for itself.
    const other = z.object({ clip_id: z.string(), by: z.number(), snap: z.boolean() });
    expect(await keyOf(await nudgeServer(other), 'clip.nudge')).not.toBe(
      await keyOf(await nudgeServer(input), 'clip.nudge'),
    );
  });

  it('stays when only the words change, and changes when the input does', async () => {
    // media.import names the media folder: another folder is another description, same key.
    const a = await connect((await testRuntime()).runtime);
    const b = await connect((await testRuntime()).runtime);
    expect(
      (await a.listTools()).tools.find((t) => t.name === 'media.import')?.description,
    ).not.toBe((await b.listTools()).tools.find((t) => t.name === 'media.import')?.description);
    expect(await keyOf(a, 'media.import')).toBe(await keyOf(b, 'media.import'));
    const before = await keyOf(
      await nudgeServer(z.object({ seconds: z.number().describe('How far') })),
      'clip.nudge',
    );
    // Reworded, tool and parameter: the same key.
    const reworded = await keyOf(
      await nudgeServer(
        z.object({ seconds: z.number().describe('How far to move it, in seconds') }),
        'Moves a clip in time.',
      ),
      'clip.nudge',
    );
    expect(reworded).toBe(before);
    // Another type, another bound, another field: another key each.
    for (const input of [
      z.object({ seconds: z.string() }),
      z.object({ seconds: z.number().min(0) }),
      z.object({ seconds: z.number(), track: z.number() }),
      z.object({ seconds: z.number().optional() }),
    ])
      expect(await keyOf(await nudgeServer(input), 'clip.nudge')).not.toBe(before);
  });

  it('runs a call whose arguments fit under an older key, with a warning to refresh', async () => {
    const old = await keyOf(
      await nudgeServer(z.object({ seconds: z.number(), track: z.number().optional() })),
      'clip.nudge',
    );
    const client = await nudgeServer(z.object({ seconds: z.number() }));
    expect(await keyOf(client, 'clip.nudge')).not.toBe(old);
    const res = (await client.callTool({
      name: 'clip.nudge',
      arguments: { seconds: 2, contract: old },
    })) as { isError?: boolean; content: Array<{ text: string }>; _meta?: Record<string, unknown> };
    expect(res.isError).toBeFalsy();
    // The tool ran, with the arguments as sent, the key taken off.
    expect(JSON.parse(res.content[1]?.text ?? '')).toEqual({ seconds: 2 });
    expect(res.content[0]?.text).toMatch(/^clip\.nudge's arguments changed/);
    expect(res.content[0]?.text).toContain(`contract ${old}`);
    expect(res.content[0]?.text).toMatch(/refresh the cuttingfloor connection/);
    expect(JSON.stringify(res)).not.toContain(await keyOf(client, 'clip.nudge'));
    expect(res._meta).toMatchObject({ 'cuttingfloor.ai/outdated': old });
    // An argument the tool no longer takes is refused, as from any caller, saying why.
    const refused = (await client.callTool({
      name: 'clip.nudge',
      arguments: { seconds: 2, track: 1, contract: old },
    })) as { isError?: boolean; structuredContent: Record<string, unknown> };
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({ code: 'bad_request' });
    expect(String(refused.structuredContent.message)).toContain('takes no track');
    expect(String(refused.structuredContent.hint)).toMatch(
      /^Arguments there: seconds\. clip\.nudge.s arguments changed.*refresh the cuttingfloor connection/,
    );
  });

  it('runs a call that carries the tool’s current key', async () => {
    const { runtime } = await testRuntime();
    const client = await connect(runtime);
    const made = await ok(client, 'timeline.create', {
      sequence: SEQ_720P25,
      contract: await keyOf(client, 'timeline.create'),
    });
    expect(made.timeline_id).toMatch(/^tl_/);
  });

  it('runs a call with no key when its arguments fit, and refuses arguments that don’t', async () => {
    const { runtime } = await testRuntime();
    const client = await connect(runtime);
    const made = await ok(client, 'timeline.create', { sequence: SEQ_720P25, contract: undefined });
    expect(made.timeline_id).toMatch(/^tl_/);
    // Arguments from a shape the tool no longer takes are refused, not run on defaults.
    const res = await call(client, 'timeline.create', {
      contract: undefined,
      frames_per_second: 30,
    });
    expect(res.isError).toBe(true);
    expect(res.structured).toMatchObject({ code: 'bad_request' });
    expect(String(res.structured.message)).toContain('takes no frames_per_second');
  });

  it('logs a call that carried an older key, with the key it sent', async () => {
    const { runtime } = await testRuntime();
    const logged: Array<{ tool: string; ok: boolean; outdated?: string }> = [];
    runtime.onToolCall((_owner, entry) => logged.push(entry));
    const client = await connect(runtime);
    const made = await call(client, 'timeline.create', {
      sequence: SEQ_720P25,
      contract: '0123456789ab',
    });
    expect(made.isError).toBe(false);
    expect(made.structured.timeline_id).toMatch(/^tl_/);
    expect(String(made.content[0]?.text)).toMatch(/^timeline\.create's arguments changed/);
    // Never the current key: a model would copy it and send old arguments under it.
    expect(JSON.stringify(made)).not.toContain(await keyOf(client, 'timeline.create'));
    // Where a stale app shows up.
    expect(logged).toContainEqual(
      expect.objectContaining({ tool: 'timeline.create', ok: true, outdated: '0123456789ab' }),
    );
  });

  it('gives each view every tool’s key, so a view calls the tools as the model does', async () => {
    const { runtime } = await testRuntime();
    const client = await connect(runtime);
    const key = await keyOf(client, 'media.get');
    for (const uri of [
      'ui://cuttingfloor/editor',
      'ui://cuttingfloor/player',
      'ui://cuttingfloor/library',
      'ui://cuttingfloor/sounds',
    ]) {
      const view = await client.readResource({ uri });
      const text = (view.contents[0] as { text: string }).text;
      expect(text, uri).not.toContain('__CONTRACTS__');
      expect(text, uri).toContain(`"media.get":"${key}"`);
    }
  });
});
