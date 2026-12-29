import type { Lang } from '../content/langs.ts';
import { NOT_FROM_AGENT } from './from.tsx';

// Kazi's share links: one per page, so Kazi knows where a visitor came from. Each opens a guest
// chat with a sample clip loaded and cuttingfloor editing it, then offers sign-up. Codes come from
// Kazi and never move; what each opens is Kazi's to change.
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

export function kaziUrl(place: KaziPlace) {
  return `https://app.apifunnel.ai/s/${KAZI_LINKS[place]}`;
}

/** A demo's place; a demo Kazi has no link for gets the home one. */
export function demoPlace(id: string): KaziPlace {
  const place = `demo-${id}`;
  return place in KAZI_LINKS ? (place as KaziPlace) : 'home';
}

const TEXT = {
  en: {
    link: 'Try it live in Kazi, free',
    how: 'Kazi is our own AI agent, on your phone or computer. It opens with a sample clip and edits it on cuttingfloor.',
  },
  es: {
    link: 'Pruébalo en vivo en Kazi, gratis',
    how: 'Kazi es nuestro propio agente de IA, en el teléfono o la computadora. Abre con un clip de muestra y lo edita con cuttingfloor mientras miras.',
  },
  ar: {
    link: 'جرّبه مباشرة في Kazi، مجاناً',
    how: 'Kazi هو مساعدنا الذكي، على هاتفك أو حاسوبك. يفتح بمقطع تجريبي ويعدّله على cuttingfloor أمامك.',
  },
  fr: {
    link: 'Essayez en direct dans Kazi, gratuitement',
    how: 'Kazi est notre propre assistant IA, sur téléphone ou ordinateur. Il s’ouvre sur un clip d’exemple et le monte avec cuttingfloor sous vos yeux.',
  },
  pt: {
    link: 'Teste ao vivo no Kazi, grátis',
    how: 'O Kazi é o nosso próprio assistente de IA, no celular ou no computador. Ele abre com um clipe de exemplo e edita no cuttingfloor enquanto você assiste.',
  },
  th: {
    link: 'ลองสดใน Kazi ฟรี',
    how: 'Kazi คือผู้ช่วย AI ของเราเอง ใช้ได้ทั้งบนมือถือและคอมพิวเตอร์ เปิดมาพร้อมคลิปตัวอย่างและตัดต่อด้วย cuttingfloor ให้คุณดูสด ๆ',
  },
  ur: {
    link: 'Kazi میں مفت لائیو آزمائیں',
    how: 'Kazi ہمارا اپنا AI اسسٹنٹ ہے، فون یا کمپیوٹر پر۔ یہ ایک نمونہ کلپ کے ساتھ کھلتا ہے اور اسے آپ کے سامنے cuttingfloor پر ایڈٹ کرتا ہے۔',
  },
};

/** A link to try cuttingfloor in Kazi now, from `place`. */
export function TryKazi({
  place,
  lang = 'en',
  label,
}: {
  place: KaziPlace;
  lang?: Lang;
  label?: string;
}) {
  const t = TEXT[lang];
  return (
    <div className="try-kazi" {...NOT_FROM_AGENT}>
      <a
        className="link-big"
        href={kaziUrl(place)}
        rel="noopener"
        data-track={`Try in Kazi: ${place}`}
      >
        {label ?? t.link}
      </a>
      <p className="try-kazi-how">{t.how}</p>
    </div>
  );
}
