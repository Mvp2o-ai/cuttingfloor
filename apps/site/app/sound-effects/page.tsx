import type { Metadata } from 'next';
import { AgentBlock } from '../agents/block.tsx';
import { AskLinks } from '../ask-agent.tsx';
import { kaziUrl } from '../kazi.tsx';
import { type Sound, soundsBase } from '../lib/sounds.ts';
import { Breadcrumbs, Footer, Nav } from '../shell.tsx';
import { AFTER, ASKS, BEFORE, DEMO_SOUNDS, DESCRIPTION, STEPS, TITLE } from './copy.ts';
import { PlaySounds } from './play.tsx';

// /sound-effects: the way in for adding sound effects to a video. The live demo in Kazi leads (a
// silent Big Buck Bunny scene given its sounds, no sign-up), with the result made on cuttingfloor
// to hear; then requests to open in ChatGPT or Claude, the demo's sounds to play here, and the
// community sounds anyone shares.

export const revalidate = 3600;

export const metadata: Metadata = {
  title: `${TITLE}: free sound effects for your edits | cuttingfloor`,
  description: DESCRIPTION,
  alternates: { canonical: '/sound-effects', types: { 'text/markdown': '/sound-effects.md' } },
  openGraph: {
    type: 'website',
    url: '/sound-effects',
    title: TITLE,
    description: DESCRIPTION,
    images: [BEFORE.poster],
  },
};

/** The demo's sounds from the library, in the order listed; none when the server can't say. */
async function demoSounds(): Promise<Sound[]> {
  const ids = Object.keys(DEMO_SOUNDS);
  try {
    const q = new URLSearchParams(ids.map((id) => ['sound_ids', id]));
    const res = await fetch(`${soundsBase()}/sounds?${q}`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return ((await res.json()) as { sounds: Sound[] }).sounds;
  } catch {
    return [];
  }
}

export default async function SoundEffects() {
  const sounds = await demoSounds();
  return (
    <>
      <Nav />
      <main className="frame wt">
        <section className="cell wt-head marks">
          <span className="mark-b" />
          <Breadcrumbs trail={[{ name: 'Sound effects', href: '/sound-effects' }]} />
          <div className="live">
            <div className="live-copy">
              <span className="label">Sound effects · free</span>
              <h1 className="display">Add sound effects by asking.</h1>
              <p className="lede">
                Whooshes, hits, laughs, crowd cheers, meme sounds. Tell your AI what you want to
                hear and where: it finds each sound in a library of thousands, free to use, lines it
                up with its moment and sets the level under your voice.
              </p>
              <ul className="live-facts">
                <li>Free</li>
                <li>A couple of minutes</li>
                <li>No sign-up to try it</li>
              </ul>
              <a
                className="live-go"
                href={kaziUrl('sound-effects', '/sound-effects')}
                rel="noopener"
                data-track="Live demo: sound effects"
              >
                Watch Kazi do it, live <span aria-hidden="true">→</span>
              </a>
              <p className="live-after">
                One click opens Kazi in your browser with a silent cartoon scene. Say what kind of
                sounds you like, and Kazi adds them and plays you the result. Then sign up free to
                do it to your own videos.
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
              {/* biome-ignore lint/a11y/useMediaCaption: sound effects with no words; the steps and caption say what is heard */}
              <video
                src={AFTER.src}
                poster={AFTER.poster}
                width={960}
                height={540}
                className="wide"
                controls
                playsInline
                preload="metadata"
              />
              <ol className="live-steps sfx-steps">
                {STEPS.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <figcaption>
                Press play with your sound on: a silent scene given 13 sounds from the library on
                cuttingfloor. Kazi picks its own each time, to your taste. Big Buck Bunny © Blender
                Foundation,{' '}
                <a href="https://creativecommons.org/licenses/by/3.0/" rel="noopener">
                  CC BY 3.0
                </a>
                . <a href={BEFORE.src}>The silent scene</a>.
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
                tells you how. Then send it your video.
              </p>
            </div>
          </div>
          <ul className="sfx-asks">
            {ASKS.map((ask, i) => (
              <li key={ask}>
                <p>
                  “{ask.replace(/^With cuttingfloor, /, '').replace(/^./, (c) => c.toUpperCase())}”
                </p>
                <AskLinks ask={ask} from={`sound-effects ${i + 1}`} />
              </li>
            ))}
          </ul>
          <p className="live-after">
            Making an explainer? <a href="/motion-graphics">Turn a script into motion graphics</a>,
            with a sound on every hit. Presenting a thesis?{' '}
            <a href="/guides/turn-your-thesis-into-a-video">Make it a narrated video</a>.
          </p>
        </section>

        {sounds.length ? (
          <section className="cell">
            <div className="head">
              <span className="label">Hear them</span>
              <div>
                <h2 className="display">The sounds in the demo.</h2>
                <p className="lede">
                  Every one from cuttingfloor’s sound library: thousands of free sounds (CC0 and
                  public domain) plus sounds creators share. Play them here, no sign-in.
                </p>
              </div>
            </div>
            <div className="csound-body">
              <PlaySounds sounds={sounds} where={DEMO_SOUNDS} />
              <p className="live-after">
                More: <a href="/community-sounds">community sounds</a>, free sounds creators shared,
                from beats to voice lines. Your AI searches the whole library by describing a sound
                in words.
              </p>
            </div>
          </section>
        ) : null}

        <AgentBlock />
        <Footer />
      </main>
    </>
  );
}
