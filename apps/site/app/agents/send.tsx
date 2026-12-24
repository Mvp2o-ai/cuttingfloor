'use client';

import type { Lang } from '../../content/langs.ts';
import { kaziUrl } from '../kazi.tsx';

// Not seo.ts: it pulls the pricing and tool tables into the browser bundle.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://cuttingfloor.ai';

// Most agents add a server only on a computer, and many visitors arrive on a phone (from the
// ChatGPT app). Two ways forward from there: Kazi, which works on a phone and opens on a sample
// clip edited live on cuttingfloor (Kazi's share link), or sending the setup page to themselves for later (the phone's share sheet where
// there is one, else an email). Shown on touch screens only (globals.css).

const TEXT = {
  en: {
    lead: (app?: string) =>
      `On your phone? ${app ?? 'Most apps'} ${app ? 'adds' : 'add'} cuttingfloor on a computer.`,
    kazi: 'Try it now in Kazi, free',
    kaziHow: 'Kazi works on your phone and opens with a sample clip and edits it on cuttingfloor.',
    later: 'Or set it up later:',
    button: 'Send me the setup',
    subject: 'Set up cuttingfloor',
    body: 'Connect cuttingfloor to Kazi, ChatGPT or Claude:',
  },
  es: {
    lead: (app?: string) =>
      `¿Estás en el teléfono? ${app ?? 'Casi todas las apps'} ${app ? 'agrega' : 'agregan'} cuttingfloor desde la computadora.`,
    kazi: 'Pruébalo ya en Kazi, gratis',
    kaziHow:
      'Kazi funciona en el teléfono y abre con un clip de muestra, editado con cuttingfloor mientras miras.',
    later: 'O configúralo después:',
    button: 'Mandarme las instrucciones',
    subject: 'Configurar cuttingfloor',
    body: 'Conecta cuttingfloor a Kazi, ChatGPT o Claude:',
  },
  ar: {
    lead: (app?: string) =>
      app
        ? `على هاتفك؟ إضافة cuttingfloor إلى ${app} تتم من الحاسوب.`
        : 'على هاتفك؟ في معظم التطبيقات تتم إضافة cuttingfloor من الحاسوب.',
    kazi: 'جرّبه الآن في Kazi، مجاناً',
    kaziHow: 'Kazi يعمل على هاتفك، ويفتح بمقطع تجريبي يعدّله على cuttingfloor أمامك.',
    later: 'أو اضبطه لاحقاً:',
    button: 'أرسل لي خطوات الإعداد',
    subject: 'إعداد cuttingfloor',
    body: 'استخدم cuttingfloor في Kazi، أو اربطه بـ ChatGPT أو Claude:',
  },
};

export function SendToSelf({ lang = 'en', app }: { lang?: Lang; app?: string }) {
  const t = TEXT[lang];
  const url = `${SITE_URL}/connect`;
  const mail = `mailto:?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(`${t.body} ${url}`)}`;
  return (
    <div className="send-later">
      <p className="wt-links">
        {t.lead(app)}{' '}
        <a
          className="copy"
          href={kaziUrl('phone')}
          rel="noopener"
          data-track={app ? `Try in Kazi: ${app}` : 'Try in Kazi'}
        >
          {t.kazi}
        </a>
      </p>
      <p className="wt-links">{t.kaziHow}</p>
      <p className="wt-links">
        {t.later}{' '}
        <a
          className="copy"
          href={mail}
          data-track="Send me the setup"
          onClick={(event) => {
            if (!navigator.share) return;
            event.preventDefault();
            navigator.share({ title: t.subject, text: t.body, url }).catch(() => {});
          }}
        >
          {t.button}
        </a>
      </p>
    </div>
  );
}
