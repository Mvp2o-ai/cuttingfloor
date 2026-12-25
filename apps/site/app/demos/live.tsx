import { type SiteLang, sitePath } from '../../content/langs.ts';
import { kaziUrl } from '../kazi.tsx';
import { arrow } from '../live-card.tsx';
import { SITE_URL } from '../seo.ts';
import { langPath, siteText } from '../site-text.ts';
import { Loop } from './pair.tsx';
import { isoDuration } from './video.ts';

// The top of /demos: the live demo in Kazi. One click opens a guest chat where Kazi gives the
// ending of Big Buck Bunny a happier ending on cuttingfloor and plays it back, then offers sign-up.
// Beside it, the end of a real run looping, with the steps Kazi takes ticking off. The words come
// in the page's language; Kazi's chat itself is in English.

const ENDING = {
  src: '/demo/live/ending.mp4',
  poster: '/demo/live/ending.jpg',
  label: 'Big Buck Bunny with a happier ending',
  seconds: 13,
  wide: true,
};

// The looping ending as Google reads it, so the live demo can show up in video results.
export function liveVideoObject(lang: SiteLang = 'en') {
  const t = siteText(lang).demos.live;
  const abs = (path: string) => new URL(path, SITE_URL).toString();
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: t.videoName,
    description: t.videoDescription,
    ...(lang === 'en' ? {} : { inLanguage: lang }),
    thumbnailUrl: [abs(ENDING.poster)],
    uploadDate: '2026-11-05T12:00:00+00:00',
    duration: isoDuration(ENDING.seconds),
    contentUrl: abs(ENDING.src),
    url: abs(langPath('/demos', lang)),
  };
}

export function LiveDemo({ lang = 'en' }: { lang?: SiteLang }) {
  const t = siteText(lang).demos.live;
  return (
    <div className="live">
      <div className="live-copy">
        <span className="label">{t.label}</span>
        <h1 className="display">{t.h1}</h1>
        <p className="lede">{t.lede}</p>
        <ul className="live-facts">
          {t.facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <a className="live-go" href={kaziUrl('demos')} rel="noopener" data-track="Live demo">
          {t.go} <span aria-hidden="true">{arrow(lang)}</span>
        </a>
        <p className="live-after">{t.keepGoing}</p>
        <p className="live-after">
          {t.oneWay} <a href={sitePath('/connect', lang)}>{t.connectYours}</a> ·{' '}
          <a href={sitePath('/mcp', lang)}>{t.whatIsMcp}</a>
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
        <Loop v={ENDING} />
        <ol className="live-steps">
          {t.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <figcaption>
          {t.caption}{' '}
          <a href="https://creativecommons.org/licenses/by/3.0/" rel="noopener">
            CC BY 3.0
          </a>
          .
        </figcaption>
      </figure>
    </div>
  );
}
