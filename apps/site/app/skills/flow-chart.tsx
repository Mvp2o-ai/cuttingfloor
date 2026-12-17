import type { Skill } from '../../content/skills.ts';
import { type Flow, skillFlow } from './flow.ts';

// A skill drawn as a flow, Sankey style: the request comes in at the top, the steps run down the
// middle in order on a river that ends in the finished work, the skills they lean on stream in
// from the left and the tools they call stream out to the right, every band carrying a slow
// current. Drawn on the server as plain SVG; the motion is CSS, and holds still under reduced motion.

const W = 1000;
const ROW = 80;
const BOX_H = 52;
const TOP = 96;
const STEP_X = 350;
const STEP_W = 300;
const SIDE_W = 200;
const NODE_H = 34;
const GAP = 14;
const LANES = ['--f-media', '--f-transition', '--f-render', '--f-caption', '--f-qa', '--f-create'];

type Node = { id: string; y: number; h: number };

/** Side nodes near the steps they touch, pushed apart so none overlap, kept inside the chart. */
function place(ids: string[], want: (id: string) => number, top: number, bottom: number) {
  const nodes: Node[] = ids
    .map((id) => ({ id, y: want(id) - NODE_H / 2, h: NODE_H }))
    .sort((a, b) => a.y - b.y);
  nodes.forEach((n, i) => {
    n.y = Math.max(n.y, i ? (nodes[i - 1] as Node).y + NODE_H + GAP : top);
  });
  const over = (nodes.at(-1)?.y ?? 0) + NODE_H - bottom;
  if (over > 0) for (const n of nodes) n.y -= over;
  nodes.forEach((n, i) => {
    n.y = Math.max(n.y, i ? (nodes[i - 1] as Node).y + NODE_H + GAP : top);
  });
  return new Map(nodes.map((n) => [n.id, n]));
}

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const mid = (x1 + x2) / 2;
  return `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`;
};

/** Words wrapped to lines of about `max` characters, at most two. */
function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (line && (line + w).length > max) {
      out.push(line.trim());
      line = '';
    }
    line += `${w} `;
  }
  if (line.trim()) out.push(line.trim());
  return out.length > 2 ? [out[0] as string, `${(out[1] as string).replace(/[…,]$/, '')}…`] : out;
}

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);

export function FlowChart({ skill, all }: { skill: Skill; all: readonly Skill[] }) {
  const flow: Flow = skillFlow(skill, all);
  if (flow.steps.length < 2) return null;
  const titles = new Map(all.map((s) => [s.slug, s.title]));
  const rows = flow.steps.length;
  const stepY = (i: number) => TOP + i * ROW + ROW / 2;
  const endY = stepY(rows - 1) + ROW;
  const sides = Math.max(flow.skills.length, flow.tools.length) * (NODE_H + GAP) + TOP;
  const height = Math.max(endY + 40, sides + 40);
  const near = (key: 'skills' | 'tools') => (id: string) => {
    const ys = flow.steps.flatMap((s, i) => (s[key].includes(id) ? [stepY(i)] : []));
    return ys.reduce((a, b) => a + b, 0) / ys.length;
  };
  const left = place(flow.skills, near('skills'), TOP - 10, height - 20);
  const right = place(flow.tools, near('tools'), TOP - 10, height - 20);
  const lane = (slug: string) => `var(${LANES[flow.skills.indexOf(slug) % LANES.length]})`;
  const spineX = STEP_X + STEP_W / 2;
  const startY = TOP - 40;
  const cycle = (rows + 1) * 0.9;
  // Where a band meets a node, spread over its height so the bands fan out like a Sankey's.
  const fan = (node: Node, k: number, of: number) => node.y + ((k + 1) * node.h) / (of + 1);
  const at = (i: number, k: number, of: number) => stepY(i) + (k - (of - 1) / 2) * 9;
  const runs = (d: string, delay: number) => (
    <>
      <path className="flow-band" d={d} />
      <path className="flow-run" d={d} style={{ animationDelay: `${delay}s` }} />
    </>
  );

  return (
    <figure className="flow">
      <div className="flow-scroll">
        <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-labelledby={`flow-${skill.slug}`}>
          <title id={`flow-${skill.slug}`}>
            {`How ${skill.title} flows: ${flow.steps.map((s) => `${s.n}. ${s.label}`).join(' ')}`}
          </title>
          <defs>
            <linearGradient
              id="flow-river"
              gradientUnits="userSpaceOnUse"
              x1={0}
              y1={startY}
              x2={0}
              y2={endY}
            >
              <stop offset="0" stopColor="var(--key)" stopOpacity="0.3" />
              <stop offset="1" stopColor="var(--key)" stopOpacity="0.08" />
            </linearGradient>
          </defs>

          <text x={0} y={20} className="flow-head">
            {flow.skills.length ? 'Builds on' : ''}
          </text>
          <text x={spineX} y={20} className="flow-head" textAnchor="middle">
            Steps, in order
          </text>
          <text x={W} y={20} className="flow-head" textAnchor="end">
            {flow.tools.length ? 'Tools it calls' : ''}
          </text>

          {/* The river: from the request, through every step, to the finished work. */}
          <path
            className="flow-river"
            d={`M${spineX},${startY} L${spineX},${endY}`}
            stroke="url(#flow-river)"
          />
          <path className="flow-run flow-run-river" d={`M${spineX},${startY} L${spineX},${endY}`} />

          {flow.skills.map((slug) => {
            const node = left.get(slug) as Node;
            const into = flow.steps.flatMap((s, i) => (s.skills.includes(slug) ? [i] : []));
            return into.map((i, k) => {
              const step = flow.steps[i];
              const d = curve(
                SIDE_W,
                fan(node, k, into.length),
                STEP_X,
                at(i, step?.skills.indexOf(slug) ?? 0, step?.skills.length ?? 1),
              );
              return (
                <g key={`${slug}-${i}`} style={{ color: lane(slug) }}>
                  {runs(d, -k * 0.5)}
                </g>
              );
            });
          })}

          {flow.tools.map((tool) => {
            const node = right.get(tool) as Node;
            const from = flow.steps.flatMap((s, i) => (s.tools.includes(tool) ? [i] : []));
            return from.map((i, k) => {
              const step = flow.steps[i];
              const d = curve(
                STEP_X + STEP_W,
                at(i, step?.tools.indexOf(tool) ?? 0, step?.tools.length ?? 1),
                W - SIDE_W,
                fan(node, k, from.length),
              );
              return (
                <g key={`${tool}-${i}`} className="fam" data-family={tool.split('.')[0]}>
                  {runs(d, -k * 0.5)}
                </g>
              );
            });
          })}

          <g className="flow-end">
            <rect x={spineX - 80} y={startY - 18} width={160} height={36} rx={18} />
            <text x={spineX} y={startY + 5} textAnchor="middle">
              Your request
            </text>
          </g>

          {flow.steps.map((s, i) => {
            const lines = wrap(s.label, 30);
            const y = stepY(i);
            return (
              <g key={s.n} className="flow-step" style={{ animationDelay: `${i * 0.07}s` }}>
                <rect
                  x={STEP_X}
                  y={y - BOX_H / 2}
                  width={STEP_W}
                  height={BOX_H}
                  rx={6}
                  className="flow-box"
                  style={{ animationDuration: `${cycle}s`, animationDelay: `${(i + 1) * 0.9}s` }}
                />
                <text x={STEP_X + 16} y={y + 5} className="flow-n">
                  {String(s.n).padStart(2, '0')}
                </text>
                <text x={STEP_X + 50} y={y + (lines.length > 1 ? -4 : 5)} className="flow-label">
                  {lines.map((l, k) => (
                    <tspan key={l} x={STEP_X + 50} dy={k ? 19 : 0}>
                      {l}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}

          <g className="flow-end flow-done">
            <rect x={spineX - 90} y={endY - 18} width={180} height={36} rx={18} />
            <text x={spineX} y={endY + 5} textAnchor="middle">
              The finished work
            </text>
          </g>

          {flow.skills.map((slug) => {
            const n = left.get(slug) as Node;
            return (
              <a
                key={slug}
                href={`/skills/${slug}`}
                className="flow-side"
                style={{ color: lane(slug) }}
              >
                <rect x={0} y={n.y} width={SIDE_W} height={n.h} rx={n.h / 2} />
                <text x={16} y={n.y + n.h / 2 + 5}>
                  {short(titles.get(slug) ?? slug, 24)}
                </text>
              </a>
            );
          })}
          {flow.tools.map((tool) => {
            const n = right.get(tool) as Node;
            return (
              <g key={tool} className="flow-side flow-tool" data-family={tool.split('.')[0]}>
                <rect x={W - SIDE_W} y={n.y} width={SIDE_W} height={n.h} rx={5} />
                <text x={W - SIDE_W + 14} y={n.y + n.h / 2 + 5}>
                  {tool}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
