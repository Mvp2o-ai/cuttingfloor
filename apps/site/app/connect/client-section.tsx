import type { Client } from '../../content/clients.ts';
import type { SiteLang } from '../../content/langs.ts';
import { SendToSelf } from '../agents/send.tsx';
import { siteText } from '../site-text.ts';
import { Copy } from '../walkthroughs/copy.tsx';
import { AllowAccess } from './allow-access.tsx';
import { LogoSlot } from './logo.tsx';
import { Step } from './step.tsx';

/**
 * One app's setup: its steps, notes and help page, and what to paste. The agent pages use it too.
 * lang: the words around the app's own (the client comes already in that language, clientsIn).
 */
export function ClientSection({
  client: c,
  n,
  lang = 'en',
}: {
  client: Client;
  n: number;
  lang?: SiteLang;
}) {
  const s = siteText(lang);
  const t = s.connect.client;
  return (
    <section className="cell cl-client" id={c.slug} aria-labelledby={`${c.slug}-name`}>
      <div className="head">
        <span className="label">
          {String(n).padStart(2, '0')} / {c.where}
        </span>
        <h2 id={`${c.slug}-name`} className="cl-name">
          <LogoSlot client={c} />
          <span className="sr-only">{t.srName}</span>
        </h2>
      </div>
      <div className="cl-body">
        <div>
          <ol className="cl-steps">
            {c.steps.map((step) => (
              <Step key={step} client={c} step={step} />
            ))}
          </ol>
          {c.install && (
            <p className="actions">
              <a className="link-big" href={c.install.href} data-track={`Install: ${c.name}`}>
                {c.install.label}
              </a>
            </p>
          )}
          {c.localSignIn && <AllowAccess name={c.name} lang={lang} />}
          {c.notes && (
            <ul className="cl-notes">
              {c.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          {c.computerOnly && <SendToSelf app={c.name} lang={lang} />}
          {c.docs && (
            <p className="wt-links">
              <a href={c.docs} rel="noopener">
                {c.docsLabel ?? t.helpPage(c.name)}
              </a>
            </p>
          )}
        </div>
        <div className="cl-snippets">
          {c.snippets.map((snippet) => (
            <figure key={snippet.label} className="wt-prompt">
              <pre dir="ltr">
                <code>{snippet.code}</code>
              </pre>
              <figcaption>
                <span className="label">
                  <bdi>{snippet.label}</bdi>
                </span>
                <Copy text={snippet.code} label={s.copy} done={s.copied} />
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
