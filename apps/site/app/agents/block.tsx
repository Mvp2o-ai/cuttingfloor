import { AGENTS } from '../../content/agents.ts';
import { CLIENTS } from '../../content/clients.ts';
import type { Lang } from '../../content/guides.ts';
import { APPS } from '../connect-now.tsx';
import { NOT_FROM_AGENT } from '../from.tsx';
import { McpAddress } from '../mcp-address.tsx';
import { SendToSelf } from './send.tsx';

// "Do it from your agent": Kazi, ChatGPT and Claude side by side, each with its one-line setup and
// its own page, under the address they all paste. Kazi leads, where asking is the whole setup;
// ChatGPT and Claude take a few clicks on a computer. Job pages, walkthroughs and the demos
// hub end with it, so every job names every agent. The English setup lines are the home page's,
// from clients.ts; the Spanish ones keep each app's own button names in English, as the apps show
// them. The last line says how the video gets in: ChatGPT takes a file attached in the chat; the
// others give an upload link (media.upload).

const ORDER = ['kazi', 'chatgpt', 'claude'] as const;

// Each app's setup line in the other languages, by agent slug.
const HOW: Record<Exclude<Lang, 'en'>, Record<string, string>> = {
  es: {
    kazi: 'cuttingfloor ya viene integrado en Kazi: no hay nada que conectar. Abre Kazi (app.apifunnel.ai) y pide la edición. La dirección del servidor es solo para otras apps, como ChatGPT y Claude.',
    claude:
      'Plugins → Add → Add custom connector. Pega la dirección, elige OAuth y pulsa Sign in cuando lo pida.',
    chatgpt:
      'chatgpt.com/plugins → Add → Add custom MCP server. Pega la dirección (la autenticación ya es OAuth) y luego Create as a plugin.',
  },
  ar: {
    kazi: 'cuttingfloor مدمج في Kazi، فلا شيء تحتاج إلى ربطه: افتح Kazi (app.apifunnel.ai) واطلب التعديل. عنوان الخادم مخصص فقط للتطبيقات الأخرى مثل ChatGPT وClaude.',
    claude:
      'افتح Plugins، ثم Add، ثم Add custom connector. الصق العنوان، واختر OAuth، واضغط Sign in عند الحاجة.',
    chatgpt:
      'افتح chatgpt.com/plugins، ثم Add، ثم Add custom MCP server. الصق العنوان (المصادقة OAuth مضبوطة مسبقاً)، ثم اضغط Create as a plugin.',
  },
  fr: {
    kazi: 'cuttingfloor est intégré à Kazi : rien à connecter. Ouvrez Kazi (app.apifunnel.ai) et demandez votre montage. L’adresse du serveur ne sert qu’aux autres apps, comme ChatGPT et Claude.',
    claude:
      'Plugins → Add → Add custom connector. Collez l’adresse, choisissez OAuth, puis cliquez sur Sign in quand c’est demandé.',
    chatgpt:
      'chatgpt.com/plugins → Add → Add custom MCP server. Collez l’adresse (l’authentification est déjà réglée sur OAuth), puis cliquez sur Create as a plugin.',
  },
  pt: {
    kazi: 'O cuttingfloor já vem integrado ao Kazi: não há nada para conectar. Abra o Kazi (app.apifunnel.ai) e peça a edição. O endereço do servidor é só para outros apps, como ChatGPT e Claude.',
    claude:
      'Plugins → Add → Add custom connector. Cole o endereço, escolha OAuth e clique em Sign in quando aparecer.',
    chatgpt:
      'chatgpt.com/plugins → Add → Add custom MCP server. Cole o endereço (a autenticação já é OAuth) e depois clique em Create as a plugin.',
  },
  th: {
    kazi: 'cuttingfloor มีอยู่ใน Kazi แล้ว ไม่ต้องเชื่อมต่ออะไร เปิด Kazi (app.apifunnel.ai) แล้วบอกสิ่งที่อยากให้ตัดต่อ URL เซิร์ฟเวอร์ใช้กับแอปอื่นเท่านั้น เช่น ChatGPT และ Claude',
    claude:
      'ไปที่ Plugins → Add → Add custom connector แล้ววาง URL เลือก OAuth แล้วกด Sign in เมื่อระบบถาม',
    chatgpt:
      'ไปที่ chatgpt.com/plugins → Add → Add custom MCP server แล้ววาง URL (ตั้งค่าการยืนยันตัวตนเป็น OAuth ไว้แล้ว) แล้วกด Create as a plugin',
  },
  ur: {
    kazi: 'cuttingfloor پہلے سے Kazi میں موجود ہے، کچھ جوڑنے کی ضرورت نہیں: Kazi (app.apifunnel.ai) کھولیں اور ایڈیٹنگ کا کہیں۔ سرور کا پتہ صرف دوسری ایپس کے لیے ہے، جیسے ChatGPT اور Claude۔',
    claude:
      'Plugins کھولیں، پھر Add، پھر Add custom connector۔ پتہ پیسٹ کریں، OAuth چنیں، اور ضرورت ہو تو Sign in دبائیں۔',
    chatgpt:
      'chatgpt.com/plugins کھولیں، پھر Add، پھر Add custom MCP server۔ پتہ پیسٹ کریں (تصدیق کا طریقہ پہلے سے OAuth پر ہے)، پھر Create as a plugin دبائیں۔',
  },
};

const TEXT: Record<
  Lang,
  {
    label: string;
    heading: string;
    page: (name: string) => string;
    video: string;
    more: string;
    connect: string;
  }
> = {
  en: {
    label: 'Do it from your agent',
    heading: 'Kazi, ChatGPT or Claude.',
    page: (name: string) => `Edit with ${name}`,
    video:
      'Then send your video: attach it in the chat in ChatGPT, or your AI gives you a link to send it from your phone or computer.',
    more: 'Claude Code, Codex, Cursor and any other MCP app:',
    connect: 'every setup',
  },
  es: {
    label: 'Hazlo desde tu agente',
    heading: 'Kazi, ChatGPT o Claude.',
    page: (name: string) => `Editar con ${name} (en inglés)`,
    video:
      'Luego manda tu video: adjúntalo en el chat en ChatGPT, o tu IA te da un enlace para mandarlo desde el teléfono o la computadora.',
    more: 'Claude Code, Codex, Cursor y cualquier otra app con MCP:',
    connect: 'todas las instrucciones',
  },
  ar: {
    label: 'استخدمه من مساعدك',
    heading: 'Kazi أو ChatGPT أو Claude.',
    page: (name: string) => `عدّل باستخدام ${name} (بالإنجليزية)`,
    video:
      'ثم أرسل الفيديو: أرفقه في المحادثة في ChatGPT، أو يعطيك مساعدك رابطاً ترفع منه الفيديو من هاتفك أو حاسوبك.',
    more: 'Claude Code وCodex وCursor وأي تطبيق آخر يدعم MCP:',
    connect: 'كل طرق الإعداد',
  },
  fr: {
    label: 'Depuis votre assistant',
    heading: 'Kazi, ChatGPT ou Claude.',
    page: (name: string) => `Monter avec ${name} (en anglais)`,
    video:
      'Ensuite, envoyez votre vidéo : joignez-la dans la conversation sur ChatGPT, ou votre assistant vous donne un lien pour l’envoyer depuis votre téléphone ou votre ordinateur.',
    more: 'Claude Code, Codex, Cursor et toute autre app compatible MCP :',
    connect: 'toutes les méthodes de connexion',
  },
  pt: {
    label: 'Faça pelo seu assistente',
    heading: 'Kazi, ChatGPT ou Claude.',
    page: (name: string) => `Editar com ${name} (em inglês)`,
    video:
      'Depois mande seu vídeo: anexe o vídeo à conversa no ChatGPT, ou seu assistente te dá um link para enviar do celular ou do computador.',
    more: 'Claude Code, Codex, Cursor e qualquer outro app com MCP:',
    connect: 'todas as formas de conectar',
  },
  th: {
    label: 'ทำจากผู้ช่วย AI ของคุณ',
    heading: 'Kazi, ChatGPT หรือ Claude',
    page: (name: string) => `ตัดต่อด้วย ${name} (ภาษาอังกฤษ)`,
    video:
      'จากนั้นส่งวิดีโอของคุณ จะแนบไฟล์ในแชท ChatGPT เลยก็ได้ หรือให้ผู้ช่วยส่งลิงก์มาให้ แล้วอัปโหลดจากมือถือหรือคอมพิวเตอร์',
    more: 'Claude Code, Codex, Cursor และแอปอื่นที่รองรับ MCP:',
    connect: 'วิธีเชื่อมต่อทั้งหมด',
  },
  ur: {
    label: 'اپنے اسسٹنٹ سے کریں',
    heading: 'Kazi،‏ ChatGPT یا Claude۔',
    page: (name: string) => `${name} کے ساتھ ایڈٹ کریں (انگریزی میں)`,
    video:
      'پھر اپنی ویڈیو بھیجیں: ChatGPT پر اسے سیدھا چیٹ میں اٹیچ کریں، یا آپ کا اسسٹنٹ آپ کو ایک لنک دے گا جس سے آپ فون یا کمپیوٹر سے ویڈیو اپ لوڈ کر سکتے ہیں۔',
    more: 'Claude Code،‏ Codex،‏ Cursor اور MCP والی کوئی بھی دوسری ایپ:',
    connect: 'سیٹ اپ کے تمام طریقے',
  },
};

export function AgentBlock({ lang = 'en', n }: { lang?: Lang; n?: string }) {
  const t = TEXT[lang];
  const agents = ORDER.flatMap((slug) => AGENTS.filter((a) => a.slug === slug));
  return (
    <section className="cell" id="agents">
      <div className="head">
        <span className="label">
          {n ? `${n} / ` : ''}
          {t.label}
        </span>
        <h2 className="display">{t.heading}</h2>
      </div>
      <McpAddress track="Copy: MCP address (agents)" />
      <ol className="ledger">
        {agents.map((a, i) => {
          const c = CLIENTS.find((x) => x.slug === a.slug);
          return (
            <li key={a.slug}>
              <span className="n">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="agent-app">
                {APPS.find((x) => x.slug === a.slug)?.mark}
                <span translate="no" className={a.slug === 'kazi' ? 'kazi-word' : undefined}>
                  {a.name}
                </span>
              </h3>
              <p>
                {lang === 'en' ? c?.home?.how : HOW[lang][a.slug]}{' '}
                <a href={`/agents/${a.slug}`} data-track={`Agent block: ${a.name}`}>
                  {t.page(a.name)}
                </a>
              </p>
            </li>
          );
        })}
      </ol>
      <p className="wt-links">{t.video}</p>
      <p className="wt-links">
        {t.more} <a href="/connect">{t.connect}</a>
      </p>
      {/* A visitor from ChatGPT or Claude already has this at the top (live-card.tsx). */}
      <div {...NOT_FROM_AGENT}>
        <SendToSelf lang={lang} />
      </div>
    </section>
  );
}
