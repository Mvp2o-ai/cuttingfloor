import { describe, expect, it } from 'vitest';
import { call, connect, ok, SEQ_720P25, testRuntime } from './helpers.ts';

// Every tool requires a `contract` argument whose only allowed value is the hash of that tool. A
// host's model copies it from the tool in the list the host cached, so a call to a tool that has
// changed since (another key) is refused with a refresh, before its arguments are read. Tools
// that didn't change keep their keys, and a call with no key runs if its arguments fit.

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

  it('changes only for the tool whose text changed', async () => {
    // media.import names the media folder: another folder is another description, so another
    // key for media.import alone.
    const a = await connect((await testRuntime()).runtime);
    const b = await connect((await testRuntime()).runtime);
    expect(await keyOf(a, 'media.import')).not.toBe(await keyOf(b, 'media.import'));
    expect(await keyOf(a, 'timeline.create')).toBe(await keyOf(b, 'timeline.create'));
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

  it('refuses a call that carries an older key, naming the tool and only the key it sent', async () => {
    const { runtime } = await testRuntime();
    const logged: Array<{ tool: string; error?: { code: string } }> = [];
    runtime.onToolCall((_owner, entry) => logged.push(entry));
    const client = await connect(runtime);
    const res = await call(client, 'timeline.create', {
      sequence: SEQ_720P25,
      contract: '0123456789ab',
    });
    expect(res.isError).toBe(true);
    expect(res.structured).toMatchObject({
      code: 'tools_outdated',
      detail: { sent: '0123456789ab' },
    });
    // Never the current key: a model would copy it and send old arguments under it.
    expect(JSON.stringify(res.structured)).not.toContain(await keyOf(client, 'timeline.create'));
    expect(String(res.structured.message)).toMatch(/^timeline\.create changed/);
    expect(String(res.structured.message)).toContain('Nothing ran');
    expect(String(res.structured.hint)).toMatch(/refresh the cuttingfloor connection/);
    // Another tool's key is not this tool's.
    const crossed = await call(client, 'timeline.create', {
      sequence: SEQ_720P25,
      contract: await keyOf(client, 'job.list'),
    });
    expect(crossed.structured).toMatchObject({ code: 'tools_outdated' });
    // The refusal is in the call log, where a stale app shows up.
    expect(logged).toContainEqual(
      expect.objectContaining({
        tool: 'timeline.create',
        error: expect.objectContaining({ code: 'tools_outdated' }),
      }),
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
