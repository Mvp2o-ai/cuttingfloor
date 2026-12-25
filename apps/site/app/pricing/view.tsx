import { SUPPORT_EMAIL } from '@cuttingfloor/plans';
import type { Metadata } from 'next';
import { LOCAL_ADDRESS, REPO_URL, SELF_HOST_STEPS } from '../../content/facts.ts';
import { LANGS, pageLanguages, type SiteLang, sitePath } from '../../content/langs.ts';
import { LiveCard } from '../live-card.tsx';
import { money, numberLocale, PACK_ROWS } from '../pricing.ts';
import { DOCS_URL, SITE_URL } from '../seo.ts';
import { ShareShowcase } from '../share-showcase.tsx';
import { Breadcrumbs, Footer, JsonLd, Nav, SIGN_UP } from '../shell.tsx';
import { langPath, siteText } from '../site-text.ts';

// /pricing in every site language (English at /pricing, the others at /<lang>/pricing): every
// fact a person or an agent needs to choose, in the server-rendered HTML. The same data builds
// /pricing.md and /pricing.json (English).

const PATH = '/pricing';

export function pricingMetadata(lang: SiteLang): Metadata {
  const t = siteText(lang).pricing.page;
  const url = langPath(PATH, lang);
  return {
    title: `${t.title} | cuttingfloor`,
    description: t.description,
    alternates: {
      canonical: url,
      languages: pageLanguages(PATH),
      ...(lang === 'en' ? { types: { 'text/markdown': '/pricing.md' } } : {}),
    },
    openGraph: {
      type: 'website',
      url,
      title: t.title,
      description: t.description,
      locale: LANGS[lang].locale,
    },
  };
}

function structuredData(lang: SiteLang) {
  const p = siteText(lang).pricing;
  const url = new URL(langPath(PATH, lang), SITE_URL).toString();
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'cuttingfloor',
      url: SITE_URL,
      description: p.page.description,
      inLanguage: lang,
      applicationCategory: 'MultimediaApplication',
      applicationSubCategory: 'Video editing MCP server',
      operatingSystem: 'Any MCP client; self-hosted with Docker',
      license: 'https://www.gnu.org/licenses/agpl-3.0.html',
      softwareHelp: DOCS_URL,
      offers: p.OPTIONS.filter((o) => o.amount !== undefined).map((o) => ({
        '@type': 'Offer',
        name: o.name,
        price: String(o.amount),
        priceCurrency: 'USD',
        url: o.hosted ? url : new URL(o.href, SITE_URL).toString(),
        description: o.note,
        ...(o.id === 'self-hosted'
          ? {}
          : {
              priceSpecification: {
                '@type': 'UnitPriceSpecification',
                price: String(o.amount),
                priceCurrency: 'USD',
              },
            }),
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      inLanguage: lang,
      mainEntity: p.PRICING_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
  ];
}

export function PricingView({ lang }: { lang: SiteLang }) {
  const s = siteText(lang);
  const p = s.pricing;
  const t = p.page;
  const at = (href: string) => sitePath(href, lang);
  /** On a phone the comparison stacks, one option at a time: the hosted ones people start with first. */
  const phoneOrder = [...p.OPTIONS.filter((o) => o.hosted), ...p.OPTIONS.filter((o) => !o.hosted)];
  const credits = (n: number) => n.toLocaleString(numberLocale(lang));
  return (
    <>
      <JsonLd data={structuredData(lang)} />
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
          <p className="lede wt-answer">
            {t.lede} <em>{t.ledeEm}</em>
          </p>
          <LiveCard lang={lang} />
          <div className="actions">
            <a className="link-big" href={SIGN_UP}>
              {p.START_FREE}
            </a>
            <a className="link-big quiet" href={at(p.SELF_HOSTED.href)}>
              {t.selfCta}
            </a>
          </div>
        </section>

        <section className="cell" id="share">
          <div className="head">
            <span className="label">{t.share.label}</span>
            <div>
              <h2 className="display">{t.share.h2}</h2>
              <p className="compare-lede">{t.share.lede}</p>
            </div>
          </div>
          <ShareShowcase lang={lang} caption={t.share.caption} />
        </section>

        <section className="cell" id="packs">
          <div className="head">
            <span className="label">{t.packs.label}</span>
            <div>
              <h2 className="display">{t.packs.h2}</h2>
              <p className="compare-lede">{t.packs.lede}</p>
            </div>
          </div>
          <table className="price-table">
            <thead>
              <tr>
                {t.packs.cols.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PACK_ROWS.map((r) => (
                <tr key={r.id}>
                  <td className="amount">{money(lang, r.price)}</td>
                  <td className="tier">{t.packs.credits(credits(r.credits))}</td>
                  <td className="note">{money(lang, r.price / r.credits)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="cell" id="plans">
          <div className="head">
            <span className="label">{t.plans.label}</span>
            <h2 className="display">{t.plans.h2}</h2>
          </div>
          <table className="price-table">
            <thead>
              <tr>
                {t.plans.cols.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.OPTIONS.map((o) => (
                <tr key={o.id} className={o.pick ? 'pick' : ''}>
                  <td className="tier">{o.name}</td>
                  <td className="amount">
                    {o.price} {o.per ? <small>{o.per}</small> : null}
                  </td>
                  <td className="note">{o.note}</td>
                  <td>
                    <a href={at(o.href)}>{o.cta}</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="cell" id="every-plan">
          <div className="head">
            <span className="label">{t.every.label}</span>
            <div>
              <h2 className="display">{t.every.h2}</h2>
              <p className="compare-lede">{p.EVERY_PLAN_LEAD}</p>
            </div>
          </div>
          <ul className="pr-list">
            {p.EVERY_PLAN.map((f) => (
              <li key={f} className="pr-item">
                {f}
              </li>
            ))}
          </ul>
          <p className="price-foot">
            {p.KEEP_FILES} {t.every.foot} <a href={at('/features')}>{t.every.features}</a>
          </p>
        </section>

        <section className="cell" id="compare">
          <div className="head">
            <span className="label">{t.compare.label}</span>
            <div>
              <h2 className="display">{t.compare.h2}</h2>
              <p className="compare-lede">{t.compare.lede}</p>
            </div>
          </div>
          <div className="pr-scroll">
            <table className="pr-grid">
              <caption className="pr-caption">{t.compare.caption}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.compare.feature}</th>
                  {p.OPTIONS.map((o) => (
                    <th key={o.id} scope="col" className={o.pick ? 'pick' : undefined}>
                      {o.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.ROWS.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {p.OPTIONS.map((o) => {
                      const c = r.cells[o.id];
                      return (
                        <td key={o.id} data-mark={c.mark}>
                          {c.mark === 'value' ? null : (
                            <span className="pr-mark">{p.markWord(c.mark)}</span>
                          )}
                          {c.text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pr-cards">
            {phoneOrder.map((o) => (
              <section key={o.id} className={o.pick ? 'pr-card pick' : 'pr-card'}>
                <h3>{o.name}</h3>
                <dl>
                  {p.ROWS.map((r) => {
                    const c = r.cells[o.id];
                    return (
                      <div key={r.label} data-mark={c.mark}>
                        <dt>{r.label}</dt>
                        <dd>
                          {c.mark === 'value' ? null : (
                            <span className="pr-mark">{p.markWord(c.mark)}</span>
                          )}
                          {c.text}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            ))}
            <p className="pr-caption">{t.compare.caption}</p>
          </div>
          <p className="price-foot">
            {p.KEPT} {t.compare.stripe} <a href={at('/terms')}>{t.compare.terms}</a> ·{' '}
            <a href={at('/refunds')}>{t.compare.refunds}</a>
          </p>
        </section>

        <section className="cell" id="credits">
          <div className="head">
            <span className="label">{t.credits.label}</span>
            <h2 className="display">{t.credits.h2}</h2>
          </div>
          <ol className="ledger">
            {p.CREDIT.map((line, i) => (
              <li key={line}>
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <p className="pr-ledger-p">{line}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="cell" id="keys">
          <div className="head">
            <span className="label">{t.keys.label}</span>
            <div>
              <h2 className="display">{t.keys.h2}</h2>
              <p className="compare-lede">{t.keys.lede}</p>
            </div>
          </div>
          <table className="compare-table">
            <thead>
              <tr>
                {t.keys.cols.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.KEYS.map((k) => (
                <tr key={k.feature}>
                  <td>{k.feature}</td>
                  <td dir="ltr">
                    {k.tools.map((tool, i) => (
                      <span key={tool}>
                        {i > 0 ? ', ' : null}
                        <code>{tool}</code>
                      </span>
                    ))}
                  </td>
                  <td>{k.hosted}</td>
                  <td>{k.selfHosted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="cell paper" id="self-host">
          <div className="wt-prose">
            <section>
              <span className="label">{t.self.label}</span>
              <h2>{t.self.h2}</h2>
              <p>{t.self.body}</p>
              <pre className="pr-steps" dir="ltr">
                <code>{SELF_HOST_STEPS.join('\n')}</code>
              </pre>
              <p>
                {t.self.connects} <code>{LOCAL_ADDRESS}</code>. {t.self.setup}{' '}
                <a href={at('/self-host')}>{t.self.setupLink}</a>. {t.self.source}{' '}
                <a href={REPO_URL}>GitHub</a>.
              </p>
            </section>
          </div>
        </section>

        <section className="cell" id="faq">
          <div className="head">
            <span className="label">{t.faq.label}</span>
            <h2 className="display">{t.faq.h2}</h2>
          </div>
          <div className="faq">
            {p.PRICING_FAQS.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
          <p className="price-foot">
            {t.faq.more} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> · {t.faq.asPage}{' '}
            <a href="/pricing.md" lang="en">
              Markdown
            </a>{' '}
            {t.faq.or}{' '}
            <a href="/pricing.json" lang="en">
              JSON
            </a>
          </p>
        </section>

        <Footer lang={lang} languages={pageLanguages(PATH)} />
      </main>
    </>
  );
}
