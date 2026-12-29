import type { Metadata } from 'next';
import { AgentBlock } from '../agents/block.tsx';
import { AskLinks } from '../ask-agent.tsx';
import { kaziUrl } from '../kazi.tsx';
import { Breadcrumbs, Footer, JsonLd, Nav } from '../shell.tsx';
import { AFTER, ASKS, BEFORE, DEMO, DESCRIPTION, FACTS, FAQS, STEPS, TITLE } from './copy.ts';

// /motion-graphics: the way in for turning a script, a slide or a talk into a motion graphics
// explainer. The live demo in Kazi leads, with the explainer demo's result to watch; then the
// before, requests to open in ChatGPT or Claude, and the questions people ask.

export const metadata: Metadata = {
  title: `${TITLE} | cuttingfloor`,
  description: DESCRIPTION,
  alternates: { canonical: '/motion-graphics', types: { 'text/markdown': '/motion-graphics.md' } },
  openGraph: {
    type: 'website',
    url: '/motion-graphics',
    title: TITLE,
    description: DESCRIPTION,
    images: [AFTER.poster],
  },
};

const faq = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQS.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a },
  })),
};

export default function MotionGraphics() {
  return (
    <>
      <JsonLd data={faq} />
      <Nav />
      <main className="frame wt">
        <section className="cell wt-head marks">
          <span className="mark-b" />
          <Breadcrumbs trail={[{ name: 'Motion graphics', href: '/motion-graphics' }]} />
          <div className="live">
            <div className="live-copy">
              <span className="label">Motion graphics · free to make</span>
              <h1 className="display">Turn a script into motion graphics.</h1>
              <p className="lede">
                Give your AI a script, a slide or a recording of your talk. It tightens the words,
                reads them in a natural voice and animates every point as it is said: things arrive
                on their word, numbers count up, the camera moves, a whoosh lands on each hit.
              </p>
              <ul className="live-facts">
                {FACTS.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <a
                className="live-go"
                href={kaziUrl('motion-graphics', '/motion-graphics')}
                rel="noopener"
                data-track="Live demo: motion graphics"
              >
                Watch Kazi do it, live <span aria-hidden="true">→</span>
              </a>
              <p className="live-after">
                One click opens Kazi in your browser, free, with no sign-up. Then sign up free to
                animate your own script.
              </p>
            </div>
            <figure className="live-screen">
              <div className="live-bar" aria-hidden="true">
                <span />
                <span />
                <span />
                <b translate="no" className="kazi-word">
                  Kazi
                </b>
              </div>
              <video
                src={AFTER.src}
                poster={AFTER.poster}
                width={960}
                height={540}
                className="wide"
                controls
                playsInline
                preload="metadata"
              >
                <track kind="captions" src={AFTER.captions} srcLang="en" label="English" default />
              </video>
              <ol className="live-steps sfx-steps">
                {STEPS.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <figcaption>
                {AFTER.label}, every frame rendered on cuttingfloor.{' '}
                <a href={BEFORE.src}>{BEFORE.label}</a>. <a href={DEMO}>Every step and tool call</a>
                .
              </figcaption>
            </figure>
          </div>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">Already use ChatGPT or Claude?</span>
            <div>
              <h2 className="display">Ask your AI to…</h2>
              <p className="lede">
                Each one opens a new chat with the request typed in. Your AI needs cuttingfloor
                connected once (<a href="/connect">a minute to set up</a>); if it isn’t yet, it
                tells you how. Then send it your script or slides.
              </p>
            </div>
          </div>
          <ul className="sfx-asks">
            {ASKS.map((ask, i) => (
              <li key={ask}>
                <p>
                  “{ask.replace(/^With cuttingfloor, /, '').replace(/^./, (c) => c.toUpperCase())}”
                </p>
                <AskLinks ask={ask} from={`motion-graphics ${i + 1}`} />
              </li>
            ))}
          </ul>
          <p className="live-after">
            Presenting a thesis or a talk?{' '}
            <a href="/guides/turn-your-thesis-into-a-video">
              Turn your slides and recording into a narrated video
            </a>
            . Want sound on every hit? <a href="/sound-effects">Add sound effects</a>.
          </p>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">Questions</span>
            <h2 className="display">Asked.</h2>
          </div>
          <div className="faq">
            {FAQS.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <AgentBlock />
        <Footer />
      </main>
    </>
  );
}
