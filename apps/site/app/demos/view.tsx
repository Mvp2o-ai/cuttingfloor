import type { Metadata } from 'next';
import { DEMOS, finished, lengths } from '../../content/demos.ts';
import { LANGS, pageLanguages, type SiteLang, sitePath } from '../../content/langs.ts';
import { AgentBlock } from '../agents/block.tsx';
import { AgentCard, arrow } from '../live-card.tsx';
import { Breadcrumbs, Footer, JsonLd, Nav } from '../shell.tsx';
import { langPath, siteText } from '../site-text.ts';
import { LiveDemo, liveVideoObject } from './live.tsx';
import { Poster } from './poster.tsx';

// /demos in every site language: the live demo, then real creators' edits. The demos' own titles
// and descriptions are English (content/demos.ts), marked so on the other languages' pages.

const PATH = '/demos';

export function demosMetadata(lang: SiteLang): Metadata {
  const t = siteText(lang).demos;
  const url = langPath(PATH, lang);
  return {
    title: `${t.title} | cuttingfloor`,
    description: t.description,
    alternates: {
      canonical: url,
      languages: pageLanguages(PATH),
      ...(lang === 'en' ? { types: { 'text/markdown': '/demos.md' } } : {}),
    },
    ...(lang === 'en'
      ? {}
      : {
          openGraph: {
            type: 'website',
            url,
            title: t.title,
            description: t.description,
            locale: LANGS[lang].locale,
          },
        }),
  };
}

export function DemosView({ lang }: { lang: SiteLang }) {
  const s = siteText(lang);
  const t = s.demos;
  const en = lang === 'en' ? {} : ({ lang: 'en', dir: 'ltr' } as const);
  return (
    <>
      <JsonLd data={liveVideoObject(lang)} />
      <Nav lang={lang} languages={pageLanguages(PATH)} />
      <main className="frame wt" lang={lang} dir={LANGS[lang].dir}>
        <section className="cell wt-head marks">
          <span className="mark-b" />
          <Breadcrumbs
            home={s.home}
            homeHref={sitePath('/', lang)}
            trail={[{ name: t.crumb, href: langPath(PATH, lang) }]}
          />
          {/* A visitor from ChatGPT or Claude already has an agent: adding it leads. */}
          <AgentCard source="chatgpt" lang={lang} />
          <AgentCard source="claude" lang={lang} />
          <LiveDemo lang={lang} />
        </section>
        <section className="cell">
          <div className="head">
            <span className="label">{t.real.label}</span>
            <div>
              <h2 className="display">{t.real.h2}</h2>
              <p className="lede">{t.real.lede}</p>
            </div>
          </div>
          <ol className="wt-hub dm-hub">
            {DEMOS.map((d) => {
              const v = finished(d);
              return (
                <li key={d.slug}>
                  <a href={`/demos/${d.slug}`} data-track={`Demo: ${d.title}`}>
                    <span className="dm-ba">
                      <Poster v={d.raw} tag={t.before} />
                      <span className="dm-arrow" aria-hidden="true">
                        {arrow(lang)}
                      </span>
                      <Poster v={v} tag={t.after} />
                    </span>
                    <h2 {...en}>{d.title}</h2>
                    <p {...en}>{d.description}</p>
                    <span className="wt-hub-meta">
                      {d.agent} · {lengths(d).replace('→', arrow(lang))}
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
        <AgentBlock lang={lang} />
        <Footer lang={lang} languages={pageLanguages(PATH)} />
      </main>
    </>
  );
}
