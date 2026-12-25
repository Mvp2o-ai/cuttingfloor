import type { Metadata } from 'next';
import { CLIENTS_CHECKED } from '../../content/clients.ts';
import { LANGS, pageLanguages, type SiteLang, sitePath } from '../../content/langs.ts';
import { ConnectNow } from '../connect-now.tsx';
import { LiveCard } from '../live-card.tsx';
import { Breadcrumbs, Footer, formatDate, JsonLd, Nav, SIGN_UP } from '../shell.tsx';
import { langPath, siteText } from '../site-text.ts';
import { ClientSection } from './client-section.tsx';
import { LogoSlot } from './logo.tsx';

// /connect in every site language: one section per app, its steps as it labels them, and the
// config to paste. The apps come from content/clients.ts, which the Markdown twin (/connect.md)
// reads too; in other languages their steps come from content/site-words.

const PATH = '/connect';

export function connectMetadata(lang: SiteLang): Metadata {
  const t = siteText(lang).connect;
  const url = langPath(PATH, lang);
  return {
    title: `${t.title} | cuttingfloor`,
    description: t.description,
    alternates: {
      canonical: url,
      languages: pageLanguages(PATH),
      ...(lang === 'en' ? { types: { 'text/markdown': '/connect.md' } } : {}),
    },
    openGraph: {
      type: 'article',
      url,
      title: t.title,
      description: t.description,
      locale: LANGS[lang].locale,
    },
  };
}

export function ConnectView({ lang }: { lang: SiteLang }) {
  const s = siteText(lang);
  const t = s.connect;
  const clients = s.clients();
  const at = (href: string) => sitePath(href, lang);
  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: lang,
    mainEntity: t.faqs.map((f) => ({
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
          <h1 className="display">{t.h1}</h1>
          <ConnectNow steps="#apps" lang={lang} />
          <p className="lede wt-answer">
            {t.lead} <em>{t.leadEm}</em>
          </p>
          <p className="hc-jump">
            <a href={at('/how-to-connect')} data-track="Connect: ways to connect">
              {t.jump}
            </a>
          </p>
          <LiveCard lang={lang} />
          <p className="wt-byline">
            {t.checked} <time dateTime={CLIENTS_CHECKED}>{formatDate(CLIENTS_CHECKED, lang)}</time>{' '}
            {t.checkedAfter}
          </p>
        </section>

        <section className="cell" id="apps" aria-label={t.apps.aria}>
          <div className="head">
            <span className="label">{t.apps.label}</span>
            <h2 className="lede">{t.apps.h2}</h2>
          </div>
          <ul className="cl-index">
            {clients.map((c) => (
              <li key={c.slug}>
                <a href={`#${c.slug}`} data-track={`Connect app: ${c.name}`}>
                  <LogoSlot client={c} />
                  <span className="cl-where">{c.where}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section className="cell" id="how">
          <div className="head">
            <span className="label">{t.how.label}</span>
            <h2 className="display">{t.how.h2}</h2>
          </div>
          <ol className="ledger">
            {t.how.steps.map((h, i) => (
              <li key={h.title}>
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <h3>{h.title}</h3>
                <p>{h.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {clients.map((c, i) => (
          <ClientSection key={c.slug} client={c} n={i + 1} lang={lang} />
        ))}

        <section className="cell" id="questions">
          <div className="head">
            <span className="label">{t.faq.label}</span>
            <h2 className="display">{t.faq.h2}</h2>
          </div>
          <div className="faq">
            {t.faqs.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="cell wt-end">
          <p className="wt-links">
            <a href={SIGN_UP}>{t.end.start}</a> · <a href={at('/self-host')}>{t.end.self}</a> ·{' '}
            <a href={at('/demos')}>{t.end.demos}</a> · <a href={at('/skills')}>{t.end.skills}</a>
          </p>
        </section>
        <Footer lang={lang} languages={pageLanguages(PATH)} />
      </main>
    </>
  );
}
