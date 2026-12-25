import { ALLOW_ACCESS, ALLOW_ACCESS_SHOT, LOCALHOST_SPEC } from '../../content/clients.ts';
import { type SiteLang, sitePath } from '../../content/langs.ts';
import { siteText } from '../site-text.ts';

/**
 * For an app that finishes sign-in on the person's computer: the warning they will see, shown
 * before they meet it, so it reads as expected. Apps added on the web never render this.
 */
export function AllowAccess({ name, lang = 'en' }: { name: string; lang?: SiteLang }) {
  const t = siteText(lang).connect.allow;
  return (
    <div className="allow-access">
      <p>
        {t.note(name)} <a href={sitePath(ALLOW_ACCESS, lang)}>{t.why}</a> {t.more}{' '}
        <a href={LOCALHOST_SPEC} rel="noopener">
          {t.spec}
        </a>
        .
      </p>
      <figure>
        {/* biome-ignore lint/performance/noImgElement: a static screenshot; next/image adds nothing */}
        <img
          src={ALLOW_ACCESS_SHOT.src}
          width={ALLOW_ACCESS_SHOT.width}
          height={ALLOW_ACCESS_SHOT.height}
          alt={t.shotAlt}
          loading="lazy"
        />
        <figcaption>{name === 'Codex' ? t.seen : t.seenFor(name)}</figcaption>
      </figure>
    </div>
  );
}
