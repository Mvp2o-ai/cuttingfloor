import type { Metadata } from 'next';
import { API_URL } from '../../content/clients.ts';
import { DEMOS } from '../../content/demos.ts';
import {
  type Guide,
  guideLanguages,
  guidePath,
  type Lang,
  translations,
} from '../../content/guides.ts';
import { LANGS, type SiteLang, sitePath } from '../../content/langs.ts';
import { BUILDER_WAYS } from '../../content/ways.ts';
import { AgentBlock } from '../agents/block.tsx';
import { DemoCards } from '../demos/cards.tsx';
import { WayCard } from '../how-to-connect/card.tsx';
import { TryKazi } from '../kazi.tsx';
import { LiveCard } from '../live-card.tsx';
import { SITE_URL } from '../seo.ts';
import { Breadcrumbs, Footer, formatDate, JsonLd, Nav, SIGN_UP } from '../shell.tsx';
import { ToolCalls } from '../tool-calls.tsx';
import { Copy } from '../walkthroughs/copy.tsx';

// One template for every guide, English (/guides/<slug>) or another language (/<lang>/<slug>).
// Nothing here knows which guide it is showing; the words around the data come in the guide's
// language, and the page runs in its direction (right to left for Arabic and Urdu). An
// engineers' guide (audience 'builder') shows the ways to call the API where others show the
// agents, and asks for a key rather than offering the live demo.

const TEXT: Record<
  Lang,
  {
    label: string;
    home: string;
    updated: string;
    start: string;
    watch: string;
    steps: string;
    stepsHead: string;
    prompt: string;
    promptHead: string;
    typed: string;
    copy: string;
    clip: string;
    copyLink: string;
    demos: string;
    demosHead: string;
    demosNote?: string;
    questions: string;
    asked: string;
  }
> = {
  en: {
    label: 'Guide',
    home: 'Home',
    updated: 'Updated',
    start: 'Start free',
    watch: 'Watch it edit',
    steps: 'How',
    stepsHead: 'Four steps, all in words.',
    prompt: 'Say',
    promptHead: 'What to type.',
    typed: 'Paste it into your agent, or say it your way',
    copy: 'Copy prompt',
    clip: 'No video of your own handy? Send your agent this clip with the prompt:',
    copyLink: 'Copy link',
    demos: 'Watch',
    demosHead: 'Real edits, real agents.',
    questions: 'Questions',
    asked: 'Asked.',
  },
  es: {
    label: 'Guía',
    home: 'Inicio',
    updated: 'Actualizado el',
    start: 'Empieza gratis',
    watch: 'Míralo editar',
    steps: 'Cómo',
    stepsHead: 'Cuatro pasos, todo con palabras.',
    prompt: 'Qué decir',
    promptHead: 'Qué escribir.',
    typed: 'Pégalo en tu agente, o dilo a tu manera',
    copy: 'Copiar',
    clip: '¿No tienes un video a mano? Manda este clip a tu agente con el texto:',
    copyLink: 'Copiar enlace',
    demos: 'Ejemplos',
    demosHead: 'Ediciones reales, agentes reales.',
    demosNote:
      'El primer ejemplo es en español; los demás están en inglés y funcionan igual con un video en español.',
    questions: 'Preguntas',
    asked: 'Preguntas frecuentes.',
  },
  ar: {
    label: 'دليل',
    home: 'الرئيسية',
    updated: 'آخر تحديث',
    start: 'ابدأ مجاناً',
    watch: 'شاهد المونتاج',
    steps: 'الطريقة',
    stepsHead: 'خطوات قليلة، كلها بالكلام.',
    prompt: 'ماذا تقول',
    promptHead: 'ما تكتبه.',
    typed: 'الصقه في مساعدك، أو قله بطريقتك',
    copy: 'نسخ',
    clip: 'ليس معك فيديو الآن؟ أرسل هذا المقطع إلى مساعدك مع النص:',
    copyLink: 'نسخ الرابط',
    demos: 'أمثلة',
    demosHead: 'مونتاج حقيقي، بمساعدين حقيقيين.',
    demosNote: 'الأمثلة بالإنجليزية، لكن الطريقة نفسها تنجح مع فيديو بالعربية.',
    questions: 'أسئلة',
    asked: 'أسئلة شائعة.',
  },
  fr: {
    label: 'Guide',
    home: 'Accueil',
    updated: 'Mis à jour le',
    start: 'Commencer gratuitement',
    watch: 'Voir le montage',
    steps: 'Étapes',
    stepsHead: 'Quelques étapes, rien qu’avec des mots.',
    prompt: 'Que dire',
    promptHead: 'Ce qu’il faut écrire.',
    typed: 'Collez-le dans votre assistant, ou dites-le à votre façon',
    copy: 'Copier',
    clip: 'Pas de vidéo sous la main ? Envoyez ce clip à votre assistant avec le texte :',
    copyLink: 'Copier le lien',
    demos: 'Exemples',
    demosHead: 'De vrais montages, de vrais assistants.',
    demosNote:
      'Les exemples sont en anglais et marchent de la même façon avec une vidéo en français.',
    questions: 'Questions',
    asked: 'Questions fréquentes.',
  },
  pt: {
    label: 'Guia',
    home: 'Início',
    updated: 'Atualizado em',
    start: 'Comece grátis',
    watch: 'Veja ao vivo',
    steps: 'Como fazer',
    stepsHead: 'Poucos passos, é só pedir.',
    prompt: 'O que pedir',
    promptHead: 'O que escrever.',
    typed: 'Cole no seu assistente ou diga do seu jeito',
    copy: 'Copiar',
    clip: 'Não tem um vídeo à mão? Mande este clipe para o seu assistente com o texto:',
    copyLink: 'Copiar link',
    demos: 'Exemplos',
    demosHead: 'Edições reais, assistentes reais.',
    demosNote: 'Os exemplos estão em inglês e funcionam do mesmo jeito com um vídeo em português.',
    questions: 'Perguntas',
    asked: 'Perguntas frequentes.',
  },
  th: {
    label: 'คู่มือ',
    home: 'หน้าแรก',
    updated: 'อัปเดตเมื่อ',
    start: 'เริ่มใช้ฟรี',
    watch: 'ดูการตัดต่อ',
    steps: 'วิธีทำ',
    stepsHead: 'ไม่กี่ขั้นตอน แค่พิมพ์หรือพูดบอก',
    prompt: 'พิมพ์ว่าอะไรดี',
    promptHead: 'ข้อความสั่งงาน',
    typed: 'วางในผู้ช่วย AI ของคุณ หรือพูดในแบบของคุณเอง',
    copy: 'คัดลอก',
    clip: 'ยังไม่มีวิดีโอของตัวเองใช่ไหม ส่งคลิปนี้ให้ผู้ช่วยของคุณพร้อมข้อความ:',
    copyLink: 'คัดลอกลิงก์',
    demos: 'ตัวอย่าง',
    demosHead: 'งานตัดต่อจริง ผู้ช่วยจริง',
    demosNote: 'ตัวอย่างเป็นภาษาอังกฤษ แต่ใช้วิธีเดียวกันได้กับวิดีโอภาษาไทย',
    questions: 'คำถาม',
    asked: 'คำถามที่พบบ่อย',
  },
  ur: {
    label: 'رہنما',
    home: 'ہوم',
    updated: 'اپ ڈیٹ',
    start: 'مفت شروع کریں',
    watch: 'ایڈیٹنگ دیکھیں',
    steps: 'طریقہ',
    stepsHead: 'چند قدم، سب کچھ بات چیت میں۔',
    prompt: 'کیا کہیں',
    promptHead: 'اپنے اسسٹنٹ سے کیا کہیں۔',
    typed: 'اسے اپنے اسسٹنٹ میں پیسٹ کریں، یا اپنے انداز میں کہیں',
    copy: 'کاپی کریں',
    clip: 'آپ کے پاس ابھی ویڈیو نہیں؟ یہ کلپ پرامپٹ کے ساتھ اپنے اسسٹنٹ کو بھیجیں:',
    copyLink: 'لنک کاپی کریں',
    demos: 'مثالیں',
    demosHead: 'اصلی ایڈیٹنگ، اصلی اسسٹنٹ۔',
    demosNote: 'مثالیں انگریزی میں ہیں، لیکن یہی طریقہ اردو ویڈیو کے ساتھ بھی کام کرتا ہے۔',
    questions: 'سوالات',
    asked: 'عام سوالات۔',
  },
};

export function guideMetadata(g: Guide): Metadata {
  const path = guidePath(g);
  const languages = guideLanguages(g);
  return {
    title: g.metaTitle,
    description: g.metaDescription,
    alternates: { canonical: path, languages, types: { 'text/markdown': `${path}.md` } },
    openGraph: {
      type: 'article',
      url: path,
      title: g.metaTitle,
      description: g.metaDescription,
      locale: LANGS[g.lang].locale,
    },
  };
}

/** The words an engineers' guide uses in place of the creators' ones (English only). */
const BUILDER = {
  stepsHead: 'Four steps.',
  typed: 'Paste it into your coding agent (Claude Code, Cursor, Codex), or say it your way',
  ways: 'Call it',
  waysHead: 'One REST API, two ways in.',
};

function BuilderWays({ n }: { n: string }) {
  return (
    <section className="cell hc-builders">
      <div className="head">
        <span className="label">
          {n} / {BUILDER.ways}
        </span>
        <h2 className="display">{BUILDER.waysHead}</h2>
      </div>
      <ul className="hc-grid hc-grid-two">
        {BUILDER_WAYS.map((w) => (
          <WayCard key={w.id} way={w} />
        ))}
      </ul>
    </section>
  );
}

/** Blocks only in English (the live card, demo cards, footer) keep English and its direction. */
function English({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  if (lang === 'en') return children;
  return (
    <div lang="en" dir="ltr" style={{ display: 'contents' }}>
      {children}
    </div>
  );
}

export function GuideView({ g }: { g: Guide }) {
  const builder = g.audience === 'builder';
  const t = builder
    ? { ...TEXT[g.lang], stepsHead: BUILDER.stepsHead, typed: BUILDER.typed }
    : TEXT[g.lang];
  const path = guidePath(g);
  const demos = g.demos.flatMap((slug) => DEMOS.filter((d) => d.slug === slug));
  // Sections are numbered in the order they show; tool calls and demos only when the guide has them.
  const shown = ['tools', 'agent', 'demos', 'questions'].filter(
    (k) => (k !== 'tools' || g.tools) && (k !== 'demos' || demos.length),
  );
  const at = (k: string) => String(shown.indexOf(k) + 3).padStart(2, '0');
  const others = translations(g).filter((x) => x !== g);
  // The nav and footer come in the site's languages; a guide-only language (Urdu) keeps English.
  const site = LANGS[g.lang].site ? (g.lang as SiteLang) : undefined;
  const languages = guideLanguages(g);
  return (
    <>
      <JsonLd data={howTo(g)} />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          inLanguage: g.lang,
          mainEntity: g.faqs.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
          })),
        }}
      />
      <Nav lang={site} current={g.lang} languages={languages} />
      <main className="frame wt" lang={g.lang} dir={LANGS[g.lang].dir}>
        <section className="cell wt-head marks">
          <span className="mark-b" />
          <Breadcrumbs
            trail={[{ name: g.title, href: path }]}
            home={t.home}
            homeHref={sitePath('/', g.lang)}
          />
          <span className="label">{t.label}</span>
          <h1 className="display">{g.title}</h1>
          <p className="lede wt-answer">{g.answer}</p>
          {g.live && <TryKazi place={g.live} lang={g.lang} from={path} />}
          {!builder && (
            <English lang={g.lang}>
              <LiveCard />
            </English>
          )}
          <p className="wt-byline">
            {t.updated} <time dateTime={g.updated}>{formatDate(g.updated, g.lang)}</time> · Ken
            Wiltshire
            {others.map((x) => (
              <span key={x.lang}>
                {' · '}
                <a href={guidePath(x)} hrefLang={x.lang} lang={x.lang} dir={LANGS[x.lang].dir}>
                  {LANGS[x.lang].name}
                </a>
              </span>
            ))}
          </p>
          <div className="actions">
            {builder ? (
              <>
                <a className="link-big" href="/account#api-keys">
                  Make an API key
                </a>
                <a className="link-big quiet" href={`${API_URL}/openapi.json`} rel="noopener">
                  OpenAPI spec
                </a>
              </>
            ) : (
              <>
                <a className="link-big" href={SIGN_UP}>
                  {t.start}
                </a>
                <a className="link-big quiet" href="/demos">
                  {t.watch}
                </a>
              </>
            )}
          </div>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">01 / {t.steps}</span>
            <h2 className="display">{t.stepsHead}</h2>
          </div>
          <ol className="ledger">
            {g.steps.map((s, i) => (
              <li key={s.title}>
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="cell">
          <div className="head">
            <span className="label">02 / {t.prompt}</span>
            <h2 className="lede">{t.promptHead}</h2>
          </div>
          <figure className="wt-prompt">
            <pre>{g.prompt}</pre>
            <figcaption>
              <span className="label">{t.typed}</span>
              <Copy text={g.prompt} label={t.copy} />
            </figcaption>
          </figure>
          {g.clip && (
            <p className="wt-links">
              {t.clip} <a href={g.clip}>{`${SITE_URL}${g.clip}`}</a>{' '}
              <Copy text={`${SITE_URL}${g.clip}`} label={t.copyLink} />
            </p>
          )}
        </section>

        {g.tools && <ToolCalls tools={g.tools} lang={g.lang} n={at('tools')} />}

        {builder ? <BuilderWays n={at('agent')} /> : <AgentBlock lang={g.lang} n={at('agent')} />}

        {demos.length > 0 && (
          <section className="cell">
            <div className="head">
              <span className="label">
                {at('demos')} / {t.demos}
              </span>
              <div>
                <h2 className="display">{t.demosHead}</h2>
                {t.demosNote && <p className="compare-lede">{t.demosNote}</p>}
              </div>
            </div>
            <English lang={g.lang}>
              <DemoCards demos={demos} />
            </English>
          </section>
        )}

        <section className="cell">
          <div className="head">
            <span className="label">
              {at('questions')} / {t.questions}
            </span>
            <h2 className="display">{t.asked}</h2>
          </div>
          <div className="faq">
            {g.faqs.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
        {site ? (
          <Footer lang={site} languages={languages} />
        ) : (
          <English lang={g.lang}>
            <Footer current={g.lang} languages={languages} />
          </English>
        )}
      </main>
    </>
  );
}

function howTo(g: Guide) {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: g.title,
    description: g.metaDescription,
    inLanguage: g.lang,
    step: g.steps.map((s, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      name: s.title,
      text: s.body,
    })),
  };
}
