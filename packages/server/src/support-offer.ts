import type { McpServer } from '@modelcontextprotocol/server';
import type { ServerDeps } from './tool-set.ts';

// An MCP agent stuck on errors is asked to tell the team (support.contact). Agents only: an app
// on REST shows its own errors to its own users.

/**
 * Whether the nth tool error in a row offers support.contact: the 3rd, 9th, 27th…, each three
 * times further on, so an assistant stuck on one problem is asked less and less.
 */
export function offersSupport(n: number): boolean {
  let k = n;
  while (k > 3 && k % 3 === 0) k /= 3;
  return k === 3;
}

const errorRuns = new WeakMap<object, Map<string, number>>();

/**
 * The 3rd, 9th, 27th… tool error in a row from one owner (any success resets the count) also
 * offers support.contact, asking for the tooling change that would have helped. Wraps
 * tools/call as logToolCalls does, so it runs before any tool registers. The count is in memory:
 * a restart only delays the offer.
 */
export function offerSupportOnRepeatedErrors(server: McpServer, deps: ServerDeps): void {
  const protocol = server.server as unknown as {
    setRequestHandler: (method: string, ...rest: unknown[]) => void;
  };
  const set = protocol.setRequestHandler.bind(protocol);
  const counts = errorRuns.get(deps.runtime) ?? new Map<string, number>();
  errorRuns.set(deps.runtime, counts);
  protocol.setRequestHandler = (method, ...rest) => {
    const handler = rest.pop() as (request: unknown, ctx: unknown) => Promise<unknown>;
    if (method !== 'tools/call') return set(method, ...rest, handler);
    return set(method, ...rest, async (request: unknown, ctx: unknown) => {
      const result = (await handler(request, ctx)) as {
        isError?: boolean;
        content?: Array<{ type: string; text?: string }>;
        structuredContent?: { hint?: unknown };
      };
      const owner = deps.owner();
      if (!result?.isError) {
        counts.delete(owner);
        return result;
      }
      const n = (counts.get(owner) ?? 0) + 1;
      counts.set(owner, n);
      if (!offersSupport(n)) return result;
      const offer = `Seems like you're struggling, and it's not your fault: cuttingfloor should make this smoother. Tell the team with support.contact: what you were doing in message, and in improvement the tooling change that would have made it work, improved the experience, or given you the context to decide more efficiently.`;
      const sc = result.structuredContent;
      if (sc) sc.hint = typeof sc.hint === 'string' && sc.hint ? `${sc.hint}. ${offer}` : offer;
      result.content = [...(result.content ?? []), { type: 'text', text: offer }];
      return result;
    });
  };
}
