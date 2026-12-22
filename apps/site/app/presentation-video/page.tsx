import type { Metadata } from 'next';
import { AgentBlock } from '../agents/block.tsx';
import { AskLinks } from '../ask-agent.tsx';
import { TryKazi } from '../kazi.tsx';
import { Breadcrumbs, Footer, JsonLd, Nav } from '../shell.tsx';
import { ASKS, DESCRIPTION, FAQS, QUESTIONS, STEPS, TITLE } from './copy.ts';

// /presentation-video: one way to use Share for discussion, told as a student's story. They make
// a presentation video with their AI, send it to their class with the documents behind it, and
// everyone watches, reads and talks it through in Kazi. The dialog leads (a real screenshot),
// then the steps, the requests to open in ChatGPT or Claude, and the questions people ask.

export const metadata: Metadata = {
  title: `${TITLE} | cuttingfloor`,
  description: DESCRIPTION,
  alternates: {
    canonical: '/presentation-video',
    types: { 'text/markdown': '/presentation-video.md' },
  },
  openGraph: {
    type: 'website',
    url: '/presentation-video',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/demo/share/share-dialog.png'],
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

export default function PresentationVideo() {
  return (
    <>
      <JsonLd data={faq} />
      <Nav />
      <main className="frame wt">
        <section className="cell wt-head marks">
          <span className="mark-b" />
          <Breadcrumbs trail={[{ name: 'Presentation videos', href: '/presentation-video' }]} />
          <div className="share-hero">
            <div className="spot-hero">
              <span className="label">Presentation videos · share for discussion</span>
              <h1 className="display">Present it once. Talk it through all week.</h1>
              <p className="lede">
                Turn your thesis, a reading or your project into a short video with your AI, then
                send it to your class with the documents behind it. Everyone lands in Kazi: they
                watch it, open your files, ask Kazi what they didn’t follow and tell you what they
                think.
              </p>
            </div>
            <figure className="share-shot">
              <img
                src="/demo/share/share-dialog.png"
                alt="The Share for discussion dialog: four classmates’ emails, a thesis draft, slides and a reading attached, and a message asking where the argument loses them."
                width={494}
                height={516}
              />
              <figcaption>
                Share for discussion, under every video you make: who to send it to, the documents,
                and what you want them to think about.
              </figcaption>
            </figure>
          </div>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">How it goes</span>
            <div>
              <h2 className="display">From your notes to a class discussion.</h2>
            </div>
          </div>
          <ol className="spot-steps share-steps">
            {STEPS.map((s) => (
              <li key={s.what}>
                <b>{s.what}</b>
                <span>{s.how}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">In Kazi</span>
            <div>
              <h2 className="display">Your class asks Kazi, then asks you better questions.</h2>
              <p className="lede">
                “Ask Kazi about this” gives each person a Kazi chat of their own with your video and
                what you attached, so anyone can catch up on their own time. Things people ask:
              </p>
            </div>
          </div>
          <ul className="sfx-asks">
            {QUESTIONS.map((q) => (
              <li key={q}>
                <p>“{q}”</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">Make yours</span>
            <div>
              <h2 className="display">Ask your AI to…</h2>
              <p className="lede">
                Each one opens a new chat with the request typed in. Your AI needs cuttingfloor
                connected once (<a href="/connect">a minute to set up</a>); if it isn’t yet, it
                tells you how. In Kazi it’s already there.
              </p>
            </div>
          </div>
          <ul className="sfx-asks">
            {ASKS.map((ask, i) => (
              <li key={ask}>
                <p>
                  “{ask.replace(/^With cuttingfloor, /, '').replace(/^./, (c) => c.toUpperCase())}”
                </p>
                <AskLinks ask={ask} from={`presentation-video ${i + 1}`} />
              </li>
            ))}
          </ul>
          <TryKazi place="home" label="Make it in Kazi, free" />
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
