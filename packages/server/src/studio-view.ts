import { readFileSync } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/server';
import { contractOf } from './contract.ts';
import { MCP_APP_MIME, mediaOrigins, viewUi } from './player.ts';
import type { Runtime } from './runtime.ts';
import type { ServerDeps } from './tool-set.ts';
import { SERVER_VERSION } from './version.ts';

/**
 * The live player an MCP Apps host shows with score.play results: it plays the score in a loop
 * through the live engine (an AudioWorklet loaded from this server) and follows the result's feed,
 * so each edit is heard as it lands. Its faders are score.set_part calls. It asks to sit beside the
 * conversation (fullscreen, which hosts show as a side panel) and keeps playing when the host
 * moves it. The same page is behind the result's page_url.
 */
export const STUDIO_URI = 'ui://cuttingfloor/studio';

/** `_meta` for a tool whose results the studio shows. */
export const STUDIO_TOOL_META = { ui: { resourceUri: STUDIO_URI } };

const DISPLAY = {
  availableDisplayModes: ['inline', 'fullscreen'],
  preferredDisplayMode: 'fullscreen',
};

export function registerStudioView(server: McpServer, deps: ServerDeps): void {
  const origin = new URL(deps.runtime.config.publicUrl).origin;
  const from = mediaOrigins(deps.runtime);
  const ui = { csp: { resourceDomains: from, connectDomains: from }, prefersBorder: false };
  server.registerResource(
    'studio',
    STUDIO_URI,
    {
      title: 'Live player',
      description:
        'Plays a score live in a loop and follows its edits, for score.play (MCP Apps view).',
      mimeType: MCP_APP_MIME,
      _meta: { ui },
    },
    async (uri, ctx) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: MCP_APP_MIME,
          text: studioHtml(deps.runtime, contractOf(server)),
          _meta: { ui: { ...viewUi(server, ctx, ui, origin), ...DISPLAY }, 'openai/ui': DISPLAY },
        },
      ],
    }),
  );
}

const STUDIO_HTML = readFileSync(new URL('./studio.html', import.meta.url), 'utf8').replace(
  '__VERSION__',
  SERVER_VERSION,
);

/** The view, or the page behind a page_url with its feed filled in. */
export function studioHtml(
  rt: Runtime,
  contracts: Record<string, string> | null,
  page?: { feed_url: string },
): string {
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  return STUDIO_HTML.replace('__ORIGIN__', () => json(rt.config.publicUrl))
    .replace('__CONTRACTS__', () => json(contracts))
    .replace('__PAGE__', () => json(page ?? null));
}

/** The page's content policy: this server and its bucket; the engine's worklet from this server. */
export function studioPageCsp(rt: Runtime): string {
  const from = ["'self'", ...mediaOrigins(rt)].join(' ');
  return `default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' ${from}; style-src 'unsafe-inline'; connect-src ${from}; media-src blob: ${from}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}
