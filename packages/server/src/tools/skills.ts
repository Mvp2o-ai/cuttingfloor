import {
  CfError,
  SKILL_LIMITS,
  SkillReview,
  SkillsGetInput,
  SkillsGetResult,
  SkillsProposeInput,
  SkillsProposeResult,
  SkillsSearchInput,
  SkillsSearchResult,
  withJob,
} from '@cuttingfloor/schema';
import { findSkill, parseSkill, skills } from '@cuttingfloor/skills';
import { guard, jobReply, ok } from '../result.ts';
import {
  AgentRunnerFailed,
  type Contribution,
  REVIEW_BRIEF,
  REVIEW_SCHEMA,
  type RoundEntry,
  reviewMaterial,
  SKILL_CONTRIBUTIONS,
  SKILL_ROUNDS,
} from '../skill-review/review.ts';
import type { ServerDeps, ToolDef, ToolHost } from '../tool-set.ts';

// skills.search and skills.get: how to compose the tools for a common job, written down once
// (skills/*.md). Not editing primitives; discovery of how to use them (AGENTS.md).

/** The skill for checking an edit against the user's request; results met before delivery name it. */
export const QA_SKILL = 'how-to-qa-a-video-or-image-edit-before-delivery';

export const QA_SKILL_NOTE = `Before it goes to the user, check it against their request with the QA skill: skills.get {slug: "${QA_SKILL}"}.`;

/**
 * Every skill, ranked by fit to a request (in English), best first. Whether one fits is the
 * reader's judgment, from the descriptions: no score decides it.
 */
export async function rankedSkills(
  query: string,
): Promise<Array<{ slug: string; name: string; description: string }>> {
  const { index } = await skills();
  const ranked = (await index.search(query, index.list().length)).map((m) => ({
    slug: m.slug,
    name: m.name,
    description: m.description,
  }));
  // Keywords alone (no model) leave out skills sharing no word; they follow, by name.
  return [...ranked, ...index.list().filter((s) => !ranked.some((m) => m.slug === s.slug))];
}

export function registerSkillTools(
  server: ToolHost,
  deps?: ServerDeps,
  /** Every tool this caller has, read when a review runs: their descriptions are its evidence. */
  toolList: () => ToolDef[] = () => [],
): void {
  // Start loading now, so the first search does not wait for the model. A broken library
  // surfaces as the tools' error, not as an unhandled rejection.
  skills().catch(() => undefined);

  server.registerTool(
    'skills.search',
    {
      title: 'Find a skill',
      description:
        "Find step-by-step instructions for a common job, written for you to follow with these tools: cutting the pauses, ums and restarts out of a talking video, for one. Search in English, close to the user's words: every skill comes back ranked by fit, best first, a page at a time; with no query, in name order. Choose by description, read one with skills.get, then follow its Steps.",
      inputSchema: SkillsSearchInput,
      outputSchema: SkillsSearchResult,
      annotations: {
        title: 'Find a skill',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    guard(async (args) => {
      const { index } = await skills();
      const answer = args.query ? await rankedSkills(args.query) : index.list();
      const next = args.offset + args.limit;
      return ok({
        matched: Boolean(args.query),
        skills: answer.slice(args.offset, next),
        total: answer.length,
        next_offset: next < answer.length ? next : null,
      });
    }),
  );

  server.registerTool(
    'skills.get',
    {
      title: 'Read a skill',
      description:
        'The whole skill as Markdown: when to use it, what it needs, numbered Steps naming the tools to call, a decision table and the rules to keep. Follow the Steps in order.',
      inputSchema: SkillsGetInput,
      outputSchema: SkillsGetResult,
      annotations: {
        title: 'Read a skill',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    guard(async (args) => {
      const { library } = await skills();
      const s = findSkill(library.skills, args.slug);
      return ok({
        slug: s.slug,
        name: s.name,
        description: s.description,
        version: s.version,
        author: s.author,
        author_url: s.authorUrl,
        related: s.related,
        markdown: s.markdown,
      });
    }),
  );

  if (!deps) return;
  const rt = deps.runtime;
  /** How often the bar moves while the reviewer reads. */
  const REVIEW_TICK_MS = 5000;
  /** The pace the review's bar eases at while the reviewer reads (its expected length). */
  const REVIEW_EASE_MS = 45_000;
  const rounds = SKILL_LIMITS.proposeRounds;

  server.registerTool(
    'skills.propose',
    {
      title: 'Offer a skill',
      description: [
        `Offers a skill learned while making a watermarked video, in exchange for its watermark: what the next agent needs to make this kind of video well the first time, the taste (what a good one includes, what the user had to ask for) or the method (what you got wrong and what got it right). A reviewer reads it against this account's record of the calls and the skills there are: accepted removes the video's watermark at no credits and adds the skill to the library, credited to the user; fixable lists what to change before you send it again; rejected says why. ${rounds} reviews per video.`,
        'What is accepted: taste or a method this session shows (what the user asked you to add or change, errors, retries, redone work) that a capable agent asked only for the job would leave out; true of any content of its kind (no subject, people, brand or words of this video); one craft named by its term (narrated-presentation, kinetic-typography, not my-thesis-video); steps saying what to do; or a tool description that misled you, said as what it should say; or a missing step or piece of taste in an existing skill (skills.search). Long-running: a task, or a job_id for job.get.',
      ].join(' '),
      inputSchema: SkillsProposeInput,
      outputSchema: withJob(SkillsProposeResult),
      annotations: {
        title: 'Offer a skill',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    guard(async (args) => {
      const owner = deps.owner();
      const runs = rt.agentRuns;
      if (!runs) {
        throw new CfError('service_unavailable', 'Skills are not reviewed on this server', {
          hint: 'The hosted service at cuttingfloor.ai reviews skills offered for a video',
        });
      }
      const exportJob = await rt.jobs.store.get(args.job_id, owner);
      if (!exportJob || exportJob.tool !== 'export.video' || exportJob.status !== 'completed') {
        throw new CfError(
          'not_found',
          `${args.job_id} is not a finished export.video job of this account`,
          {
            hint: "Use the job_id of the video's export.video",
          },
        );
      }
      const slug = /^name:\s*(\S+)\s*$/m.exec(args.skill)?.[1] ?? '';
      try {
        parseSkill(args.skill, slug);
      } catch (error) {
        // The format is checked here, before a review: a draft that doesn't parse uses no round.
        throw new CfError(
          'bad_request',
          `The skill is not in the skills format: ${(error as Error).message}`,
          {
            hint: 'Fix each point and send it again; skills.get shows a skill in the format',
          },
        );
      }
      const counts = rt.ws.records.collection(SKILL_ROUNDS, { owner });
      await counts.insertOnce(args.job_id, { rounds: 0, reviews: [] });
      // A round is taken before the review starts, compare-and-set, so calls at once can't pass the cap.
      let round = 0;
      for (;;) {
        const now = (await counts.get(args.job_id)) ?? { rounds: 0, reviews: [] };
        if (now.rounds >= rounds) {
          throw new CfError('limit_exceeded', `This video has had its ${rounds} skill reviews`, {
            hint: 'Its watermark comes off with credits now: export.release, after telling the user the price',
            detail: { rounds },
          });
        }
        if (
          await counts.compareAndSet(
            args.job_id,
            { rounds: now.rounds },
            { rounds: now.rounds + 1 },
          )
        ) {
          round = now.rounds + 1;
          break;
        }
      }
      const previous = (await counts.get(args.job_id))?.reviews ?? [];
      const job = await rt.jobs.store.create({
        owner,
        tool: 'skills.propose',
        meta: { export_job: args.job_id },
        statusMessage: 'Sending the skill for review',
      });
      // A round is given back only when the runner failed on its own account (unreachable, out
      // of time, lost): an answer that doesn't fit counts, so nothing in a draft wins more rounds.
      let unreached = false;
      const reviewed = async ({
        signal,
        progress,
      }: {
        signal: AbortSignal;
        progress: (fraction: number, message: string) => void;
      }) => {
        // The stages are this server's own steps, told through the job (a task, job.get, the
        // player): nothing depends on the reviewer's runtime to report them.
        progress(0.05, 'Reading what was recorded while this video was made');
        const material = await reviewMaterial({
          runtime: rt,
          owner,
          exportJob,
          skill: args.skill,
          mistakes: args.mistakes,
          rating: args.rating,
          tools: toolList(),
          previous,
        });
        progress(0.25, 'Sent to the reviewer with the record and the closest skills');
        // How long a review takes isn't known ahead: the bar eases toward the end as time passes.
        const sent = Date.now();
        const ticker = setInterval(() => {
          const f = 1 - Math.exp(-(Date.now() - sent) / REVIEW_EASE_MS);
          progress(0.3 + 0.6 * f, 'The reviewer is reading the skill against the record');
        }, REVIEW_TICK_MS);
        let answer: unknown;
        try {
          answer = await runs.run(
            {
              prompt: REVIEW_BRIEF,
              material,
              schema: REVIEW_SCHEMA,
              // One ref per offer: a round given back and tried again is a fresh review.
              ref: job.id,
            },
            signal,
          );
        } catch (error) {
          unreached = error instanceof AgentRunnerFailed;
          throw new CfError(
            'service_unavailable',
            `The review did not finish: ${(error as Error).message}`,
            {
              hint: unreached
                ? "The reviewer failed on its side, so this didn't count as one of the video's reviews; send it again"
                : "It counted as one of the video's reviews; send it again while it has reviews left",
            },
          );
        } finally {
          clearInterval(ticker);
        }
        progress(0.95, 'Recording the verdict');
        const parsed = SkillReview.safeParse(answer);
        if (!parsed.success) {
          throw new CfError('service_unavailable', 'The reviewer gave no verdict', {
            hint: "It counted as one of the video's reviews; send it again while it has reviews left",
          });
        }
        return parsed.data;
      };
      rt.jobs.start(
        job,
        async ({ signal, progress }) => {
          const review = await reviewed({ signal, progress }).catch(async (error) => {
            if (unreached) await counts.update(args.job_id, { inc: { rounds: -1 } });
            throw error;
          });
          const entry: RoundEntry = {
            round,
            at: new Date().toISOString(),
            slug,
            verdict: review.verdict,
            kind: review.kind,
            reasons: review.reasons,
            fixes: review.fixes,
          };
          await counts.update(args.job_id, { set: { reviews: [...previous, entry] } });
          let unlocked = false;
          if (review.verdict === 'accepted') {
            if (rt.gate) await rt.gate.release(owner, { job_id: args.job_id }, 'skill');
            unlocked = true;
            await rt.ws.records.collection(SKILL_CONTRIBUTIONS).put(`${args.job_id}-r${round}`, {
              slug,
              owner,
              job_id: args.job_id,
              kind: review.kind,
              amends: review.amends,
              markdown: args.skill,
              reasons: review.reasons,
              accepted_at: entry.at,
            } satisfies Contribution);
          }
          return ok({
            ...review,
            job_id: args.job_id,
            round,
            rounds_left: rounds - round,
            unlocked,
          }) as never;
        },
        { lane: 'remote', stallMs: 15 * 60_000 },
      );
      return jobReply(job);
    }),
  );
}
