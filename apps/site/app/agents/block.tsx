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
