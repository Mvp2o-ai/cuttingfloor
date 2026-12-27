import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * The tool call a job comes from, kept on its record so another server can make the call again
 * and run the job there (a render node of the pool). `args` are the tool's parsed arguments; `via`
 * and `payer` say how the caller signed in and who pays, which the call's tools are built with.
 */
export interface JobCall {
  tool: string;
  args: unknown;
  via?: string;
  payer?: 'kazi';
  /**
   * Media records the call made before its job, by what each is made from (its recipe) where it
   * has one, else in order: made again, each gets its own id back.
   */
  made?: MadeMedia[];
}

/** A media record a call made: its id, and the recipe it is made from when it has one. */
export interface MadeMedia {
  id: string;
  key?: string;
}

interface Scope {
  call: JobCall;
  /** The job a server makes this call again for, and the media ids it gives back in turn. */
  replay?: { id: string; tool: string; made: MadeMedia[] };
  /** Whether the job record of this call is written (the first of its tool's records is). */
  taken: boolean;
}

const scope = new AsyncLocalStorage<Scope>();

/** Runs a tool call with its call known, so the job it starts can be made again elsewhere. */
export function inCall<T>(call: JobCall, run: () => T): T {
  const outer = scope.getStore();
  // A call made again for a job keeps its replay through the tools it calls on the way.
  return scope.run(
    {
      call: { ...call, made: [] },
      ...(outer?.replay ? { replay: outer.replay } : {}),
      taken: false,
    },
    run,
  );
}

/** Makes a job's call again for that job: its record and media are the ones it already has. */
export function asReplay<T>(job: { id: string; tool: string; call: JobCall }, run: () => T): T {
  return scope.run(
    {
      call: { ...job.call, made: [] },
      replay: { id: job.id, tool: job.tool, made: [...(job.call.made ?? [])] },
      taken: false,
    },
    run,
  );
}

/** Runs work outside any call (a job's own work: the jobs it starts are its, not the call's). */
export function outsideCall<T>(run: () => T): T {
  return scope.exit(run);
}

/**
 * For the job record `tool` is about to write: the job being made again (its id), or the call to
 * keep with a new one. Only the first record of the call's own tool belongs to it; any other is
 * the call's own business (a reply written as a finished job, a job of another kind).
 */
export function takeJobCall(tool: string): { replay: string } | { call: JobCall } | undefined {
  const s = scope.getStore();
  if (!s || s.taken || s.call.tool !== tool) return undefined;
  s.taken = true;
  if (s.replay) return { replay: s.replay.id };
  return { call: { ...s.call, made: [...(s.call.made ?? [])] } };
}

/** Whether this is a job's call made again (idempotency and admission were settled the first time). */
export function replaying(): boolean {
  return Boolean(scope.getStore()?.replay);
}

/**
 * The id for a media record the call makes: made again, the one made the first time from the
 * same recipe (`key`), or the next one made without a recipe.
 */
export function madeMediaId(fresh: () => string, key?: string): string {
  const s = scope.getStore();
  if (!s) return fresh();
  let id: string | undefined;
  if (s.replay) {
    const at = s.replay.made.findIndex((m) => m.key === key);
    if (at >= 0) id = s.replay.made.splice(at, 1)[0]?.id;
  }
  id ??= fresh();
  s.call.made = [...(s.call.made ?? []), { id, ...(key ? { key } : {}) }];
  return id;
}
