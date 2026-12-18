import type { Metadata } from 'next';
import { AgentBlock } from '../agents/block.tsx';
import { AskLinks } from '../ask-agent.tsx';
import { TryKazi } from '../kazi.tsx';
import { SITE_URL } from '../seo.ts';
import { Breadcrumbs, Footer, JsonLd, Nav } from '../shell.tsx';
import { DESCRIPTION, SPOTLIGHTS, type Spotlight, STEPS, TITLE } from './copy.ts';
import { Watch } from './watch.tsx';

// /spotlights: spotlight videos made with cuttingfloor and posted on YouTube. One prompt makes
// one (the make-a-spotlight skill does the rest): the lead video with its prompt to open in
// ChatGPT or Claude, the other two with theirs, then what the agent does with a prompt.

export const metadata: Metadata = {
  title: `${TITLE} | cuttingfloor`,
  description: DESCRIPTION,
  alternates: { canonical: '/spotlights', types: { 'text/markdown': '/spotlights.md' } },
  openGraph: {
    type: 'website',
    url: '/spotlights',
    title: TITLE,
    description: DESCRIPTION,
    images: [SPOTLIGHTS[0]?.poster ?? ''],
  },
};

const seconds = (length: string) => {
  const [m, s] = length.split(':').map(Number);
  return `PT${m}M${s}S`;
};

// Each video as Google reads it, so the spotlights can show up in video results.
const videos = SPOTLIGHTS.map((v) => ({
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: v.title,
  description: v.blurb,
  thumbnailUrl: [new URL(v.poster, SITE_URL).toString()],
  uploadDate: '2026-12-15T12:00:00+00:00',
  duration: seconds(v.length),
  embedUrl: `https://www.youtube.com/embed/${v.youtube}`,
  url: new URL('/spotlights', SITE_URL).toString(),
}));

function Prompt({ v, big }: { v: Spotlight; big?: boolean }) {
  return (
    <div className={`spot-prompt${big ? ' big' : ''}`}>
      <span className="spot-prompt-label">The prompt</span>
      <p>{v.prompt.replace(/^With cuttingfloor, m/, 'M')}</p>
      <AskLinks ask={v.prompt} from={`spotlight ${v.slug}`} />
    </div>
  );
}

export default function Spotlights() {
  const [lead, ...rest] = SPOTLIGHTS;
  if (!lead) return null;
  return (
    <>
      {videos.map((v) => (
        <JsonLd key={v.name} data={v} />
      ))}
      <Nav />
      <main className="frame wt">
        <section className="cell wt-head marks">
          <span className="mark-b" />
          <Breadcrumbs trail={[{ name: 'Spotlights', href: '/spotlights' }]} />
          <div className="spot-hero">
            <span className="label">Spotlights · made with AI</span>
            <h1 className="display">A whole spotlight. One prompt.</h1>
            <p className="lede">
              Name a player, an actor, anyone. Your AI researches their story, finds the footage,
              writes and voices the script, scores it and cuts it on cuttingfloor: a narrated story
              with their own words breaking through, ready for YouTube. These three are on YouTube
              now.
            </p>
          </div>

          <article className="spot-lead">
            <Watch id={lead.youtube} title={lead.title} poster={lead.poster} />
            <div className="spot-lead-copy">
              <span className="spot-kind">
                {lead.kind} · {lead.channel} · {lead.length}
              </span>
              <h2>{lead.title}</h2>
              <p>{lead.blurb}</p>
              <Prompt v={lead} big />
            </div>
          </article>
        </section>

        <section className="cell">
          <ol className="spot-more">
            {rest.map((v) => (
              <li key={v.slug}>
                <Watch id={v.youtube} title={v.title} poster={v.poster} />
                <span className="spot-kind">
                  {v.kind} · {v.channel} · {v.length}
                </span>
                <h2>{v.title}</h2>
                <p>{v.blurb}</p>
                <Prompt v={v} />
              </li>
            ))}
          </ol>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">From that one prompt</span>
            <div>
              <h2 className="display">Your agent does the rest.</h2>
              <p className="lede">
                Swap in anyone: a rookie’s first season, a coach’s last game, a tribute to an actor,
                your grandad’s life in old photos. Say how long and where it’s going, and the agent
                follows the <a href="/skills/make-a-spotlight">make-a-spotlight skill</a>:
              </p>
            </div>
          </div>
          <ol className="spot-steps">
            {STEPS.map((s) => (
              <li key={s.what}>
                <b>{s.what}</b>
                <span>{s.how}</span>
              </li>
            ))}
          </ol>
          <TryKazi place="demos" label="Try cuttingfloor live in Kazi, free" />
        </section>

        <AgentBlock />
        <Footer />
      </main>
    </>
  );
}
