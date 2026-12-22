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
              <h1 className="display">Present it once. Answer questions all week.</h1>
              <p className="lede">
                Make a short video of your presentation with your AI. Send it to your class with
                your supporting documents. They watch it on Kazi and ask questions. Kazi knows your
                topic from your documents, so it can answer them.
              </p>
            </div>
            <figure className="share-shot">
              <img
                src="/demo/share/share-dialog.png"
                alt="The Share for discussion dialog: four classmates’ emails, a thesis draft, slides and a reading as supporting documents, a message, and the Show me and Send buttons."
                width={494}
                height={584}
              />
              <figcaption>
                Share for discussion is under every video you make. Add the people, your supporting
                documents and a message. Press Show me to check it first.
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
              <h2 className="display">Your class asks Kazi. Then they ask you better questions.</h2>
              <p className="lede">
                Each person can open their own chat with Kazi. It has your video and your documents.
                They can ask at any time. Here are some questions people ask:
              </p>
            </div>
          </div>
          <div className="share-kazi">
            <figure className="share-still">
              <img
                src="/demo/share/recipient-view.jpg"
                alt="The video's page on Kazi: the video plays on the left. On the right is the discussion, with the message, the supporting document thesis-chapter-2.pdf and a reply box. Ask Kazi about this is at the top."
                width={1040}
                height={440}
                loading="lazy"
              />
              <figcaption>
                What a classmate sees: your video, your message, your supporting documents and a
                reply box. Email addresses are blurred here.
              </figcaption>
            </figure>
            <figure className="share-still">
              <img
                src="/demo/share/ask-kazi-pdf.jpg"
                alt="A classmate's Kazi chat with the thesis PDF open beside it. Kazi answers how the sidewalks were measured, from the PDF: 40 sites, 3 pm on clear days in July 2025, surface temperature only."
                width={1014}
                height={900}
                loading="lazy"
              />
              <figcaption>
                Ask Kazi about this. The classmate asked how the study was measured. Kazi answered
                from the thesis chapter: 4.2 °C cooler under trees, 40 sites, 3 pm in July.
              </figcaption>
            </figure>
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
                Each one opens a new chat with the request already typed. Your AI needs cuttingfloor
                connected once. <a href="/connect">It takes a minute.</a> If it is not connected,
                your AI tells you how. Kazi already has it.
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
