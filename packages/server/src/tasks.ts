import type { Job } from '@cuttingfloor/jobs';
import {
  CancelTaskRequestV2Schema,
  GetTaskRequestV2Schema,
  TASKS_EXTENSION_ID_V2,
  UpdateTaskRequestV2Schema,
} from '@modelcontextprotocol/ext-tasks/core/v2';
import {
  type CallToolResult,
  type McpServer,
  ProtocolError,
  ProtocolErrorCode,
  type ServerContext,
} from '@modelcontextprotocol/server';
import { KAZI_CREDITS } from './gate.ts';
import { freshResult, type ToolResult, toTask } from './result.ts';
import type { ServerDeps } from './tool-set.ts';

/**
 * MCP Tasks (io.modelcontextprotocol/tasks, 2026-07-28) on top of the job store.
 * Wire shapes come from the official @modelcontextprotocol/ext-tasks schemas; the SDK
 * has no server-side Tasks runtime yet, so this adapter maps tasks/* onto the job files.
 * Replace it with the SDK's own support when that ships; the store stays.
 */
export function registerTasks(server: McpServer, deps: ServerDeps): void {
  server.server.registerCapabilities({ extensions: { [TASKS_EXTENSION_ID_V2]: {} } });
  const store = deps.runtime.jobs.store;

  server.server.setRequestHandler(
    'tasks/get',
    { params: GetTaskRequestV2Schema.shape.params },
    async ({ taskId }) => {
      const before = deps.kazi?.charged ?? 0;
      const task = detailed(deps, await mustFind(deps, taskId, true));
      // What handing over the result released, for Kazi to charge, as a tool result states it.
      const charged = (deps.kazi?.charged ?? 0) - before;
      if (charged > 0 && task.result)
        task.result = { ...task.result, _meta: { ...task.result._meta, [KAZI_CREDITS]: charged } };
      return task;
    },
  );

  server.server.setRequestHandler(
    'tasks/cancel',
    { params: CancelTaskRequestV2Schema.shape.params },
    async ({ taskId }) => {
      const job = await deps.runtime.jobs.cancel(taskId, deps.owner());
      if (!job) throw notFound(taskId);
      return detailed(deps, job);
    },
  );

  // No job asks for input (keys never travel through tools), so an update just reports state.
  server.server.setRequestHandler(
    'tasks/update',
    { params: UpdateTaskRequestV2Schema.shape.params },
    async ({ taskId }) => detailed(deps, await mustFind(deps, taskId)),
  );

  /** `deliver`: whether handing the result over may release it to Kazi (only tasks/get states a price). */
  async function mustFind(d: ServerDeps, taskId: string, deliver = false): Promise<Job> {
    const job = /^j_[0-9a-z]{26}$/.test(taskId) ? await store.get(taskId, d.owner()) : undefined;
    if (!job) throw notFound(taskId);
    // Its links signed again, as job.get does.
    return d.runtime.freshLinks(job, d.kazi, deliver);
  }
}

function notFound(taskId: string): ProtocolError {
  return new ProtocolError(ProtocolErrorCode.InvalidParams, `Task not found: ${taskId}`);
}

/** A task with its result (completed) or error (failed), per the 2026-07-28 Tasks schema. */
function detailed(deps: ServerDeps, job: Job) {
  return {
    ...toTask(job, deps.runtime.jobs.estimate(job.id)),
    resultType: 'complete',
    ...(job.status === 'completed' && job.result
      ? { result: { ...freshResult(job.result as ToolResult), resultType: 'complete' } }
      : {}),
    ...(job.status === 'failed'
      ? { error: job.error ?? { code: -32603, message: 'Task failed' } }
      : {}),
  };
}

/**
 * True when this request is on the 2026-07-28 protocol and the client declared the Tasks
 * extension in its per-request capabilities, so a long call may answer with a task.
 */
export function wantsTask(ctx: ServerContext): boolean {
  const envelope = (ctx as { mcpReq?: { envelope?: Record<string, unknown> } }).mcpReq?.envelope;
  if (!envelope?.['io.modelcontextprotocol/protocolVersion']) return false;
  const caps = envelope['io.modelcontextprotocol/clientCapabilities'] as
    | { extensions?: Record<string, unknown> }
    | undefined;
  return Boolean(caps?.extensions?.[TASKS_EXTENSION_ID_V2]);
}

/**
 * A long call's job handle (jobReply: its status_uri) as a task, for a client that runs Tasks;
 * any other result as it is.
 */
export async function taskReply(
  deps: ServerDeps,
  ctx: ServerContext,
  result: ToolResult,
): Promise<ToolResult | (ReturnType<typeof toTask> & { resultType: 'task' })> {
  const sc = result.structuredContent as { job_id?: unknown; status_uri?: unknown } | undefined;
  if (result.isError || typeof sc?.job_id !== 'string' || typeof sc.status_uri !== 'string')
    return result;
  if (!wantsTask(ctx)) return result;
  const job = await deps.runtime.jobs.store.get(sc.job_id, deps.owner());
  return job ? { ...toTask(job), resultType: 'task' } : result;
}
