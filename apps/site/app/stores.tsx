import type { SiteLang } from '../content/langs.ts';
import { NOT_ANDROID, playUrl } from './android.tsx';

// The CuttingfloorAI app's two store badges, for every visitor but an Android phone, where
// AndroidWays already leads with the app. The badges are the stores' own artwork, unaltered
// (public/stores): Apple's from its App Store marketing guidelines, Google's from its badge page.

/** The App Store listing, in the visitor's own storefront. */
export const APP_STORE = 'https://apps.apple.com/app/id6832958273';

const LABEL: Record<SiteLang, string> = {
  en: 'Get the app · edit by voice',
  es: 'Descarga la app · edita con la voz',
  ar: 'حمّل التطبيق · عدّل بصوتك',
  fr: 'Téléchargez l’app · montez à la voix',
  pt: 'Baixe o app · edite por voz',
  th: 'โหลดแอป · ตัดต่อด้วยเสียง',
};

/** The badges are English artwork, so their alt text stays English too. */
export function StoreBadges({ place, lang = 'en' }: { place: string; lang?: SiteLang }) {
  const en = lang === 'en' ? {} : ({ lang: 'en' } as const);
  return (
    <div className="stores" {...NOT_ANDROID}>
      <span className="label">{LABEL[lang]}</span>
      <div className="stores-row">
        <a href={APP_STORE} rel="noopener" data-track={`iPhone: App Store: ${place}`}>
          <img
            src="/stores/app-store.svg"
            width={120}
            height={40}
            {...en}
            alt="Download on the App Store"
          />
        </a>
        <a href={playUrl(place)} rel="noopener" data-track={`Android: Google Play: ${place}`}>
          <img
            className="badge-play"
            src="/stores/google-play.png"
            width={646}
            height={250}
            {...en}
            alt="Get it on Google Play"
          />
        </a>
      </div>
    </div>
  );
}
