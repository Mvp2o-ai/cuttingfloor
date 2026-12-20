import { readFileSync } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/server';
import { MCP_APP_MIME, viewUi } from './player.ts';
import type { ServerDeps } from './tool-set.ts';
import { PROGRESS_STALE_MINUTES } from './tools/progress.ts';
import { SERVER_VERSION } from './version.ts';

/**
 * The meter an MCP Apps host shows with progress.start results: it follows the meter's feed, so
 * each progress.set moves it, and asks to sit beside the conversation (fullscreen, which hosts
 * show as a side panel) while it runs. At 100, or with no update for a while, it asks to go back
 * inline, leaving the place for whatever view comes next. progress.set has no view, so one meter
 * follows a whole build.
 */
export const PROGRESS_URI = 'ui://cuttingfloor/progress';

/** `_meta` for a tool whose results the meter shows. */
export const PROGRESS_TOOL_META = { ui: { resourceUri: PROGRESS_URI } };

const DISPLAY = {
  availableDisplayModes: ['inline', 'fullscreen'],
  preferredDisplayMode: 'fullscreen',
};

export function registerProgressView(server: McpServer, deps: ServerDeps): void {
  const origin = new URL(deps.runtime.config.publicUrl).origin;
  // The page reads the meter's feed from this server and nothing else.
  const ui = { csp: { connectDomains: [origin] }, prefersBorder: false };
  server.registerResource(
    'progress',
    PROGRESS_URI,
    {
      title: 'Progress',
      description:
        'A meter the agent moves while it builds something, for progress.start (MCP Apps view).',
      mimeType: MCP_APP_MIME,
      _meta: { ui },
    },
    async (uri, ctx) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: MCP_APP_MIME,
          text: PROGRESS_HTML,
          _meta: { ui: { ...viewUi(server, ctx, ui, origin), ...DISPLAY }, 'openai/ui': DISPLAY },
        },
      ],
    }),
  );
}

const PROGRESS_HTML = readFileSync(new URL('./progress.html', import.meta.url), 'utf8')
  .replace('__VERSION__', SERVER_VERSION)
  .replace('__STALE_MS__', String(PROGRESS_STALE_MINUTES * 60_000));
