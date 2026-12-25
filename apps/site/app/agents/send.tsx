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
  fr: {
    lead: (app?: string) =>
      app
        ? `Sur votre téléphone ? ${app} ajoute cuttingfloor depuis un ordinateur.`
        : 'Sur votre téléphone ? La plupart des apps ajoutent cuttingfloor depuis un ordinateur.',
    kazi: 'Essayez maintenant dans Kazi, gratuitement',
    kaziHow:
      'Kazi marche sur votre téléphone et s’ouvre sur un clip d’exemple qu’il monte avec cuttingfloor sous vos yeux.',
    later: 'Ou configurez-le plus tard :',
    button: 'M’envoyer la configuration',
    subject: 'Configurer cuttingfloor',
    body: 'Utilisez cuttingfloor dans Kazi, ou connectez-le à ChatGPT ou Claude :',
  },
  pt: {
    lead: (app?: string) =>
      app
        ? `No celular? O ${app} adiciona o cuttingfloor pelo computador.`
        : 'No celular? A maioria dos apps adiciona o cuttingfloor pelo computador.',
    kazi: 'Teste agora no Kazi, grátis',
    kaziHow:
      'O Kazi funciona no celular e abre com um clipe de exemplo, editado no cuttingfloor enquanto você assiste.',
    later: 'Ou configure depois:',
    button: 'Me mande a configuração',
    subject: 'Configurar o cuttingfloor',
    body: 'Use o cuttingfloor no Kazi, ou conecte ao ChatGPT ou ao Claude:',
  },
  th: {
    lead: (app?: string) =>
      app
        ? `ใช้มือถืออยู่ใช่ไหม ${app} เพิ่ม cuttingfloor ได้จากคอมพิวเตอร์`
        : 'ใช้มือถืออยู่ใช่ไหม แอปส่วนใหญ่เพิ่ม cuttingfloor ได้จากคอมพิวเตอร์',
    kazi: 'ลองใน Kazi ตอนนี้ ฟรี',
    kaziHow: 'Kazi ใช้บนมือถือได้ และเปิดมาพร้อมคลิปตัวอย่างที่ตัดต่อด้วย cuttingfloor ให้คุณดูสด ๆ',
    later: 'หรือตั้งค่าทีหลัง:',
    button: 'ส่งวิธีตั้งค่าให้ฉัน',
    subject: 'ตั้งค่า cuttingfloor',
    body: 'ใช้ cuttingfloor ใน Kazi หรือเชื่อมต่อกับ ChatGPT หรือ Claude:',
  },
  ur: {
    lead: (app?: string) =>
      app
        ? `فون پر ہیں؟ ${app} میں cuttingfloor کمپیوٹر سے شامل ہوتا ہے۔`
        : 'فون پر ہیں؟ زیادہ تر ایپس میں cuttingfloor کمپیوٹر سے شامل ہوتا ہے۔',
    kazi: 'ابھی Kazi میں مفت آزمائیں',
    kaziHow:
      'Kazi آپ کے فون پر چلتا ہے، اور ایک نمونہ کلپ کے ساتھ کھلتا ہے جسے آپ کے سامنے cuttingfloor پر ایڈٹ کرتا ہے۔',
    later: 'یا بعد میں سیٹ اپ کریں:',
    button: 'مجھے سیٹ اپ بھیجیں',
    subject: 'cuttingfloor کا سیٹ اپ',
    body: 'cuttingfloor کو Kazi میں استعمال کریں، یا ChatGPT یا Claude سے جوڑیں:',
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
