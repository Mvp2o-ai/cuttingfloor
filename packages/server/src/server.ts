import { createHash } from 'node:crypto';
import { KEEPING, span } from '@cuttingfloor/schema';
import { McpServer, type ServerContext } from '@modelcontextprotocol/server';
import { registerCatalogs } from './catalog.ts';
import { isStandard, requireContract, rewriteJson } from './contract.ts';
import { EDITOR_TOOL_META, registerEditor } from './editor.ts';
import { LIBRARY_TOOL_META, registerLibrary } from './library.ts';
import { logToolCalls } from './mcp-calls.ts';
import { PLAYER_TOOL_META, registerPlayer } from './player.ts';
import { PROGRESS_TOOL_META, registerProgressView } from './progress-view.ts';
import { RECORD_TOOL_META, registerRecordView } from './record-view.ts';
import { registerResources } from './resources.ts';
import type { Runtime } from './runtime.ts';
import { registerSoundsView, SOUNDS_TOOL_META } from './sounds-view.ts';
import { registerStudioView, STUDIO_TOOL_META } from './studio-view.ts';
import { offerSupportOnRepeatedErrors } from './support-offer.ts';
import { registerTasks, taskReply } from './tasks.ts';
import { buildTools, compactJson, type ServerDeps } from './tool-set.ts';
import { QA_SKILL } from './tools/skills.ts';
import { registerUpload, UPLOAD_TOOL_META } from './upload.ts';
import { SERVER_NAME, SERVER_VERSION } from './version.ts';

export type { ServerDeps } from './tool-set.ts';

/**
 * The server's instructions, from its own config: path imports and the samples only where this
 * server has media roots, credits only on the hosted service (numbers from the plans).
 */
function instructions(config: Runtime['config'], payer?: 'kazi'): string {
  const roots = config.mediaRoots;
  const hosted = config.mode === 'hosted';
  const samples = roots.includes('/samples')
    ? '; to try it, /samples/sample.mp4 and /samples/card.png'
    : '';
  const credits = !hosted
    ? ''
    : payer === 'kazi'
      ? `
Credits: editing, previews, analysis and judgments are free. A picture you make (an export, a create.* media) comes without watermark and costs the user's Kazi credits once, when its finished result reaches you (_meta["ai.apifunnel/credits"] says how many), priced by its finished length. Tell the user that and get their go-ahead before making one; a quick preview (export mp4_h264_fast) is the watermarked review copy and costs nothing, as do preview "inline" and render.frames. When their credits don't cover it, the result is the review copy with a watermark (watermarked: true; it plays and is shared on page_url, with no download, url null) until export.release removes it. Audio, text and their own uploads cost nothing.`
      : `
Credits: making is free (edits, jobs, judgments). Exports, created media and full-size frames come watermarked (watermarked: true; url null, no download): they play in the player and on page_url, their page to share. final_url, the clean copy, spends release_credits (by length) once when opened. Offer both, with price and credits_left; export.release also removes it. Audio, text and their own uploads are never watermarked.`;
  return `cuttingfloor is a headless video editor: media comes in, is cut and finished, and leaves as a download. Work, not storage: ${KEEPING}; links work ${span(config.outputUrlTtlMs)} (re-read for fresh ones). Download finished or approved work (or have the user); if they count on keeping it, say it's temporary. To go on later, keep timeline.get's document (timeline.load) and the files (media.import again).
Two ways in, often both:
- Make new: create.motion (animated HTML, alpha), .still (HTML to PNG: a card, a solid or gradient background), .voiceover (speech, timed words); a picture the user shows is a reference to rebuild in HTML, not import. Remake: create.cutout, .stabilized, .upscaled, .lipsync (user's provider key). Music: their files, or made here in layers: score.* (score.play loops it live as you edit, score.render to audio media, score.record takes their hum or taps); render.spectrogram shows sound. sounds.list finds sound effects (impacts, whooshes, meme hits…) by description.
- Edit theirs: media.import a URL${roots.length ? `, a path under ${roots.join(', ')}` : ''}, an upload_id or a small data: URI${samples}. A file on their device that you can't reach: media.upload, an upload box in the chat (or a link)${config.uploadPage ? `, or they drop it on their upload page, ${config.uploadPage}` : ''}. Sent files: media.list.
${INSTRUCTIONS_BODY}${credits}`;
}

const INSTRUCTIONS_BODY = `Tools are primitives doing exactly what their arguments say; you compose them.
Many steps (an edit, a song): progress.start shows a meter; progress.set moves it, 100 when done.
1. create.* and media.import run long (a task, or a job_id; job.get can wait). Edits, previews and render.frames take a media_id once processing (imported) or complete (created); analysis, judge.ask and create.* need it ready; export waits for it.
2. timeline.create {width, height, fps:{num,den}}, then clip.*, track.*, or edit.batch (many edits, one call). Each edit returns a NEW timeline_id: use the latest; older stay valid (undo).
 Timing: clip.trim, split, move, set_speed (ramp, reverse, 0 holds a frame), replace; range.lift / extract cut a span from all tracks. Nest a same-shape timeline (clip.add nested_timeline_id); else export and import it.
 transition.add at a cut: dissolve, wipe, push, zoom… (audio crossfades).
 Text on a video track: title.add, caption.add (segments, SRT, VTT; word timings highlight), text.set.
 Audio: set_gain (keyframes; -100 dB is silence), set_pan, set_master (gain, limiter); inline previews measure loudness.
 filter.add on a clip, track or timeline: picture and sound effects (colour, LUT, key, EQ…). adjustment.add covers all below for a stretch.
 Overlays: a higher video track, then set_transform (keyframes animate it), set_mask, set_blend. Names: video://catalog/{name}.
 Facts: media.analyze (transcript, beats, faces, track…) to cut by words (clip.add source_words) or beats, caption (caption.add in_clip), reframe, pin to a tracked object; judge.ask answers typed questions on text, JSON and pictures, look across sampled frames; media.seek finds a moment from plain words.
3. Look: preview "inline", render.frames; for motion and sound, export a range with mp4_h264_fast.
4. Before a finished file goes to the user, check it against their request with the QA skill (skills.get ${QA_SKILL}). Then export.video: a download url and a page_url for the user (MP4, ProRes, GIF, WAV, MP3). export.timeline: FCPXML, OTIO, EDL, SRT, VTT.
Skills: methods for common jobs; skills.search in English, then skills.get.
Time is seconds, snapped to frames; ranges end-exclusive.`;

/** The view each tool's results open in, where a host shows MCP Apps views. */
const TOOL_VIEWS: Record<string, Record<string, unknown>> = {
  'export.video': EDITOR_TOOL_META,
  'sounds.list': SOUNDS_TOOL_META,
  'media.import': { 'openai/fileParams': ['file'], ...PLAYER_TOOL_META },
  'media.upload': UPLOAD_TOOL_META,
  'media.list': LIBRARY_TOOL_META,
  'media.get': PLAYER_TOOL_META,
  'score.record': RECORD_TOOL_META,
  'score.play': STUDIO_TOOL_META,
  'progress.start': PROGRESS_TOOL_META,
  // The review of a skill offered for a video, then the video, its watermark off when accepted.
  'skills.propose': PLAYER_TOOL_META,
};

/**
 * The MCP adapter: one MCP server over the tools (tool-set.ts), for agents. What only agents' hosts
 * need lives here: the contract key their cached tool lists carry, compact schemas, Tasks, views,
 * resources and the server's instructions. Transports live in apps/.
 */
export function createServer(deps: ServerDeps): McpServer {
  const info = { name: SERVER_NAME, version: SERVER_VERSION };
  const text = instructions(deps.runtime.config, deps.payer);
  const server = new McpServer(info, { instructions: text });
  // First, so it sees each tool as the SDK lists it, after every rewrite below.
  const listing = recordListing(server, text);
  logToolCalls(server, (entry) =>
    deps.runtime.logCall(deps.owner(), {
      ...entry,
      ...(deps.client?.app ? { client: deps.client.app } : {}),
      ...(deps.client?.via ? { via: deps.client.via } : {}),
    }),
  );
  // Only where support.contact is offered.
  if (deps.runtime.config.mode === 'hosted') offerSupportOnRepeatedErrors(server, deps);
  requireContract(server, deps.payer);
  compactSchemas(server);
  allowTaskReplies(server);
  registerTasks(server, deps);
  registerResources(server, deps);
  registerCatalogs(server);
  registerPlayer(server, deps);
  registerEditor(server, deps);
  registerLibrary(server, deps);
  registerSoundsView(server, deps);
  registerUpload(server, deps);
  registerRecordView(server, deps);
  registerStudioView(server, deps);
  registerProgressView(server, deps);
  for (const tool of buildTools(deps).list()) {
    const view = TOOL_VIEWS[tool.name];
    server.registerTool(
      tool.name,
      { ...tool.config, ...(view ? { _meta: view } : {}) } as never,
      (async (args: unknown, ctx: ServerContext) =>
        taskReply(deps, ctx, await tool.handler(args, { signal: ctx.mcpReq.signal }))) as never,
    );
  }
  // The SDK holds this object as the server's identity, so initialize answers with the digest.
  info.version = `${SERVER_VERSION}+${listing()}`;
  // Stateless: no session outlives a request, so no list-changed notification is ever sent; a
  // list changes only with the version. After registering, which declares `true` (and before
  // that would set the SDK's handlers ahead of logToolCalls).
  server.server.registerCapabilities({
    tools: { listChanged: false },
    resources: { listChanged: false },
  });
  return server;
}

/** Each listed schema's JSON text, by the (memoised, frozen) JSON the SDK lists. */
const schemaText = new WeakMap<object, string>();

/**
 * The digest of what this server lists to its caller: every tool as registered with the SDK
 * (name, words, schemas, annotations, views) and the instructions. It is the version's build
 * metadata, so a host that keeps a tool list across connections can key it on serverInfo.version:
 * a release that changes the list changes it, even one that is not versioned (wording only), and
 * callers listed differently (Kazi's people, everyone else) get different versions.
 */
export function recordListing(server: McpServer, instructions: string): () => string {
  const listed: [string, Record<string, unknown>][] = [];
  const register = server.registerTool.bind(server);
  server.registerTool = ((name: string, config: Record<string, unknown>, handler: unknown) => {
    listed.push([name, config]);
    return register(name, config as never, handler as never);
  }) as typeof server.registerTool;
  const json = (schema: unknown, io: 'input' | 'output'): string => {
    if (!isStandard(schema)) return JSON.stringify(schema) ?? '';
    const converted = schema['~standard'].jsonSchema[io]({ target: 'draft-2020-12' });
    let text = schemaText.get(converted);
    if (text === undefined) {
      text = JSON.stringify(converted);
      if (Object.isFrozen(converted)) schemaText.set(converted, text);
    }
    return text;
  };
  return () => {
    const hash = createHash('sha256').update(instructions);
    for (const [name, { inputSchema, outputSchema, ...rest }] of listed)
      hash.update(
        `\0${name}\0${JSON.stringify(rest)}\0${json(inputSchema, 'input')}\0${json(outputSchema, 'output')}`,
      );
    return hash.digest('hex').slice(0, 12);
  };
}

/**
 * Advertises compact schemas. Output schemas drop `additionalProperties: false`: clients cache a
 * tool's output schema when they connect and validate results against it, so with closed schemas
 * a field added in a later release fails every result until the client reconnects. Every schema
 * drops the noise JSON Schema conversion adds (`$schema`, and the safe-integer bounds on every
 * integer), since every connection pays for tools/list in tokens. Arguments and results are
 * still checked against the full zod schemas here.
 */
function compactSchemas(server: McpServer): void {
  const register = server.registerTool.bind(server);
  server.registerTool = ((
    name: string,
    config: { inputSchema?: unknown; outputSchema?: unknown },
    handler: unknown,
  ) =>
    register(
      name,
      {
        ...config,
        ...(isStandard(config.inputSchema)
          ? {
              inputSchema: rewriteJson(config.inputSchema, 'compact', (j) => compactJson(j, false)),
            }
          : {}),
        ...(isStandard(config.outputSchema)
          ? {
              outputSchema: rewriteJson(config.outputSchema, 'compact-open', (j) =>
                compactJson(j, true),
              ),
            }
          : {}),
      } as never,
      handler as never,
    )) as typeof server.registerTool;
}

/**
 * A long call answers a Tasks client with a task, which carries no structured content; the SDK
 * would reject that against the tool's output schema. Only the task reply skips the check; the
 * result tasks/result later gives is the one other clients get directly.
 */
function allowTaskReplies(server: McpServer): void {
  const target = server as unknown as {
    validateToolOutput: (tool: unknown, result: { resultType?: string }, name: string) => unknown;
  };
  const validate = target.validateToolOutput.bind(server);
  target.validateToolOutput = async (tool, result, name) =>
    result.resultType === 'task' ? undefined : validate(tool, result, name);
}
