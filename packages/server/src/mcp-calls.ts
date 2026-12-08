import type { McpServer } from '@modelcontextprotocol/server';
import { type CallEntry, callOutcome } from './calls.ts';

// The MCP adapter's side of the call log: every tools/call, including the ones the SDK refuses
// before a tool runs. REST logs its own calls (apps/hosted/src/rest.ts).

const MESSAGE_CHARS = 500;

/**
 * Logs every tools/call this server answers, including the ones the SDK refuses before a tool
 * runs (arguments that fail the schema, an unknown tool). Wraps the request handler the SDK sets
 * when the first tool registers, so it must run before any tool is registered.
 */
export function logToolCalls(server: McpServer, record: (entry: CallEntry) => void): void {
  const protocol = server.server as unknown as {
    setRequestHandler: (method: string, ...rest: unknown[]) => void;
  };
  const set = protocol.setRequestHandler.bind(protocol);
  protocol.setRequestHandler = (method, ...rest) => {
    const handler = rest.pop() as (request: unknown, ctx: unknown) => Promise<unknown>;
    if (method !== 'tools/call') return set(method, ...rest, handler);
    return set(method, ...rest, async (request: unknown, ctx: unknown) => {
      const tool = String((request as { params?: { name?: unknown } }).params?.name ?? '');
      const started = Date.now();
      const at = new Date(started).toISOString();
      try {
        const result = await handler(request, ctx);
        record({ at, tool, ms: Date.now() - started, ...callOutcome(result) });
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        record({
          at,
          tool,
          ms: Date.now() - started,
          ok: false,
          error: { code: 'protocol_error', message: message.slice(0, MESSAGE_CHARS) },
        });
        throw error;
      }
    });
  };
}
