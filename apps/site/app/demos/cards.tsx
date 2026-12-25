import { type Demo, finished, lengths } from '../../content/demos.ts';
import type { SiteLang } from '../../content/langs.ts';
import { arrow } from '../live-card.tsx';
import { siteText } from '../site-text.ts';
import { Poster } from './poster.tsx';

/**
 * Demo cards, before and after, each linking to its watch page. lang: the words around them; the
 * demos' own titles and descriptions are English (content/demos.ts), marked so in another language.
 */
export function DemoCards({ demos, lang = 'en' }: { demos: Demo[]; lang?: SiteLang }) {
  const t = siteText(lang).demos;
  const en = lang === 'en' ? {} : ({ lang: 'en', dir: 'ltr' } as const);
  return (
    <ol className="wt-hub dm-hub">
      {demos.map((d) => (
        <li key={d.slug}>
          <a href={`/demos/${d.slug}`} data-track={`Demo: ${d.title}`}>
            <span className="dm-ba">
              <Poster v={d.raw} tag={t.before} />
              <span className="dm-arrow" aria-hidden="true">
                {arrow(lang)}
              </span>
              <Poster v={finished(d)} tag={t.after} />
            </span>
            <h3 {...en}>{d.title}</h3>
            <p {...en}>{d.description}</p>
            <span className="wt-hub-meta">
              {d.agent} · {lengths(d).replace('→', arrow(lang))}
            </span>
          </a>
        </li>
      ))}
    </ol>
  );
}

/** A row of small thumbnails, the finished video's poster and title, each linking to its watch page. */
export function DemoThumbs({ demos }: { demos: Demo[] }) {
  return (
    <ol className="dm-thumbs">
      {demos.map((d) => {
        const v = finished(d);
        return (
          <li key={d.slug}>
            <a href={`/demos/${d.slug}`} data-track={`Demo: ${d.title}`}>
              {v.poster && (
                // biome-ignore lint/performance/noImgElement: a fixed-size poster, no layout shift
                <img src={v.poster} alt="" width={160} height={160} loading="lazy" />
              )}
              <span>{d.title}</span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}
