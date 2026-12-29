import { PACKS } from '@cuttingfloor/plans';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { MCP_URL } from '../content/clients.ts';
import { DEMOS } from '../content/demos.ts';
import { LICENCE } from '../content/facts.ts';
import { type Facts, HOME } from '../content/home/text.ts';
import { HOME_SESSION } from '../content/home-session.ts';
import { LANGS, pageLanguages, type SiteLang, sitePath } from '../content/langs.ts';
import { EDITING_PAINS } from '../content/pains.ts';
import { DESKTOP_TOOLS } from '../content/toolkit.ts';
import { TOOL_COUNT } from '../content/tools.ts';
import { AndroidWays, NOT_ANDROID } from './android.tsx';
import { ConnectNow, STOP } from './connect-now.tsx';
import { DemoCards, DemoThumbs } from './demos/cards.tsx';
import { kaziUrl } from './kazi.tsx';
import { LiveCard } from './live-card.tsx';
import { Popular } from './popular.tsx';
import { money, SHORT_CREDITS, SHORT_SECONDS } from './pricing.ts';
import { Prompts } from './prompts.tsx';
import { structuredData } from './seo.ts';
import { Session } from './session/session.tsx';
import type { SessionData } from './session/types.ts';
import { ShareShowcase } from './share-showcase.tsx';
import { Check, Footer, JsonLd, Nav, SIGN_UP } from './shell.tsx';
import { siteText } from './site-text.ts';
import { StoreBadges } from './stores.tsx';

// The home page in any site language: English at /, the others at /<lang> (app/[lang]/page.tsx).
// Its words come from content/home; what stays English inside a translated page (demo titles,
// the session's tool calls) says so with lang="en".

/** The numbers the page's sentences carry, prices written as `lang` writes US dollars. */
function facts(lang: SiteLang): Facts {
  return {
    tools: TOOL_COUNT,
    mcp: MCP_URL,
    licence: LICENCE,
    shortSeconds: SHORT_SECONDS,
    shortCredits: SHORT_CREDITS,
    packPrice: money(lang, PACKS[0]?.price ?? 0),
    packCredits: PACKS[0]?.credits ?? 0,
  };
}

// Before and after on the home page: the strongest three, then a thumbnail for each of the rest.
const HOME_DEMOS = DEMOS.slice(0, 3);
const MORE_DEMOS = DEMOS.slice(3);

// Linking here plays the session from the top.
const SESSION_ID = 'session';

// The agents it already works in. Kazi is ours, so it leads, in its own wordmark.
const CLIENTS = [
  'Kazi',
  'Claude',
  'Claude Cowork',
  'Claude Code',
  'ChatGPT',
  'ChatGPT Work',
  'Codex',
  'Cursor',
] as const;

/** The home page's path in `lang`. */
export function homePath(lang: SiteLang) {
  return lang === 'en' ? '/' : `/${lang}`;
}

/** The translated home's metadata; English keeps layout.tsx's and its own in app/page.tsx. */
export function homeMetadata(lang: SiteLang): Metadata {
  const t = HOME[lang].meta;
  const path = homePath(lang);
  const description = t.description(facts(lang));
  return {
    title: t.title,
    description,
    alternates: { canonical: path, languages: pageLanguages('/') },
    openGraph: {
      type: 'website',
      url: path,
      siteName: 'cuttingfloor',
      title: t.share,
      description,
      locale: LANGS[lang].locale,
      images: [{ url: '/floor.jpg' }],
    },
  };
}

/** The session with the user's and the agent's lines in `lang`; the calls stay as they are. */
function session(lang: SiteLang): SessionData {
  if (lang === 'en') return HOME_SESSION;
  const t = HOME[lang].session;
  let line = 0;
  return {
    ...HOME_SESSION,
    preview: { ...HOME_SESSION.preview, captions: t.captions },
    steps: HOME_SESSION.steps.map((s) =>
      s.kind === 'call' ? s : { ...s, text: t.lines[line++] ?? s.text },
    ),
  };
}

/** Props for a block that stays English inside a page in another language. */
function english(lang: SiteLang) {
  return lang === 'en' ? {} : ({ lang: 'en', dir: 'ltr' } as const);
}

/**
 * Wraps what stays English (the demos' titles, a row of tool names) in a page in another language,
 * so it keeps its order in a right-to-left page; English adds nothing.
 */
function English({
  lang,
  inline = false,
  children,
}: {
  lang: SiteLang;
  inline?: boolean;
  children: ReactNode;
}) {
  if (lang === 'en') return children;
  return inline ? (
    <span {...english(lang)}>{children}</span>
  ) : (
    <div {...english(lang)}>{children}</div>
  );
}

function PainTable({ lang }: { lang: SiteLang }) {
  const t = HOME[lang].problems;
  const rows = EDITING_PAINS.slice(0, 5);
  return (
    <table className="compare-table">
      <caption className="label">{t.caption}</caption>
      <thead>
        <tr>
          <th scope="col">{t.problem}</th>
          <th scope="col">{t.answer}</th>
          <th scope="col">{t.tools}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.pain}>
            <th scope="row" className="tier">
              {t.pains[i]?.pain}
            </th>
            <td>{t.pains[i]?.answer}</td>
            <td className="note tools" data-label={lang === 'en' ? undefined : `${t.tools}: `}>
              {r.tools.length ? (
                <English lang={lang} inline>
                  {r.tools.map((tool) => (
                    <code key={tool}>{tool} </code>
                  ))}
                </English>
              ) : (
                '—'
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function HomeView({ lang }: { lang: SiteLang }) {
  const t = HOME[lang];
  const at = (path: string) => sitePath(path, lang);
  const languages = pageLanguages('/');
  const f = facts(lang);
  const share = siteText(lang).pricing.page.share;
  const faqs = t.questions.faqs(f);
  const translated = lang !== 'en';
  return (
    <>
      <JsonLd
        data={
          translated
            ? structuredData({
                description: t.meta.description(f),
                faqs,
                features: t.toolkit.rows,
              })
            : structuredData()
        }
      />
      <Nav lang={lang} languages={languages} />

      <main className="frame" {...(translated ? { lang, dir: LANGS[lang].dir } : {})}>
        <section className="cell hero marks">
          <span className="mark-b" />
          <h1 className="leader rise">
            <b>cuttingfloor</b>
            <span className="dots" />
            <span>{t.hero.tagline}</span>
          </h1>
          <p className="display title rise d1">
            {t.hero.solved[0]}
            <br />
            {t.hero.solved[1]}
            <Check />
          </p>
          <div className="rise d2" {...NOT_ANDROID}>
            <ConnectNow lang={lang} />
          </div>
          <div className="rise d2">
            <AndroidWays
              place="home"
              lang={lang}
              kazi={
                <a
                  className="way-go"
                  href={kaziUrl('home')}
                  rel="noopener"
                  data-track="Android: Kazi: home"
                >
                  {t.hero.openKazi}
                </a>
              }
            />
          </div>
          <div className="hero-row">
            <div className="rise d2">
              <p className="lede">
                {t.hero.lede} <em>{t.hero.ledeMore}</em>
              </p>
              <div className="works-in">
                <span className="label">{t.hero.worksIn}</span>
                <ul>
                  {CLIENTS.map((c) => (
                    <li
                      key={c}
                      translate="no"
                      className={c === 'Kazi' ? 'ours kazi-word' : undefined}
                    >
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="actions">
                <a className="link-big" href={SIGN_UP}>
                  {t.hero.start}
                </a>
                <a className="link-big quiet" href={at('/demos')}>
                  {t.hero.watch}
                </a>
              </div>
              <StoreBadges place="home" lang={lang} />
              <p>
                {t.hero.openSource} ({LICENCE}): <a href={at('/self-host')}>{t.hero.selfHost}</a>
                {STOP[lang]}
              </p>
            </div>
            <div className="rise d3 hero-live">
              <LiveCard lang={lang} />
            </div>
          </div>
        </section>

        <Popular lang={lang} />

        <section className="cell floor" aria-label={t.floor.aria}>
          <video src="/floor.mp4" poster="/floor.jpg" muted loop playsInline autoPlay />
          <div className="floor-cap">
            <span className="label">{t.floor.label}</span>
            <span className="label">{t.floor.caption}</span>
          </div>
        </section>

        <section className="cell" id="demos" aria-label={t.demos.aria}>
          <div className="head">
            <span className="label">{t.demos.label}</span>
            <div>
              <h2 className="display">{t.demos.head}</h2>
              <p className="compare-lede">{t.demos.lede}</p>
            </div>
          </div>
          <DemoCards demos={HOME_DEMOS} lang={lang} />
          <English lang={lang}>
            <DemoThumbs demos={MORE_DEMOS} />
          </English>
          <p className="wt-links">
            <a href={at('/demos')}>{t.demos.all}</a>
          </p>
        </section>

        <section className="cell" id="toolkit" aria-label={t.toolkit.aria}>
          <div className="head">
            <span className="label">{t.toolkit.label}</span>
            <div>
              <h2 className="display">{t.toolkit.head}</h2>
              <p className="compare-lede">
                {t.toolkit.lede(f)} <strong>{t.toolkit.line}</strong>
              </p>
            </div>
          </div>
          <table className="compare-table toolkit-table">
            <caption className="label">{t.toolkit.caption}</caption>
            <thead>
              <tr>
                <th scope="col">{t.toolkit.reach}</th>
                <th scope="col">{t.toolkit.tools}</th>
              </tr>
            </thead>
            <tbody>
              {DESKTOP_TOOLS.map((r, i) => (
                <tr key={r.does}>
                  <th scope="row" className="tier">
                    {t.toolkit.rows[i]}
                  </th>
                  <td>
                    <English lang={lang} inline>
                      {r.tools.map((tool) => (
                        <code key={tool}>{tool} </code>
                      ))}
                    </English>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <figure className="reel toolkit-reel">
            <div>
              <video src="/reel.mp4" poster="/reel.jpg" muted loop playsInline autoPlay />
              <figcaption className="label" {...english(lang)}>
                <span>infinite agentic memory</span>
                <span className="tc">00:00:13:00</span>
              </figcaption>
            </div>
            <div>
              <p>{t.toolkit.reel}</p>
              <p className="wt-links">
                <a href={at('/features')}>{t.toolkit.everyTool}</a> ·{' '}
                <a href={at('/compare')}>{t.toolkit.compare}</a>
              </p>
            </div>
          </figure>
        </section>

        <section className="cell" id={SESSION_ID} aria-label={t.session.aria}>
          <div className="head">
            <span className="label">{t.session.label}</span>
            <h2 className="lede">
              {t.session.head} <em>{t.session.headMore}</em>
            </h2>
          </div>
          <Session id={SESSION_ID} data={session(lang)} note={t.session.note} lang={lang} />
        </section>

        <section className="cell" id="problems" aria-label={t.problems.aria}>
          <div className="head">
            <span className="label">{t.problems.label}</span>
            <div>
              <h2 className="display">{t.problems.head}</h2>
              <p className="compare-lede">{t.problems.lede}</p>
            </div>
          </div>
          <PainTable lang={lang} />
          <p className="wt-links">
            <a href={at('/features')}>{t.problems.everything}</a> ·{' '}
            <a href={at('/compare')}>{t.problems.wrong}</a>
          </p>
        </section>

        <section className="cell" aria-label={t.ask.aria}>
          <div className="head">
            <span className="label">{t.ask.label}</span>
            <div>
              <h2 className="display">{t.ask.head}</h2>
              <p className="compare-lede">{t.ask.lede}</p>
            </div>
          </div>
          <Prompts lang={lang} />
        </section>

        <section className="cell" id="pricing">
          <div className="head">
            <span className="label">{t.pricing.label}</span>
            <div>
              <h2 className="display">{t.pricing.head}</h2>
              <p className="compare-lede">{t.pricing.lede(f)}</p>
            </div>
          </div>
          <div className="dm-notes">
            <h3>{share.h2}</h3>
            <p>{share.lede}</p>
          </div>
          <ShareShowcase lang={lang} caption={share.caption} />
          <p className="wt-links">
            <a href={at('/pricing')}>{t.pricing.prices}</a> ·{' '}
            <a href={at('/self-host')}>{t.pricing.runIt}</a>
          </p>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">{t.questions.label}</span>
            <h2 className="display">{t.questions.head}</h2>
          </div>
          <div className="faq">
            {faqs.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <Footer lang={lang} languages={languages} />
      </main>
    </>
  );
}
