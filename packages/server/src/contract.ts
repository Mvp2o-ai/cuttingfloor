import { createHash } from 'node:crypto';
import { CfError, unknownKeys } from '@cuttingfloor/schema';
import type { McpServer } from '@modelcontextprotocol/server';
import { OUTDATED_META } from './calls.ts';
import { toErrorResult } from './result.ts';
import { SERVER_VERSION } from './version.ts';

/** The argument every tool call carries: the contract key of the tool as the caller holds it. */
export const CONTRACT_ARG = 'contract';

const STALE = Symbol('stale tool list');
/** A call refused before it runs: the error is the tool's result. */
const REFUSED = Symbol('refused call');

const contracts = new WeakMap<McpServer, () => Record<string, string>>();

/** Each tool's contract key by name, for a view that calls the tools from inside the host. */
export function contractOf(server: McpServer): Record<string, string> {
  return contracts.get(server)?.() ?? {};
}

interface Listed {
  input: StandardJson;
}

/**
 * Every tool takes a required `contract` argument whose only allowed value is the hash of what
 * decides whether a call to it is valid: its name and its input schema's structure (no titles,
 * descriptions or examples). Hosts cache the list, and the model copies the key from the tool it
 * holds. The key never blocks a call: a call runs when its arguments fit the tool as it is now,
 * and one that sent an older key (the tool's input changed since the caller's list) also gets a
 * warning to refresh the connection. Arguments that no longer fit (an unknown or renamed one) are
 * refused as any bad call is, with the same warning; a field whose meaning changes gets a new
 * name, so an old caller's values never run under a new meaning. Rewording a tool or changing its
 * result keeps its key, so no warning. Installed before compactSchemas, so it hashes what clients
 * see.
 */
export function requireContract(
  server: McpServer,
  payer?: 'kazi',
  /**
   * False for REST: an app is versioned by the OpenAPI document, not a cached tool list, so no key
   * is asked for or advertised. Unknown arguments are refused all the same.
   */
  keyed = true,
): void {
  const listed = new Map<string, Listed>();
  const keyOf = (name: string) => contractKey(name, listed.get(name) as Listed);
  contracts.set(server, () => Object.fromEntries([...listed.keys()].map((n) => [n, keyOf(n)])));
  const register = server.registerTool.bind(server);
  server.registerTool = ((
    name: string,
    config: { inputSchema: StandardJson },
    handler: (...a: unknown[]) => unknown,
  ) => {
    listed.set(name, { input: config.inputSchema });
    return register(
      name,
      {
        ...config,
        inputSchema: keyed
          ? rewriteJson(config.inputSchema, `contract ${name}`, (j) => withContract(j, keyOf(name)))
          : config.inputSchema,
      } as never,
      (async (args: Record<PropertyKey, unknown>, ...rest: unknown[]) => {
        const { [STALE]: sent, [REFUSED]: refused, ...fit } = args;
        // A refusal's hint already carries the warning.
        if (REFUSED in args) return outdatedMeta(toErrorResult(refused), sent);
        if (!(STALE in args)) return handler(args, ...rest);
        return warned(await handler(fit, ...rest), outdated(name, sent, payer), sent);
      }) as never,
    );
  }) as typeof server.registerTool;
  const target = server as unknown as {
    validateToolInput: (tool: unknown, args: unknown, name: string) => Promise<unknown>;
  };
  const validate = target.validateToolInput.bind(server);
  target.validateToolInput = async (tool, args, name) => {
    if (!listed.has(name)) return validate(tool, args, name);
    let rest = (args ?? {}) as Record<string, unknown>;
    let stale: unknown;
    if (keyed) {
      const { [CONTRACT_ARG]: sent, ...others } = rest;
      if (sent !== undefined && sent !== keyOf(name)) stale = sent;
      rest = others;
    }
    const checked = (await check(name, tool, rest, validate)) as Record<PropertyKey, unknown>;
    if (stale === undefined) return checked;
    const refused = checked[REFUSED];
    return refused instanceof CfError
      ? { [REFUSED]: withWarning(refused, outdated(name, stale, payer)), [STALE]: stale }
      : { ...checked, [STALE]: stale };
  };

  /** The call's arguments as the tool takes them, or the refusal of a key it doesn't take. */
  async function check(
    name: string,
    tool: unknown,
    rest: Record<string, unknown>,
    validate: (tool: unknown, args: unknown, name: string) => Promise<unknown>,
  ): Promise<unknown> {
    // A key the tool doesn't take is refused, not dropped, so a renamed field never runs on its
    // default. score.load takes a score as score.get gives it, whose derived fields it drops.
    if (OPEN_INPUT.has(name)) return validate(tool, rest, name);
    // The key covers the tool's schemas, so a process converts each tool's once.
    const id = `${keyOf(name)}\0${name}`;
    let json = inputs.get(id);
    if (!json) {
      json = (listed.get(name) as Listed).input['~standard'].jsonSchema.input(TARGET);
      inputs.set(id, json);
    }
    const extra = unknownKeys(json, rest);
    if (extra.length) {
      const first = extra[0] as { path: string; known: string[] };
      return {
        [REFUSED]: new CfError(
          'bad_request',
          `${name} takes no ${extra.map((e) => e.path).join(', ')}`,
          {
            hint: `Arguments there: ${first.known.join(', ')}`,
            detail: { unknown: extra.map((e) => e.path) },
          },
        ),
      };
    }
    return validate(tool, rest, name);
  }
}

function withContract(json: unknown, key: string): unknown {
  const j = json as { properties?: Record<string, unknown>; required?: string[] };
  return {
    ...j,
    properties: { ...j.properties, [CONTRACT_ARG]: { type: 'string', const: key } },
    required: [...(j.required ?? []).filter((r) => r !== CONTRACT_ARG), CONTRACT_ARG],
  };
}

/**
 * The warning on a call from an out-of-date list. The current key is never in it: a model that
 * copied it would send its old-list arguments under the new key, and only a refreshed list
 * carries the tools' new text.
 */
function outdated(name: string, sent: unknown, payer?: 'kazi'): string {
  const head = `${name}'s arguments changed since this app read cuttingfloor's tools (contract ${String(sent)}; cuttingfloor ${SERVER_VERSION}).`;
  // Kazi lists the tools again for each request: only a turn begun before a release meets this.
  return payer === 'kazi'
    ? `${head} This turn's list is older than the release; the user's next message lists the new version.`
    : `${head} Ask the user to refresh the cuttingfloor connection in this app (or remove it and add it again) so calls match the tools as they are now.`;
}

/**
 * A result with the warning first, and the key that was sent in its _meta for the call log. A
 * task's answer (no content) carries the _meta alone.
 */
function warned(result: unknown, warning: string, sent: unknown): unknown {
  const r = result as { content?: unknown[]; _meta?: Record<string, unknown> } | undefined;
  if (!r || typeof r !== 'object') return result;
  return outdatedMeta(
    Array.isArray(r.content)
      ? { ...r, content: [{ type: 'text', text: warning }, ...r.content] }
      : r,
    sent,
  );
}

/** The result with the key the call sent in its _meta (OUTDATED_META), which the call log reads. */
function outdatedMeta<R extends { _meta?: Record<string, unknown> | undefined }>(
  result: R,
  sent: unknown,
): R {
  return { ...result, _meta: { ...result._meta, [OUTDATED_META]: String(sent) } };
}

/** A refusal whose hint also says the caller's list is out of date. */
function withWarning(error: CfError, warning: string): CfError {
  return new CfError(error.code, error.message, {
    hint: error.hint ? `${error.hint.replace(/[.!?]?$/, '.')} ${warning}` : warning,
    ...(error.detail ? { detail: error.detail } : {}),
  });
}

/** Tools whose input is a document another tool returns, read for the fields it needs. */
const OPEN_INPUT = new Set(['score.load']);

/** Input schemas as JSON, by contract key and tool name, for the unknown-argument check. */
const inputs = new Map<string, unknown>();

/** Schemas change only with the code, so a process hashes a given tool's input once. */
const keys = new WeakMap<object, Map<string, string>>();
const TARGET = { target: 'draft-2020-12' };

function contractKey(name: string, t: Listed): string {
  // By the zod schema under any rewrites: the server is built per request, its rewrites with it.
  let byName = keys.get(baseOf(t.input));
  if (!byName) {
    byName = new Map();
    keys.set(baseOf(t.input), byName);
  }
  const id = `${origins.get(t.input)?.name ?? ''} ${name}`;
  const known = byName.get(id);
  if (known) return known;
  const input = structure(t.input['~standard'].jsonSchema.input(TARGET));
  const key = createHash('sha256').update(canonical({ name, input })).digest('hex').slice(0, 12);
  byName.set(id, key);
  return key;
}

/** Keywords that only describe a schema: changing them never changes which calls are valid. */
const ANNOTATIONS = new Set([
  'title',
  'description',
  'examples',
  '$comment',
  'deprecated',
  'readOnly',
  'writeOnly',
]);
/** Keywords whose value is data or names, not a schema, kept exactly as they are. */
const DATA = new Set(['const', 'enum', 'default', 'required', 'dependentRequired']);
/** Keywords whose value maps names (a property's, a definition's) to schemas. */
const NAMED = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);

/** A JSON Schema without its annotations: what a call is checked against. */
function structure(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(structure);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (ANNOTATIONS.has(k)) continue;
    out[k] = DATA.has(k)
      ? v
      : NAMED.has(k) && v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([n, s]) => [n, structure(s)]))
        : structure(v);
  }
  return out;
}

/** JSON with object keys sorted, so the same list always gives the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

export interface StandardJson {
  '~standard': {
    jsonSchema: {
      input: (o: unknown) => Record<string, unknown>;
      output: (o: unknown) => Record<string, unknown>;
    };
  };
}

export function isStandard(schema: unknown): schema is StandardJson {
  return Boolean((schema as Partial<StandardJson> | undefined)?.['~standard']?.jsonSchema);
}

/**
 * Each schema's rewritten JSON, by rewrite, direction and conversion options. The server is built
 * per request and the SDK converts every schema on each tools/list (~30 ms for the whole list);
 * the zod schemas are the same objects for the life of the process, so each is converted once.
 * Frozen, since every request shares it.
 */
const converted = new WeakMap<object, Map<string, unknown>>();

/** A rewritten schema's original, and the rewrites applied to it in order. */
const origins = new WeakMap<object, { base: object; name: string }>();

/** The schema a rewritten one was made from (itself when it is no rewrite). */
function baseOf(schema: object): object {
  return origins.get(schema)?.base ?? schema;
}

/**
 * The schema with `fix` applied to its JSON Schema. `name` says which rewrite `fix` is (the same
 * name, the same result), so the same schema rewritten the same way is converted once per process.
 */
export function rewriteJson<S extends StandardJson>(
  schema: S,
  name: string,
  fix: (json: unknown) => unknown,
): S {
  const std = schema['~standard'];
  const origin = origins.get(schema);
  const base = origin?.base ?? schema;
  const chain = origin ? `${origin.name} > ${name}` : name;
  const done = converted.get(base) ?? new Map<string, unknown>();
  converted.set(base, done);
  const memo = (io: 'input' | 'output', options: unknown) => {
    const key = `${chain} ${io} ${JSON.stringify(options) ?? ''}`;
    if (!done.has(key)) done.set(key, deepFreeze(fix(std.jsonSchema[io](options))));
    return done.get(key) as Record<string, unknown>;
  };
  const jsonSchema = {
    ...std.jsonSchema,
    input: (options: unknown) => memo('input', options),
    output: (options: unknown) => memo('output', options),
  };
  const rewritten = new Proxy(schema, {
    get: (target, key, receiver) =>
      key === '~standard' ? { ...std, jsonSchema } : Reflect.get(target, key, receiver),
  });
  origins.set(rewritten, { base, name: chain });
  return rewritten;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}
