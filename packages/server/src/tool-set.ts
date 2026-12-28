import { inCall } from '@cuttingfloor/core';
import type { CredentialStore } from '@cuttingfloor/credentials';
import type { AccountGetResult } from '@cuttingfloor/schema';
import { CfError, unknownKeys } from '@cuttingfloor/schema';
import type * as z from 'zod/v4';
import { drainingError } from './drain.ts';
import { KAZI_CREDITS, type KaziPay } from './gate.ts';
import type { OwnerLimits } from './meter.ts';
import type { RenderScoreDoc } from './record.ts';
import { type ToolContext, type ToolResult, toErrorResult } from './result.ts';
import type { Runtime } from './runtime.ts';
import { beatsOf, renderScoreSound } from './score-render.ts';
import { registerCreateTools } from './tools/create.ts';
import { registerHearTools } from './tools/hear.ts';
import { registerInterchangeTools } from './tools/interchange.ts';
import { registerJudgeTools } from './tools/judge.ts';
import { registerListenTools } from './tools/listen.ts';
import { registerMediaTools } from './tools/media.ts';
import { registerProgressTools } from './tools/progress.ts';
import { registerRenderTools } from './tools/render.ts';
import {
  type LoadScore,
  type RenderScoreSound,
  registerRenderSoundTools,
} from './tools/render-sound.ts';
import { registerScoreTools } from './tools/score.ts';
import { registerScorePlayTool } from './tools/score-play.ts';
import { registerScoreRecordTool } from './tools/score-record.ts';
import { registerScoreRenderTools } from './tools/score-render.ts';
import { registerSeekTools } from './tools/seek.ts';
import { registerSkillTools } from './tools/skills.ts';
import { registerSoundTools } from './tools/sounds.ts';
import { registerSupportTools } from './tools/support.ts';
import { registerTimelineTools } from './tools/timeline.ts';

// The tools themselves, for every way in. MCP (server.ts, for agents) and REST (the hosted app's
// /v1, for apps and other infrastructure) are two adapters over this set, side by side: each
// turns a call into its own protocol, and neither goes through the other.

/** How a tool behaves, for callers that plan around it. */
export interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

/** A tool's name-independent description: its words, schemas and hints. */
export interface ToolConfig<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  title?: string;
  description?: string;
  inputSchema: I;
  outputSchema?: O;
  annotations?: ToolAnnotations;
}

export type ToolHandler<A = unknown> = (args: A, ctx: ToolContext) => Promise<ToolResult>;

/** One tool: its name, description and what runs it. */
export interface ToolDef {
  name: string;
  config: ToolConfig;
  handler: ToolHandler;
}

/** Where tool modules put their tools. */
export interface ToolHost {
  registerTool<I extends z.ZodType, O extends z.ZodType>(
    name: string,
    config: ToolConfig<I, O>,
    handler: ToolHandler<z.output<I>>,
  ): void;
}

/** The tools one caller may call, in the order they were made. */
export class ToolSet implements ToolHost {
  readonly #defs = new Map<string, ToolDef>();

  registerTool<I extends z.ZodType, O extends z.ZodType>(
    name: string,
    config: ToolConfig<I, O>,
    handler: ToolHandler<z.output<I>>,
  ): void {
    this.#defs.set(name, { name, config: config as ToolConfig, handler: handler as ToolHandler });
  }

  list(): ToolDef[] {
    return [...this.#defs.values()];
  }

  get(name: string): ToolDef | undefined {
    return this.#defs.get(name);
  }
}

/** Tools whose input is a document another tool returns, read for the fields it needs. */
export const OPEN_INPUT = new Set(['score.load']);

/**
 * Calls a tool with arguments as a caller sent them: a key the tool doesn't take is refused (not
 * dropped, so a renamed field never runs on its default), the rest must parse as its input.
 */
export async function callTool(
  def: ToolDef,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> {
  if (!OPEN_INPUT.has(def.name)) {
    const json = inputJson(def);
    const extra = unknownKeys(json, args);
    if (extra.length) {
      const first = extra[0] as { path: string; known: string[] };
      return toErrorResult(
        new CfError('bad_request', `${def.name} takes no ${extra.map((e) => e.path).join(', ')}`, {
          hint: `Arguments there: ${first.known.join(', ')}`,
          detail: { unknown: extra.map((e) => e.path) },
        }),
      );
    }
  }
  const parsed = await def.config.inputSchema.safeParseAsync(args);
  if (!parsed.success) {
    return toErrorResult(
      new CfError(
        'bad_request',
        `Invalid arguments for ${def.name}: ${parsed.error.issues
          .map((i) => `${i.path.join('.') || '(the body)'}: ${i.message}`)
          .join('; ')}`,
      ),
    );
  }
  return def.handler(parsed.data, ctx);
}

const JSON_TARGET = { target: 'draft-2020-12' } as const;
const inputJsons = new WeakMap<ToolDef['config'], unknown>();

/** A tool's input schema as JSON Schema, read once per schema. */
export function inputJson(def: ToolDef): unknown {
  let json = inputJsons.get(def.config);
  if (!json) {
    json = toJson(def.config.inputSchema, 'input');
    inputJsons.set(def.config, json);
  }
  return json;
}

/** A schema as JSON Schema (draft 2020-12), as its input or its output. */
export function toJson(schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> {
  const std = (
    schema as unknown as {
      '~standard': {
        jsonSchema: Record<'input' | 'output', (o: unknown) => Record<string, unknown>>;
      };
    }
  )['~standard'];
  return std.jsonSchema[io](JSON_TARGET);
}

export interface ServerDeps {
  runtime: Runtime;
  credentials: CredentialStore;
  /** Identity that owns timelines, media and jobs: `local` in local mode, the token's `sub` hosted. */
  owner: () => string;
  /**
   * Hosted: whether the owner may work right now (its plan). Throws a CfError, which every
   * tool call returns instead of running. Absent locally.
   */
  access?: () => Promise<void>;
  /**
   * Hosted: the owner's plan as limits on the work they start (jobs at once, largest export,
   * storage), and a refusal when no job or judgment may start. Absent locally: no limits.
   */
  limits?: () => Promise<OwnerLimits>;
  /** Hosted: the owner's plan and credits, for account.get. Absent locally: no plan. */
  account?: () => Promise<AccountGetResult>;
  /**
   * Hosted: the app this request came from (its MCP clientInfo name, else its User-Agent's
   * product) and how it signed in, kept on each call-log line so a failure can be told by app.
   */
  client?: { app?: string; via?: string };
  /**
   * Where the calls come from: `mcp`, an assistant over MCP, or `rest`, an app on /v1 calling
   * for its user, so a release says which it went through. Default mcp.
   */
  channel?: 'mcp' | 'rest';
  /**
   * Hosted: who pays to remove a watermark. Absent, the account's own credits here (the final
   * link and export.release spend them). `kazi`: Kazi charges its own credits, so a release spends
   * nothing here and its result says the price in `_meta["ai.apifunnel/credits"]`, and results
   * carry neither the final link nor this account's credits.
   */
  payer?: 'kazi';
  /**
   * With payer `kazi`: the person's spendable Kazi credits from the token (left undefined: Kazi
   * doesn't meter them), and what this request releases; a file Kazi made is released as its
   * result is handed over, when the credits cover it, and the result states the price.
   */
  kazi?: KaziPay;
  /** The score store: a score document by id (render.spectrogram). Absent: a score_id is refused. */
  loadScore?: LoadScore;
  /** A score's sound over a range, rendered to a WAV (render.spectrogram). Absent: a score_id is refused. */
  renderScoreSound?: RenderScoreSound;
  /**
   * A score document's sound over a range, rendered to a WAV (score.record's loop and pad sounds,
   * at tempo × speed). Absent: score.record and its two calls answer service_unavailable.
   */
  renderScoreDoc?: RenderScoreDoc;
}

/**
 * The pictures of sound read a score from this server's own store and render it with its own
 * engine, unless the caller gave them another way (tests do).
 */
function withScores(deps: ServerDeps): ServerDeps {
  const rt = deps.runtime;
  return {
    ...deps,
    loadScore: deps.loadScore ?? ((owner, scoreId) => rt.scores.get(owner, scoreId)),
    renderScoreSound:
      deps.renderScoreSound ??
      (async (owner, scoreId, range, signal) => {
        const doc = await rt.scores.get(owner, scoreId);
        const sound = await renderScoreSound(rt, owner, doc, {
          ...beatsOf(doc, range),
          ...(signal ? { signal } : {}),
        });
        return { wav: sound.file, doc, done: sound.done };
      }),
  };
}

/**
 * Every tool for one caller, with what holds for every way in: the caller's access (its plan) is
 * checked first, a draining server refuses anything that writes, and a Kazi caller's result states
 * what it released for Kazi to charge.
 */
export function buildTools(deps: ServerDeps): ToolSet {
  const tools = new ToolSet();
  if (deps.payer === 'kazi') {
    deps.kazi ??= { left: undefined, charged: 0 };
    chargeKazi(tools, deps.kazi);
  }
  drainTools(tools, deps.runtime);
  if (deps.access) gateTools(tools, deps.access);
  keepCalls(tools, deps);
  handOutTools(tools, deps);
  registerTimelineTools(tools, deps);
  registerScoreTools(tools, deps);
  registerScoreRecordTool(tools, deps);
  registerScorePlayTool(tools, deps);
  registerMediaTools(tools, deps);
  registerSeekTools(tools, deps);
  registerListenTools(tools, deps);
  registerHearTools(tools, deps);
  registerSoundTools(tools, deps);
  registerJudgeTools(tools, deps);
  registerCreateTools(tools, deps);
  registerRenderTools(tools, deps);
  registerRenderSoundTools(tools, withScores(deps));
  registerScoreRenderTools(tools, deps);
  registerInterchangeTools(tools, deps);
  registerSkillTools(tools, deps, () => tools.list());
  registerProgressTools(tools, deps);
  // support.contact only on the hosted service: a server you run yourself has no team reading
  // its messages.
  if (deps.runtime.config.mode === 'hosted') registerSupportTools(tools, deps);
  // account.get (tools/account.ts) stays unregistered while ChatGPT reviews the plugin: the
  // review scanned the tools without it, and it describes buying credits.
  return tools;
}

/** Wraps every handler registered from now on. */
function wrapTools(
  tools: ToolSet,
  wrap: (name: string, handler: ToolHandler, config: ToolConfig) => ToolHandler,
): void {
  const register = tools.registerTool.bind(tools);
  tools.registerTool = ((name: string, config: ToolConfig, handler: ToolHandler) =>
    register(name, config, wrap(name, handler, config))) as ToolSet['registerTool'];
}

/**
 * A Kazi caller's result states what the call released in `_meta[KAZI_CREDITS]`, for Kazi to
 * charge; a tool that states its own (export.release, 0 when already released) keeps it.
 */
function chargeKazi(tools: ToolSet, pay: KaziPay): void {
  wrapTools(tools, (_name, handler) => async (args, ctx) => {
    const before = pay.charged;
    const result = await handler(args, ctx);
    const charged = pay.charged - before;
    if (!result || result.isError || charged <= 0 || result._meta?.[KAZI_CREDITS] !== undefined)
      return result;
    return { ...result, _meta: { ...result._meta, [KAZI_CREDITS]: charged } };
  });
}

/**
 * While the server drains (drain.ts), a tool that is not read-only is refused before it runs, as
 * an outage is: reads, job.get and media.list go on, and jobs already running finish.
 */
function drainTools(tools: ToolSet, runtime: Runtime): void {
  wrapTools(tools, (_name, handler, config) => async (args, ctx) => {
    if (runtime.drain?.active && config.annotations?.readOnlyHint !== true)
      return toErrorResult(drainingError());
    return handler(args, ctx);
  });
}

/**
 * Every result leaves with its links signed for the caller (Runtime.signLinks) and without a
 * link to a file that has the watermark (Runtime.handOut): its page in place of its /watch/
 * link, a play link for views in `_meta`, no download.
 */
function handOutTools(tools: ToolSet, deps: ServerDeps): void {
  wrapTools(tools, (_name, handler) => async (args, ctx) => {
    const given = await handler(args, ctx);
    if (!given || given.isError) return given;
    // A stored result (a job done before) may carry a render node's unsigned links: signed now,
    // for the caller's own files only.
    const result = await deps.runtime.signLinks(given, deps.owner());
    if (!deps.runtime.gate) return result;
    return (await deps.runtime.handOut(deps.owner(), result as never)) as typeof result;
  });
}

/**
 * Every call runs knowing itself (its tool, arguments, and how its caller signed in), so the job
 * it starts keeps it and a render node of the pool can make the same call again to run the job.
 */
function keepCalls(tools: ToolSet, deps: ServerDeps): void {
  wrapTools(
    tools,
    (name, handler) => (args, ctx) =>
      inCall(
        {
          tool: name,
          args,
          ...(deps.client?.via ? { via: deps.client.via } : {}),
          ...(deps.payer ? { payer: deps.payer } : {}),
        },
        () => handler(args, ctx),
      ),
  );
}

/** Runs the access check before every tool; a refusal is the tool's result. */
function gateTools(tools: ToolSet, access: () => Promise<void>): void {
  wrapTools(tools, (_name, handler) => async (args, ctx) => {
    try {
      await access();
    } catch (error) {
      return toErrorResult(error);
    }
    return handler(args, ctx);
  });
}

const SAFE = Number.MAX_SAFE_INTEGER;

/**
 * A schema as callers are shown it: without the noise JSON Schema conversion adds (`$schema`, the
 * safe-integer bounds on every integer, deprecated branches), and for a result (`open`) without
 * `additionalProperties: false`, so a field added in a later release doesn't fail a client that
 * checks results against the schema it fetched earlier.
 */
export function compactJson(node: unknown, open: boolean): never {
  if (Array.isArray(node)) return node.map((n) => compactJson(n, open)) as never;
  if (!node || typeof node !== 'object') return node as never;
  // Deprecated values are still accepted but not advertised: a branch marked deprecated goes,
  // and a union left with one branch becomes that branch.
  let source = node as Record<string, unknown>;
  if (Array.isArray(source.anyOf)) {
    const { anyOf, ...rest } = source;
    const kept = (anyOf as Array<{ deprecated?: boolean }>).filter((b) => !b?.deprecated);
    source = kept.length === 1 ? { ...kept[0], ...rest } : { ...rest, anyOf: kept };
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(source)) {
    if (k === '$schema') continue;
    if (open && k === 'additionalProperties' && v === false) continue;
    if ((k === 'minimum' && v === -SAFE) || (k === 'maximum' && v === SAFE)) continue;
    out[k] = compactJson(v, open);
  }
  return out as never;
}
