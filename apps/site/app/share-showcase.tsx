import { SHARE_EXPLAINER } from '../content/demos.ts';
import type { SiteLang } from '../content/langs.ts';
import { CaptionedVideo } from './captioned-video.tsx';

/** Share for discussion, explained: the home page's and /pricing's showcase of sharing first. */
export function ShareShowcase({ lang, caption }: { lang: SiteLang; caption: string }) {
  return (
    <div className="dm-side wide">
      <figure className="dm-main">
        <CaptionedVideo v={SHARE_EXPLAINER} lang={lang} />
        <figcaption>{caption}</figcaption>
      </figure>
    </div>
  );
}
