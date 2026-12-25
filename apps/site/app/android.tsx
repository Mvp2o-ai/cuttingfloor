import type { ReactNode } from 'react';
import type { SiteLang } from '../content/langs.ts';

// Two ways in, side by side, for a visitor on an Android phone: the CuttingfloorAI app, which
// edits by voice (hold to talk, say the edit), and Kazi in the browser. Someone new to AI agents
// who lands on a phone gets more from talking than from a chat they've never used, so the app
// leads. The script in from.tsx sets <html data-android> before the first paint, and globals.css
// ("Android") shows these only then; `?device=android` previews it anywhere.

const PLAY =
  'https://play.google.com/store/apps/details?id=ai.cuttingfloor.app&referrer=utm_source%3Dcuttingfloor.ai%26utm_medium%3D';

/** The Play listing, tagged with the page it was opened from. */
export function playUrl(place: string) {
  return `${PLAY}${encodeURIComponent(place)}`;
}

/** Props that show an element only on Android (`always`: shown whatever the device). */
export function onlyAndroid(always = false) {
  return always ? {} : ({ 'data-only-android': '' } as const);
}

/** Props that hide an element on Android, where AndroidWays stands in for it. */
export const NOT_ANDROID = { 'data-not-android': '' } as const;

/** The two tiles' words in each site language. The app's own button reads "Hold to talk". */
const TEXT: Record<
  SiteLang,
  {
    aria: string;
    label: string;
    appAlt: string;
    appKind: string;
    appHead: string;
    appHow: string;
    getApp: string;
    kaziAlt: string;
    live: string;
    kaziKind: string;
    kaziHead: string;
    kaziHow: string;
  }
> = {
  en: {
    aria: 'Two ways in on Android',
    label: 'Two ways in · on this phone',
    appAlt:
      'CuttingfloorAI on a phone: a clip in the viewer, the editing floor, and a Hold to talk button',
    appKind: 'Android app',
    appHead: 'Just talk to it',
    appHow: 'Hold to talk, say the edit, watch it happen.',
    getApp: 'Get the app',
    kaziAlt: 'Big Buck Bunny, as Kazi edits it live',
    live: 'Live',
    kaziKind: 'In the browser',
    kaziHead: 'Try Kazi now',
    kaziHow: 'No install. Kazi edits a sample clip while you watch.',
  },
  es: {
    aria: 'Dos formas de empezar en Android',
    label: 'Dos formas de empezar · en este teléfono',
    appAlt:
      'CuttingfloorAI en un teléfono: un clip en el visor, la mesa de edición y un botón “Hold to talk”',
    appKind: 'App para Android',
    appHead: 'Solo háblale',
    appHow: 'Mantén presionado, di qué quieres editar y mira cómo se hace.',
    getApp: 'Descarga la app',
    kaziAlt: 'Big Buck Bunny, mientras Kazi lo edita en vivo',
    live: 'En vivo',
    kaziKind: 'En el navegador',
    kaziHead: 'Prueba Kazi ya',
    kaziHow: 'Sin instalar nada. Kazi edita un clip de muestra mientras miras.',
  },
  ar: {
    aria: 'طريقتان للبدء على Android',
    label: 'طريقتان للبدء · على هذا الهاتف',
    appAlt: 'CuttingfloorAI على هاتف: مقطع في العارض، ومساحة المونتاج، وزر «Hold to talk»',
    appKind: 'تطبيق Android',
    appHead: 'تحدّث إليه، وهذا كل شيء',
    appHow: 'اضغط مطوّلاً وقل التعديل الذي تريده، وشاهده يُنفَّذ أمامك.',
    getApp: 'حمّل التطبيق',
    kaziAlt: 'Big Buck Bunny أثناء مونتاجه مباشرة في Kazi',
    live: 'مباشر',
    kaziKind: 'في المتصفح',
    kaziHead: 'جرّب Kazi الآن',
    kaziHow: 'بلا تثبيت. Kazi يعدّل مقطعاً تجريبياً وأنت تشاهد.',
  },
  fr: {
    aria: 'Deux façons de commencer sur Android',
    label: 'Deux façons de commencer · sur ce téléphone',
    appAlt:
      'CuttingfloorAI sur un téléphone : un clip dans le lecteur, la table de montage et un bouton « Hold to talk »',
    appKind: 'App Android',
    appHead: 'Parlez-lui, tout simplement',
    appHow: 'Maintenez appuyé pour parler, décrivez le montage, et regardez-le se faire.',
    getApp: 'Télécharger l’app',
    kaziAlt: 'Big Buck Bunny, monté en direct par Kazi',
    live: 'En direct',
    kaziKind: 'Dans le navigateur',
    kaziHead: 'Essayez Kazi maintenant',
    kaziHow: 'Rien à installer. Kazi monte un clip d’exemple sous vos yeux.',
  },
  pt: {
    aria: 'Dois jeitos de começar no Android',
    label: 'Dois jeitos de começar · neste celular',
    appAlt:
      'CuttingfloorAI num celular: um clipe no visualizador, a mesa de edição e um botão “Hold to talk”',
    appKind: 'App para Android',
    appHead: 'É só falar',
    appHow: 'Segure para falar, diga a edição e veja acontecer.',
    getApp: 'Baixar o app',
    kaziAlt: 'Big Buck Bunny, editado ao vivo pelo Kazi',
    live: 'Ao vivo',
    kaziKind: 'No navegador',
    kaziHead: 'Teste o Kazi agora',
    kaziHow: 'Sem instalar nada. O Kazi edita um clipe de exemplo enquanto você assiste.',
  },
  th: {
    aria: 'เริ่มได้ 2 ทางบน Android',
    label: 'เริ่มได้ 2 ทาง · บนมือถือเครื่องนี้',
    appAlt: 'CuttingfloorAI บนมือถือ: คลิปในหน้าดูวิดีโอ พื้นที่ตัดต่อ และปุ่ม “Hold to talk”',
    appKind: 'แอป Android',
    appHead: 'แค่พูดสั่ง',
    appHow: 'กดค้างแล้วพูด บอกสิ่งที่อยากตัดต่อ แล้วดูมันทำให้',
    getApp: 'โหลดแอป',
    kaziAlt: 'Big Buck Bunny ขณะที่ Kazi ตัดต่อสด ๆ',
    live: 'สด',
    kaziKind: 'ในเบราว์เซอร์',
    kaziHead: 'ลอง Kazi ตอนนี้',
    kaziHow: 'ไม่ต้องติดตั้ง Kazi ตัดต่อคลิปตัวอย่างให้คุณดูสด ๆ',
  },
};

/**
 * The app beside Kazi. `kazi` is the Kazi tile's action, a link or a button with class
 * `way-go`; `always` shows it on any device (a page that already knows it's Android).
 */
export function AndroidWays({
  place,
  kazi,
  always = false,
  lang = 'en',
}: {
  place: string;
  kazi: ReactNode;
  always?: boolean;
  lang?: SiteLang;
}) {
  const t = TEXT[lang];
  return (
    <section className="ways" aria-label={t.aria} {...onlyAndroid(always)}>
      <span className="label">{t.label}</span>
      <div className="ways-row">
        <div className="way way-app">
          <span className="way-phone">
            <img src="/android/app.webp" width={720} height={1003} alt={t.appAlt} />
          </span>
          <span className="label way-kind">{t.appKind}</span>
          <b className="way-head">{t.appHead}</b>
          <small>{t.appHow}</small>
          <a
            className="way-go way-go-key"
            href={playUrl(place)}
            rel="noopener"
            data-track={`Android: Google Play: ${place}`}
          >
            {t.getApp}
          </a>
        </div>
        <div className="way">
          <span className="way-shot">
            <img src="/demo/live/ending.jpg" width={640} height={360} alt={t.kaziAlt} />
            <span className="live-card-dot">{t.live}</span>
          </span>
          <span className="label way-kind">{t.kaziKind}</span>
          <b className="way-head">{t.kaziHead}</b>
          <small>{t.kaziHow}</small>
          {kazi}
        </div>
      </div>
    </section>
  );
}
