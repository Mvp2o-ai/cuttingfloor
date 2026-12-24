import { SkillsProposeResult } from '@cuttingfloor/schema';
import {
  type AgentRun,
  type AgentRunRequest,
  type AgentRuns,
  SKILL_CONTRIBUTIONS,
  SKILL_ROUNDS,
} from '@cuttingfloor/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { call, connect, ok, settled, type TestEnv, testRuntime } from './helpers.ts';

// skills.propose through the SDK client: the format is checked before any review, the review goes
// to the agent runner with the brief and the material, the verdict comes back as the result, the
// server alone counts the rounds (3 per video), and an accepted skill is kept for the library.

const SKILL = `---
name: caption-pinning
description: Pin a caption to a tracked subject so it follows them across the frame.
version: 1
type: playbook
source: system
author: test
---

# Caption pinning

## When to use
- A caption should stay beside a moving subject.

## Prerequisites
- The cuttingfloor MCP server is connected.

## Steps
1. The assistant should track the subject with media.analyze track.
2. The assistant should key the caption's transform to the track.

## Decision table
| Subject | The assistant should |
|---|---|
| moves | key the transform |

## Required behavior
- The caption follows the subject.
`;

/** A reviewer that answers each run with the next verdict, recording what it was sent. */
function fakeRuns(verdicts: Array<'accepted' | 'fixable' | 'rejected'>) {
  const sent: AgentRunRequest[] = [];
  const runs: AgentRuns & { sent: AgentRunRequest[] } = {
    sent,
    async start(request) {
      sent.push(request);
      return { run_id: `run_${sent.length}`, status: 'queued' };
    },
    async get(runId): Promise<AgentRun> {
      const verdict = verdicts[Number(runId.slice(4)) - 1] ?? 'rejected';
      return {
        run_id: runId,
        status: 'done',
        progress: { note: 'Writing the verdict' },
        error: null,
        result: {
          verdict,
          kind: verdict === 'rejected' ? null : 'technique',
          amends: null,
          reasons: [`it was ${verdict}`],
          fixes: verdict === 'fixable' ? ['name it by its craft'] : [],
        },
      };
    },
    async cancel() {},
  };
  return runs;
}

let env: TestEnv;
const owner = 'proposer';

/** A finished export.video job of the owner, as the video a skill is offered for. */
async function exported(): Promise<string> {
  const client = await connect(env.runtime, owner);
  const { timeline_id } = await ok<{ timeline_id: string }>(client, 'timeline.create', {
    sequence: { width: 1080, height: 1920, fps: { num: 30, den: 1 } },
  });
  const store = env.runtime.jobs.store;
  const job = await store.create({ owner, tool: 'export.video', meta: { timeline_id } });
  await store.update(job, { status: 'completed', progress: 1 });
  return job.id;
}

const propose = (job_id: string, skill = SKILL) => ({
  job_id,
  skill,
  mistakes: 'Keyed the caption by hand three times before tracking the face.',
  rating: 3,
});

beforeEach(async () => {
  env = await testRuntime();
});

describe('skills.propose', () => {
  it('sends the draft for review and unlocks an accepted one', async () => {
    const runs = fakeRuns(['accepted']);
    env.runtime.agentRuns = runs;
    const client = await connect(env.runtime, owner);
    const job_id = await exported();
    const handle = await ok<{ job_id: string }>(client, 'skills.propose', propose(job_id));
    const done = await settled<{ result: unknown }>(client, handle.job_id);
    const result = SkillsProposeResult.parse(done.result);
    expect(result).toMatchObject({
      verdict: 'accepted',
      unlocked: true,
      round: 1,
      rounds_left: 2,
      job_id,
    });
    const [request] = runs.sent;
    expect(request?.instructions).toMatch(/reviewing seat/);
    expect(request?.instructions).toMatch(/prompt-injection-defense/);
    expect(request?.material.map((m) => m.name)).toEqual([
      'skill',
      'mistakes',
      'record',
      'tool_text',
      'existing_skills',
    ]);
    expect(request?.ref).toBe(`${job_id}-r1`);
    expect(request?.output_schema).toHaveProperty('properties.verdict');
    // The record holds the session's calls and the exported timeline's edits.
    const record = request?.material.find((m) => m.name === 'record')?.text ?? '';
    expect(record).toMatch(/timeline\.create \| ok/);
    expect(request?.material.find((m) => m.name === 'tool_text')?.text).toMatch(
      /## timeline\.create/,
    );
    const kept = await env.runtime.ws.records.collection(SKILL_CONTRIBUTIONS).get(`${job_id}-r1`);
    expect(kept).toMatchObject({ slug: 'caption-pinning', owner, kind: 'technique' });
  });

  it('checks the format before a review, using no round', async () => {
    const runs = fakeRuns([]);
    env.runtime.agentRuns = runs;
    const client = await connect(env.runtime, owner);
    const job_id = await exported();
    const res = await call(client, 'skills.propose', propose(job_id, '# Just a heading'));
    expect(res.isError).toBe(true);
    expect(res.structured.code).toBe('bad_request');
    expect(runs.sent).toHaveLength(0);
    expect(await env.runtime.ws.records.collection(SKILL_ROUNDS, { owner }).get(job_id)).toBe(
      undefined,
    );
  });

  it('stops at three reviews a video, whatever the verdicts', async () => {
    const runs = fakeRuns(['fixable', 'fixable', 'fixable', 'accepted']);
    env.runtime.agentRuns = runs;
    const client = await connect(env.runtime, owner);
    const job_id = await exported();
    for (const round of [1, 2, 3]) {
      const handle = await ok<{ job_id: string }>(client, 'skills.propose', propose(job_id));
      const result = SkillsProposeResult.parse(
        (await settled<{ result: unknown }>(client, handle.job_id)).result,
      );
      expect(result).toMatchObject({ verdict: 'fixable', round, rounds_left: 3 - round });
    }
    // The third review saw the two before it.
    expect(runs.sent[2]?.material.map((m) => m.name)).toContain('previous_rounds');
    const fourth = await call(client, 'skills.propose', propose(job_id));
    expect(fourth.isError).toBe(true);
    expect(fourth.structured.code).toBe('limit_exceeded');
    expect(runs.sent).toHaveLength(3);
  });

  it('gives a round back when the reviewer could not be reached', async () => {
    const runs = fakeRuns(['accepted']);
    env.runtime.agentRuns = {
      ...runs,
      start: async () => {
        throw new Error('connection refused');
      },
    };
    const client = await connect(env.runtime, owner);
    const job_id = await exported();
    const handle = await ok<{ job_id: string }>(client, 'skills.propose', propose(job_id));
    await settled(client, handle.job_id);
    const counts = await env.runtime.ws.records.collection(SKILL_ROUNDS, { owner }).get(job_id);
    expect(counts?.rounds).toBe(0);
  });

  it('answers service_unavailable where nothing reviews skills', async () => {
    const client = await connect(env.runtime, owner);
    const res = await call(client, 'skills.propose', propose(await exported()));
    expect(res.structured.code).toBe('service_unavailable');
  });

  it("refuses a job that is not the account's finished export", async () => {
    env.runtime.agentRuns = fakeRuns(['accepted']);
    const client = await connect(env.runtime, 'someone-else');
    const res = await call(client, 'skills.propose', propose(await exported()));
    expect(res.structured.code).toBe('not_found');
  });
});
