import { asReplay } from '@cuttingfloor/core';
import type { Job, JobResult } from '@cuttingfloor/jobs';
import { CfError } from '@cuttingfloor/schema';
import { buildTools } from '@cuttingfloor/server';
import type { toolDeps } from './http.ts';

/**
 * Makes a claimed job's tool call again on this server, as its owner signed in the way the call
 * was made: its handler finds the job's own record and media and starts the job's work here.
 * Admission was settled when the call was first made, so the account check and the plan's limits
 * are not applied again.
 */
export function poolReplay(depsFor: ReturnType<typeof toolDeps>) {
  return async (job: Job): Promise<JobResult | undefined> => {
    const call = job.call;
    if (!call) throw new CfError('engine_error', `Job ${job.id} has no call to make again`);
    const {
      access: _settled,
      limits: _admitted,
      ...deps
    } = depsFor(job.owner, call.via ?? 'script', undefined, 'rest');
    const def = buildTools(deps).get(call.tool);
    if (!def) throw new CfError('engine_error', `This server has no ${call.tool}`);
    return (await asReplay({ id: job.id, tool: job.tool, call }, () =>
      def.handler(call.args, {}),
    )) as JobResult;
  };
}
