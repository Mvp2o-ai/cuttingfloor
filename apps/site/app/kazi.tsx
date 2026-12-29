import type { Lang } from '../content/langs.ts';
import { NOT_FROM_AGENT } from './from.tsx';

// Kazi's share links: one per job, and `from` (the page's path) tells Kazi which page a visitor
// came from. Each opens a guest chat with the job's sample and cuttingfloor making it, then offers
// sign-up. Codes come from Kazi and never move; what each opens is Kazi's to change.
export const KAZI_LINKS = {
  home: '2XDlD9QfXx',
  compare: 'Kj1BrrXdfw',
  demos: 'PsFVYwBiOA',
  welcome: 'rAct6z5wAh',
  account: 'u1Mzist24U',
  // The clean copy of one of their videos (/r/<file>/kazi): shows the export the hand-off names.
  'clean-copy': 'kCNPDx4Osu',
  phone: 'LzUOknGmzC',
  'demo-dance': '3RVMAHa4dE',
  'demo-interview': 'UXB19gQxHp',
  'demo-product': 'eYQt1e3b7T',
  'demo-listing': 't9aZ8kHAym',
  'demo-tips': 'pOzd50YORY',
  'demo-jev': 'CV5zUYdD9T',
  'demo-memory': 'YILSUsgTRG',
  'demo-explainer': 'sNyWwyygY9',
  // The sound effects demo flow: a silent Big Buck Bunny scene given its sounds (/sound-effects).
  'sound-effects': 'OIxCH7BbcM',
  // The motion graphics flow: a short script made an animated explainer (/motion-graphics).
  'motion-graphics': 'sNyWwyygY9',
  // The thesis video flow: a presenter's Urdu recording and three slides made a narrated video.
  thesis: 'slPp3HZNBr',
  'demo-thesis': 'slPp3HZNBr',
  // The sports highlights demo flow: a whole game in the viewer, made into a reel to taste.
  'demo-sports': 'qN1JQMzkP4',
  'demo-hoops': 'qN1JQMzkP4',
  // The general demos link: this game is too long to stage as a guest demo flow.
  'demo-eagles': 'PsFVYwBiOA',
  // The general demos link until the stream demo gets a guest chat of its own (every demo link
  // stages the same sample clip today).
  'demo-stream': 'PsFVYwBiOA',
  // The general demos link until the car demo gets a guest chat of its own.
  'demo-car': 'PsFVYwBiOA',
  // The general demos link until the AI short film demo gets a guest chat of its own.
  'demo-film': 'PsFVYwBiOA',
  // The general demos link until the photo promo demo gets a guest chat of its own.
  'demo-promo': 'PsFVYwBiOA',
  // The general demos link until the lyric video demo gets a guest chat of its own.
  'demo-lyric': 'PsFVYwBiOA',
  // The general demos link until the background swap demo gets a guest chat of its own.
  'demo-bgswap': 'PsFVYwBiOA',
  // The general demos link until the client testimonial demo gets a guest chat of its own.
  'demo-testimonial': 'PsFVYwBiOA',
  // The general demos link until the b-roll Reel demo gets a guest chat of its own.
  'demo-broll': 'PsFVYwBiOA',
  // The general demos link until the kids' story demo gets a guest chat of its own.
  'demo-kids': 'PsFVYwBiOA',
  // The general demos link until the music demos get guest chats of their own.
  'demo-talk': 'PsFVYwBiOA',
  'demo-jingle': 'PsFVYwBiOA',
  'demo-trip': 'PsFVYwBiOA',
  'demo-hum': 'PsFVYwBiOA',
  'demo-bark': 'PsFVYwBiOA',
  'demo-layers': 'PsFVYwBiOA',
  // The general demos link until the showcase demo gets a guest chat of its own.
  'demo-roman': 'PsFVYwBiOA',
  // The general demos link until the beach short demo gets a guest chat of its own.
  'demo-shorts': 'PsFVYwBiOA',
  // The general demos link until the holiday short demo gets a guest chat of its own.
  'demo-holiday': 'PsFVYwBiOA',
  // The general demos link until the party video mix demo gets a guest chat of its own.
  'demo-mix': 'PsFVYwBiOA',
} as const satisfies Record<string, string>;

export type KaziPlace = keyof typeof KAZI_LINKS;

/** The link for `place`; `from`, the linking page's path, is recorded by Kazi with the visit. */
export function kaziUrl(place: KaziPlace, from?: string) {
  const url = `https://app.apifunnel.ai/s/${KAZI_LINKS[place]}`;
  return from ? `${url}?from=${encodeURIComponent(from)}` : url;
}

/** A demo's place; a demo Kazi has no link for gets the home one. */
export function demoPlace(id: string): KaziPlace {
  const place = `demo-${id}`;
  return place in KAZI_LINKS ? (place as KaziPlace) : 'home';
}

const TEXT = {
  en: {
    link: 'Try it live in Kazi, free',
    how: 'Kazi is our own AI agent, on your phone or computer. It opens with a sample and makes the video on cuttingfloor.',
  },
  es: {
    link: 'Pruébalo en vivo en Kazi, gratis',
    how: 'Kazi es nuestro propio agente de IA, en el teléfono o la computadora. Abre con una muestra y hace el video con cuttingfloor mientras miras.',
  },
  ar: {
    link: 'جرّبه مباشرة في Kazi، مجاناً',
    how: 'Kazi هو مساعدنا الذكي، على هاتفك أو حاسوبك. يفتح بعيّنة ويصنع الفيديو على cuttingfloor أمامك.',
  },
  fr: {
    link: 'Essayez en direct dans Kazi, gratuitement',
    how: 'Kazi est notre propre assistant IA, sur téléphone ou ordinateur. Il s’ouvre sur un exemple et fait la vidéo avec cuttingfloor sous vos yeux.',
  },
  pt: {
    link: 'Teste ao vivo no Kazi, grátis',
    how: 'O Kazi é o nosso próprio assistente de IA, no celular ou no computador. Ele abre com um exemplo e faz o vídeo no cuttingfloor enquanto você assiste.',
  },
  th: {
    link: 'ลองสดใน Kazi ฟรี',
    how: 'Kazi คือผู้ช่วย AI ของเราเอง ใช้ได้ทั้งบนมือถือและคอมพิวเตอร์ เปิดมาพร้อมตัวอย่างและทำวิดีโอด้วย cuttingfloor ให้คุณดูสด ๆ',
  },
  ur: {
    link: 'Kazi میں مفت لائیو آزمائیں',
    how: 'Kazi ہمارا اپنا AI اسسٹنٹ ہے، فون یا کمپیوٹر پر۔ یہ ایک نمونے کے ساتھ کھلتا ہے اور آپ کے سامنے cuttingfloor پر ویڈیو بناتا ہے۔',
  },
};

/** A link to try cuttingfloor in Kazi now, from `place`. */
export function TryKazi({
  place,
  lang = 'en',
  label,
  from,
}: {
  place: KaziPlace;
  lang?: Lang;
  label?: string;
  /** The linking page's path, recorded by Kazi with the visit. */
  from?: string;
}) {
  const t = TEXT[lang];
  return (
    <div className="try-kazi" {...NOT_FROM_AGENT}>
      <a
        className="link-big"
        href={kaziUrl(place, from)}
        rel="noopener"
        data-track={`Try in Kazi: ${place}`}
      >
        {label ?? t.link}
      </a>
      <p className="try-kazi-how">{t.how}</p>
    </div>
  );
}
