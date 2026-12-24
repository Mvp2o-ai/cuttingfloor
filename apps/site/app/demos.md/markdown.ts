import {
  DEMOS,
  type DemoAnswer,
  type DemoShare,
  type DemoVideo,
  demo,
  finished,
  length,
  lengths,
} from '../../content/demos.ts';
import { FIXES, fixPath } from '../../content/fixes.ts';
import { guide, guidePath } from '../../content/guides.ts';
import { skill } from '../../content/skills.ts';
import { kaziUrl } from '../kazi.tsx';
import { abs, doc, list, pageLink } from '../lib/markdown.ts';
import { ROUTES } from '../routes.ts';

const KAZI_DEMO = kaziUrl('demos');

// /demos and each /demos/<slug> as Markdown, from the demo data the pages render.

const updated = (path: string) => ROUTES.find((r) => r.path === path)?.updated;
const video = (v: DemoVideo) =>
  `[${v.label}](${abs(v.src)})${v.captions ? ` · [captions](${abs(v.captions)})` : ''}`;

export function markdown(): string {
  return doc({
    path: '/demos',
    title: 'Demos: watch your agent edit',
    summary:
      'Each demo is a real clip edited by a creator’s own agent with cuttingfloor connected: what they asked for, every step the agent took, and the video before and after.',
    updated: updated('/demos'),
    body: `## Live demo\n\nOne click opens Kazi in your browser, free, with no sign-up and nothing to install: ${KAZI_DEMO}. Kazi takes the last minute of Big Buck Bunny, gives it a happier ending with an animation over the final scene on cuttingfloor, and plays the finished video in the chat, each step shown as it runs. Then it asks for an email to keep the chat and edit your own footage. [The end of a real run](${abs('/demo/live/ending.mp4')}) (Big Buck Bunny © Blender Foundation, CC BY 3.0).\n\n## Demos\n\n${list(
      DEMOS.map(
        (d) =>
          `${pageLink(d.title, `/demos/${d.slug}`)}: ${d.description} (${d.agent}, ${lengths(d)})`,
      ),
    )}`,
  });
}

export function demoMarkdown(slug: string): string | undefined {
  const d = demo(slug);
  if (!d) return undefined;
  const s = d.skill ? skill(d.skill) : undefined;
  const g = d.guide ? guide('en', d.guide) : undefined;
  const f = d.fix ? FIXES.find((x) => x.id === d.fix) : undefined;
  const v = finished(d);
  const cuts = d.transcript.filter((w) => w.cut !== undefined).length;
  const turns = d.turns.map((t, i) =>
    [
      `### Turn ${i + 1}`,
      `**You:** ${t.prompt}`,
      `**${d.agent}:** ${t.reply}`,
      'Tool calls:',
      t.calls.map((c, j) => `${j + 1}. \`${c.fn}\`: ${c.note}`).join('\n'),
      `**${d.agent}:** ${t.done}`,
      `Result: ${video(t.video)}`,
    ].join('\n\n'),
  );
  return doc({
    path: `/demos/${d.slug}`,
    title: d.title,
    summary: d.description,
    updated: d.uploaded,
    body: [
      `Agent: ${d.agent}, with cuttingfloor connected. Length: ${lengths(d)}.`,
      `## Before\n\nThe clip as it came in (${length(d.raw)}): ${video(d.raw)}`,
      `### ${cuts ? 'What needs to go' : 'What it says'}`,
      cuts ? `Struck through: ${cuts} ${cuts === 1 ? 'thing' : 'things'} the agent cuts.` : '',
      list(d.transcript.map((w) => (w.cut === undefined ? w.text : `~~${w.text}~~`))),
      `## The edit, in ${d.agent}`,
      ...turns,
      `## After\n\nReady to post (${lengths(d)}): ${video(v)}`,
      `### What the agent did\n\n${d.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}`,
      d.moments?.length
        ? `### Moments\n\n${list(d.moments.map((m) => `${m.start}s–${m.end}s: ${m.name}`))}`
        : '',
      d.extra?.length
        ? `### Other versions\n\n${list(d.extra.map((x) => `${x.caption}: ${video(x)}`))}`
        : '',
      d.share ? shareMarkdown(d.share) : '',
      s ? `The skill it followed: ${pageLink(s.title, `/skills/${s.slug}`)}` : '',
      g ? `The guide: ${pageLink(g.title, guidePath(g))}` : '',
      f ? `The question it answers: ${pageLink(f.problem, fixPath(f))}` : '',
      `## More demos\n\n${list(
        DEMOS.filter((o) => o !== d).map((o) => pageLink(o.title, `/demos/${o.slug}`)),
      )}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });
}

/** The share act: the steps, then each question a recipient asked and Kazi's real answer. */
function shareMarkdown(x: DemoShare): string {
  const block = (b: DemoAnswer) =>
    'table' in b
      ? b.table
          .map(
            (r, i) =>
              `| ${r.join(' | ')} |${i === 0 ? `\n|${r.map(() => ' --- |').join('')}` : ''}`,
          )
          .join('\n')
      : 'quote' in b
        ? `> ${b.quote}`
        : [b.lead && `**${b.lead}**`, b.text].filter(Boolean).join(' ');
  return [
    `## Share it\n\n${x.lede}`,
    x.steps.map((st, i) => `${i + 1}. **${st.title}.** ${st.line}`).join('\n'),
    ...x.qa.map(
      (q) => `### ${q.question}\n\nKazi: ${q.read}.\n\n${q.answer.map(block).join('\n\n')}`,
    ),
    x.note,
  ].join('\n\n');
}
