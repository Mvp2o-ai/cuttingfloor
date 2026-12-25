import type { Metadata } from 'next';
import { LANGS, pageLanguages, type SiteLang, sitePath } from '../../content/langs.ts';
import { Breadcrumbs, Footer, JsonLd, Nav, SIGN_UP } from '../shell.tsx';
import { langPath, siteText } from '../site-text.ts';
import { WayCard } from './card.tsx';
import { WaysGraphic } from './graphic.tsx';

// /how-to-connect in every site language. Who is connecting decides how: people who make videos
// use an AI app they already have and sign in once; engineers call the same tools over REST with
// an API key, from their app's backend or from code an LLM runs in a sandbox. The cards and the
// engineers' questions come from content/ways.ts, which the Markdown twin (/how-to-connect.md)
// reads too.

const PATH = '/how-to-connect';

export function howToConnectMetadata(lang: SiteLang): Metadata {
  const w = siteText(lang).ways;
  const url = langPath(PATH, lang);
  return {
    title: `${w.WAYS_TITLE} | cuttingfloor`,
    description: w.WAYS_DESCRIPTION,
    alternates: {
      canonical: url,
      languages: pageLanguages(PATH),
      ...(lang === 'en' ? { types: { 'text/markdown': '/how-to-connect.md' } } : {}),
    },
    openGraph: {
      type: 'article',
      url,
      title: w.WAYS_TITLE,
      description: w.WAYS_DESCRIPTION,
      locale: LANGS[lang].locale,
    },
  };
}

export function HowToConnectView({ lang }: { lang: SiteLang }) {
  const s = siteText(lang);
  const w = s.ways;
  const t = w.page;
  const at = (href: string) => sitePath(href, lang);
  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: lang,
    mainEntity: w.BUILDER_FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
  return (
    <>
      <JsonLd data={faqPage} />
      <Nav lang={lang} languages={pageLanguages(PATH)} />
      <main className="frame wt" lang={lang} dir={LANGS[lang].dir}>
        <section className="cell wt-head marks">
          <span className="mark-b" />
          <Breadcrumbs
            home={s.home}
            homeHref={at('/')}
            trail={[{ name: t.crumb, href: langPath(PATH, lang) }]}
          />
          <span className="label">{t.label}</span>
          <h1 className="display hc-h1">{t.h1}</h1>
          <p className="lede wt-answer">
            {t.lede} <em>{t.ledeEm}</em>
          </p>
          <p className="hc-jump">
            <a href="#creators">{t.jumpCreators}</a>
            <a href="#builders">{t.jumpBuilders}</a>
          </p>
          <WaysGraphic words={t.graphic} />
        </section>

        <section className="cell" id="creators">
          <div className="head">
            <span className="label">{t.creators.label}</span>
            <div>
              <h2 className="display">{t.creators.h2}</h2>
              <p className="lede hc-sublede">{t.creators.lede}</p>
            </div>
          </div>
          <ul className="hc-grid hc-grid-five">
            {w.CREATOR_WAYS.map((way) => (
              <WayCard key={way.id} way={way} lang={lang} />
            ))}
          </ul>
        </section>

        <section className="cell hc-builders" id="builders">
          <div className="head">
            <span className="label">{t.builders.label}</span>
            <div>
              <span className="hc-tag hc-tag-key">{t.builders.tag}</span>
              <h2 className="display">{t.builders.h2}</h2>
              <p className="lede hc-sublede">{t.builders.lede}</p>
            </div>
          </div>
          <ul className="hc-grid hc-grid-two">
            {w.BUILDER_WAYS.map((way) => (
              <WayCard key={way.id} way={way} lang={lang} />
            ))}
          </ul>
          <p className="wt-links">
            {t.builders.guides}{' '}
            {w.BUILDER_GUIDES.map((l, i) => (
              <span key={l.href}>
                {i > 0 && ' · '}
                {/* The guides are in English, so in another language their links are marked so. */}
                <a href={l.href} {...(lang === 'en' ? {} : { hrefLang: 'en' })}>
                  {l.label}
                </a>
              </span>
            ))}
          </p>
        </section>

        <section className="cell" id="developer-questions">
          <div className="head">
            <span className="label">{t.questions.label}</span>
            <h2 className="display">{t.questions.h2}</h2>
          </div>
          <div className="faq">
            {w.BUILDER_FAQS.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="cell wt-end">
          <p className="wt-links">
            <a href={SIGN_UP}>{t.end.start}</a> · <a href={at('/account#api-keys')}>{t.end.keys}</a>{' '}
            · <a href={at('/connect')}>{t.end.setup}</a> ·{' '}
            <a href={at('/self-host')}>{t.end.self}</a>
          </p>
        </section>
        <Footer lang={lang} languages={pageLanguages(PATH)} />
      </main>
    </>
  );
}
