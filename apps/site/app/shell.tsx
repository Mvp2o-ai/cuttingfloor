import { LEGAL_NAME, SUPPORT_EMAIL } from '@cuttingfloor/plans';
import cli from '../../cli/package.json' with { type: 'json' };
import { LANGS, type Lang, type SiteLang, sitePath } from '../content/langs.ts';
import { NOT_ANDROID, onlyAndroid, playUrl } from './android.tsx';
import { NOT_FROM_AGENT, onlyFrom } from './from.tsx';
import { kaziUrl } from './kazi.tsx';
import { Logotype } from './logo.tsx';
import { DOCS_URL, SITE_URL } from './seo.ts';
import { NavCta, NavSignIn } from './signed-in.tsx';

// The chrome every page shares: the nav, the footer and the breadcrumb trail.

// Signing up: WorkOS's sign-up screen, then the welcome page that connects the agent.
export const SIGN_UP = '/start';
// Signing in: WorkOS's sign-in screen, then the account page.
export const SIGN_IN = '/account';

/** Solved: a check, drawn on once in the accent. */
export function Check() {
  return (
    <svg className="check" viewBox="0 0 48 40" role="img" aria-label="solved">
      <path d="M5 21 L18 33 L43 6" />
    </svg>
  );
}

/** The mark: two triangles, a cut. Drawn in the accent; public/logos holds the files. */
export function Marker() {
  return (
    <svg className="marker" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4.4 4.4H24.4L4.4 24.4Z" />
      <path d="M27.6 7.6V27.6H7.6Z" />
    </svg>
  );
}

// The live demo, on every page: the menu link, and a strip under the nav that phones see too.
const LIVE_DEMO = kaziUrl('demos');
const PHONE_KAZI = kaziUrl('phone');

/** The nav's words in each language the site's pages come in. */
const NAV: Record<
  SiteLang,
  {
    watch: string;
    how: string;
    demos: string;
    features: string;
    mcp: string;
    connect: string;
    developers: string;
    pricing: string;
    signIn: string;
    account: string;
    cta: string;
    live: string;
    liveHow: string;
    add: (name: string) => string;
    addHow: (name: string) => string;
    phone: string;
    phoneHow: (name: string) => string;
    android: string;
    androidHow: string;
    language: string;
  }
> = {
  en: {
    watch: 'Watch it live',
    how: 'How it works',
    demos: 'Demos',
    features: 'Features',
    mcp: 'What is MCP',
    connect: 'Connect',
    developers: 'Developers',
    pricing: 'Pricing',
    signIn: 'Sign in',
    account: 'Your account',
    cta: 'Start free',
    live: 'Watch it live now',
    liveHow:
      'Kazi gives Big Buck Bunny a happier ending. Free, no sign-up. Then add it to your Kazi, ChatGPT or Claude.',
    add: (name: string) => `Add cuttingfloor to ${name}`,
    addHow: (name: string) =>
      `Paste one address as a connector, then ask ${name} to edit your video.`,
    phone: 'Try it on this phone in Kazi',
    phoneHow: (name: string) =>
      `Free. ${name} adds cuttingfloor on a computer; Kazi works right here.`,
    android: 'Edit by voice on this phone',
    androidHow: 'CuttingfloorAI for Android: hold to talk, say the edit. Free on Google Play.',
    language: 'Language',
  },
  es: {
    watch: 'Míralo en vivo',
    how: 'Cómo funciona',
    demos: 'Ejemplos',
    features: 'Funciones',
    mcp: 'Qué es MCP',
    connect: 'Conectar',
    developers: 'Desarrolladores',
    pricing: 'Precios',
    signIn: 'Iniciar sesión',
    account: 'Tu cuenta',
    cta: 'Empieza gratis',
    live: 'Míralo en vivo ahora',
    liveHow:
      'Kazi le da un final más feliz al corto Big Buck Bunny. Gratis, sin registrarte. Luego agrega cuttingfloor a tu Kazi, ChatGPT o Claude.',
    add: (name: string) => `Agrega cuttingfloor a ${name}`,
    addHow: (name: string) =>
      `Pega un enlace como conector personalizado y pídele a ${name} que edite tu video.`,
    phone: 'Pruébalo en este celular con Kazi',
    phoneHow: (name: string) =>
      `Gratis. En ${name}, cuttingfloor se agrega desde la computadora; Kazi funciona aquí mismo.`,
    android: 'Edita con tu voz en este celular',
    androidHow:
      'CuttingfloorAI para Android: mantén presionado y di qué quieres editar. Gratis en Google Play.',
    language: 'Idioma',
  },
  ar: {
    watch: 'شاهد العرض المباشر',
    how: 'كيف يعمل',
    demos: 'أمثلة',
    features: 'المزايا',
    mcp: 'ما هو MCP',
    connect: 'الربط',
    developers: 'للمطورين',
    pricing: 'الأسعار',
    signIn: 'تسجيل الدخول',
    account: 'حسابك',
    cta: 'ابدأ مجاناً',
    live: 'شاهد العرض المباشر الآن',
    liveHow:
      'يمنح Kazi الفيلم القصير Big Buck Bunny نهاية أسعد. مجاناً ودون تسجيل. ثم أضف cuttingfloor إلى Kazi أو ChatGPT أو Claude.',
    add: (name: string) => `أضف cuttingfloor إلى ${name}`,
    addHow: (name: string) =>
      `الصق رابطاً واحداً في خانة الموصّل المخصص، ثم اطلب من ${name} مونتاج فيديوك.`,
    phone: 'جرّبه على هذا الهاتف مع Kazi',
    phoneHow: (name: string) =>
      `مجاناً. إضافة cuttingfloor إلى ${name} تتم من الكمبيوتر، أما Kazi فيعمل هنا مباشرةً.`,
    android: 'عدّل فيديوهاتك بصوتك على هذا الهاتف',
    androidHow:
      'تطبيق CuttingfloorAI لأندرويد: اضغط مطولاً وقل التعديل الذي تريده. مجاناً على Google Play.',
    language: 'اللغة',
  },
  fr: {
    watch: 'Voir en direct',
    how: 'Comment ça marche',
    demos: 'Exemples',
    features: 'Fonctionnalités',
    mcp: 'MCP, c’est quoi ?',
    connect: 'Installer',
    developers: 'Développeurs',
    pricing: 'Tarifs',
    signIn: 'Se connecter',
    account: 'Votre compte',
    cta: 'Commencer gratuitement',
    live: 'Voir en direct maintenant',
    liveHow:
      'Kazi offre à Big Buck Bunny une fin plus heureuse. Gratuit, sans inscription. Ensuite, ajoutez cuttingfloor à Kazi, à ChatGPT ou à Claude.',
    add: (name: string) => `Ajouter cuttingfloor à ${name}`,
    addHow: (name: string) =>
      `Ajoutez l’adresse comme connecteur, puis demandez à ${name} de monter votre vidéo.`,
    phone: 'Essayez sur ce téléphone avec Kazi',
    phoneHow: (name: string) =>
      `Gratuit. Dans ${name}, cuttingfloor s’ajoute depuis un ordinateur ; Kazi marche ici même.`,
    android: 'Montez à la voix sur ce téléphone',
    androidHow:
      'CuttingfloorAI pour Android : maintenez le bouton, parlez, décrivez votre montage. Gratuit sur Google Play.',
    language: 'Langue',
  },
  pt: {
    watch: 'Veja ao vivo',
    how: 'Como funciona',
    demos: 'Exemplos',
    features: 'Recursos',
    mcp: 'O que é MCP',
    connect: 'Conectar',
    developers: 'Desenvolvedores',
    pricing: 'Preços',
    signIn: 'Entrar',
    account: 'Sua conta',
    cta: 'Comece grátis',
    live: 'Veja ao vivo agora',
    liveHow:
      'O Kazi dá ao Big Buck Bunny um final mais feliz. Grátis, sem cadastro. Depois adicione o cuttingfloor ao seu Kazi, ChatGPT ou Claude.',
    add: (name: string) => `Adicione o cuttingfloor ao ${name}`,
    addHow: (name: string) =>
      `Cole o endereço como conector e peça ao ${name} para editar seu vídeo.`,
    phone: 'Teste neste celular com o Kazi',
    phoneHow: (name: string) =>
      `Grátis. Para adicionar o cuttingfloor ao ${name}, use o computador; o Kazi funciona aqui mesmo.`,
    android: 'Edite com a voz neste celular',
    androidHow:
      'CuttingfloorAI para Android: segure o botão e diga a edição que você quer. Grátis no Google Play.',
    language: 'Idioma',
  },
  th: {
    watch: 'ดูสด',
    how: 'ทำงานอย่างไร',
    demos: 'ตัวอย่าง',
    features: 'ฟีเจอร์',
    mcp: 'MCP คืออะไร',
    connect: 'เชื่อมต่อ',
    developers: 'นักพัฒนา',
    pricing: 'ราคา',
    signIn: 'เข้าสู่ระบบ',
    account: 'บัญชีของคุณ',
    cta: 'เริ่มใช้ฟรี',
    live: 'ดูสดตอนนี้',
    liveHow:
      'Kazi เปลี่ยน Big Buck Bunny ให้จบแบบแฮปปี้เอนดิ้ง ฟรี ไม่ต้องสมัคร จากนั้นใช้ cuttingfloor ใน Kazi หรือเพิ่มลงใน ChatGPT หรือ Claude ของคุณ',
    add: (name: string) => `เพิ่ม cuttingfloor ลงใน ${name}`,
    addHow: (name: string) => `วาง URL เดียวเป็นคอนเนกเตอร์ แล้วบอก ${name} ให้ตัดต่อวิดีโอของคุณ`,
    phone: 'ลองบนมือถือเครื่องนี้ใน Kazi',
    phoneHow: (name: string) => `Kazi ใช้ได้ที่นี่เลย ฟรี ส่วน ${name} ต้องเพิ่ม cuttingfloor จากคอมพิวเตอร์`,
    android: 'สั่งตัดต่อด้วยเสียงบนมือถือเครื่องนี้',
    androidHow: 'CuttingfloorAI สำหรับ Android กดค้างแล้วพูดสิ่งที่อยากตัดต่อ ฟรีบน Google Play',
    language: 'ภาษา',
  },
};

/** The footer's links, in order; GitHub (DOCS_URL) and the Spanish hub sit among them. */
const FOOT_LINKS = [
  ['agents', '/agents'],
  ['fixes', '/fixes'],
  ['captions', '/guides/add-captions-to-a-video'],
  ['spotlights', '/spotlights'],
  ['presentations', '/presentation-video'],
  ['sounds', '/sound-effects'],
  ['motion', '/motion-graphics'],
  ['community', '/community-sounds'],
  ['walkthroughs', '/walkthroughs'],
  ['blog', '/blog'],
  ['skills', '/skills'],
  ['features', '/features'],
  ['mcp', '/mcp'],
  ['pricing', '/pricing'],
  ['connect', '/connect'],
  ['developers', '/how-to-connect#builders'],
  ['selfHost', '/self-host'],
  ['compare', '/compare'],
  ['alternatives', '/alternatives'],
  ['support', '/support'],
  ['status', '/status'],
  ['terms', '/terms'],
  ['privacy', '/privacy'],
  ['deleteAccount', '/delete-account'],
  ['refunds', '/refunds'],
  ['acceptableUse', '/acceptable-use'],
] as const;

/** The footer's words in each site language; the pages they link to are English unless translated. */
const FOOT: Record<
  SiteLang,
  {
    tagline: string;
    about: string;
    rights: string;
    links: Record<(typeof FOOT_LINKS)[number][0], string>;
  }
> = {
  en: {
    tagline: 'Video editing, solved.',
    about: 'About',
    rights: 'All rights reserved.',
    links: {
      agents: 'Agents',
      fixes: 'Fixes',
      captions: 'Captions',
      spotlights: 'Spotlights',
      presentations: 'Presentation videos',
      sounds: 'Sound effects',
      motion: 'Motion graphics',
      community: 'Community sounds',
      walkthroughs: 'Walkthroughs',
      blog: 'Blog',
      skills: 'Skills',
      features: 'Features',
      mcp: 'What is MCP',
      pricing: 'Pricing',
      connect: 'Connect',
      developers: 'Developers',
      selfHost: 'Self-host',
      compare: 'Compare',
      alternatives: 'Alternatives',
      support: 'Support',
      status: 'Status',
      terms: 'Terms',
      privacy: 'Privacy',
      deleteAccount: 'Delete account',
      refunds: 'Refunds',
      acceptableUse: 'Acceptable use',
    },
  },
  es: {
    tagline: 'La edición de video, resuelta.',
    about: 'Acerca de',
    rights: 'Todos los derechos reservados.',
    links: {
      agents: 'Agentes',
      fixes: 'Arreglos rápidos',
      captions: 'Subtítulos',
      spotlights: 'Homenajes',
      presentations: 'Videos con diapositivas',
      sounds: 'Efectos de sonido',
      motion: 'Gráficos animados',
      community: 'Sonidos de la comunidad',
      walkthroughs: 'Paso a paso',
      blog: 'Blog',
      skills: 'Skills',
      features: 'Funciones',
      mcp: 'Qué es MCP',
      pricing: 'Precios',
      connect: 'Conectar',
      developers: 'Desarrolladores',
      selfHost: 'Autoalojamiento',
      compare: 'Comparar',
      alternatives: 'Alternativas',
      support: 'Soporte',
      status: 'Estado del servicio',
      terms: 'Términos',
      privacy: 'Privacidad',
      deleteAccount: 'Eliminar cuenta',
      refunds: 'Reembolsos',
      acceptableUse: 'Uso aceptable',
    },
  },
  ar: {
    tagline: 'مونتاج الفيديو أصبح سهلاً.',
    about: 'نبذة',
    rights: 'جميع الحقوق محفوظة.',
    links: {
      agents: 'المساعدون',
      fixes: 'حلول سريعة',
      captions: 'الترجمة النصية',
      spotlights: 'فيديوهات التكريم',
      presentations: 'فيديوهات العروض التقديمية',
      sounds: 'المؤثرات الصوتية',
      motion: 'الرسوم المتحركة',
      community: 'أصوات المجتمع',
      walkthroughs: 'شروحات خطوة بخطوة',
      blog: 'المدونة',
      skills: 'المهارات',
      features: 'المزايا',
      mcp: 'ما هو MCP',
      pricing: 'الأسعار',
      connect: 'الربط',
      developers: 'للمطورين',
      selfHost: 'استضافة ذاتية',
      compare: 'مقارنات',
      alternatives: 'البدائل',
      support: 'الدعم',
      status: 'حالة الخدمة',
      terms: 'الشروط',
      privacy: 'الخصوصية',
      deleteAccount: 'حذف الحساب',
      refunds: 'سياسة الاسترداد',
      acceptableUse: 'سياسة الاستخدام المقبول',
    },
  },
  fr: {
    tagline: 'Le montage vidéo, c’est réglé.',
    about: 'À propos',
    rights: 'Tous droits réservés.',
    links: {
      agents: 'Assistants',
      fixes: 'Corrections',
      captions: 'Sous-titres',
      spotlights: 'Portraits',
      presentations: 'Vidéos de présentation',
      sounds: 'Effets sonores',
      motion: 'Motion design',
      community: 'Sons de la communauté',
      walkthroughs: 'Tutoriels',
      blog: 'Blog',
      skills: 'Skills',
      features: 'Fonctionnalités',
      mcp: 'MCP, c’est quoi ?',
      pricing: 'Tarifs',
      connect: 'Installer',
      developers: 'Développeurs',
      selfHost: 'Auto-hébergement',
      compare: 'Comparer',
      alternatives: 'Alternatives',
      support: 'Aide',
      status: 'État du service',
      terms: 'Conditions d’utilisation',
      privacy: 'Confidentialité',
      deleteAccount: 'Supprimer mon compte',
      refunds: 'Remboursements',
      acceptableUse: 'Règles d’utilisation',
    },
  },
  pt: {
    tagline: 'Edição de vídeo sem complicação.',
    about: 'Sobre',
    rights: 'Todos os direitos reservados.',
    links: {
      agents: 'Assistentes',
      fixes: 'Soluções rápidas',
      captions: 'Legendas',
      spotlights: 'Homenagens',
      presentations: 'Vídeos de apresentação',
      sounds: 'Efeitos sonoros',
      motion: 'Motion graphics',
      community: 'Sons da comunidade',
      walkthroughs: 'Passo a passo',
      blog: 'Blog',
      skills: 'Skills',
      features: 'Recursos',
      mcp: 'O que é MCP',
      pricing: 'Preços',
      connect: 'Conectar',
      developers: 'Desenvolvedores',
      selfHost: 'Hospede você mesmo',
      compare: 'Comparar',
      alternatives: 'Alternativas',
      support: 'Suporte',
      status: 'Status',
      terms: 'Termos',
      privacy: 'Privacidade',
      deleteAccount: 'Excluir conta',
      refunds: 'Reembolsos',
      acceptableUse: 'Uso aceitável',
    },
  },
  th: {
    tagline: 'ตัดต่อวิดีโอ จบในที่เดียว',
    about: 'เกี่ยวกับ',
    rights: 'สงวนลิขสิทธิ์',
    links: {
      agents: 'ผู้ช่วย AI',
      fixes: 'วิธีแก้ปัญหา',
      captions: 'ซับไตเติล',
      spotlights: 'วิดีโอสปอตไลต์',
      presentations: 'วิดีโอนำเสนอ',
      sounds: 'เอฟเฟกต์เสียง',
      motion: 'โมชันกราฟิก',
      community: 'คลังเสียงจากชุมชน',
      walkthroughs: 'สอนทีละขั้น',
      blog: 'บล็อก',
      skills: 'สกิล',
      features: 'ฟีเจอร์',
      mcp: 'MCP คืออะไร',
      pricing: 'ราคา',
      connect: 'เชื่อมต่อ',
      developers: 'นักพัฒนา',
      selfHost: 'โฮสต์เอง',
      compare: 'เปรียบเทียบ',
      alternatives: 'ทางเลือกอื่น',
      support: 'ศูนย์ช่วยเหลือ',
      status: 'สถานะระบบ',
      terms: 'ข้อกำหนดการใช้งาน',
      privacy: 'นโยบายความเป็นส่วนตัว',
      deleteAccount: 'ลบบัญชี',
      refunds: 'นโยบายการคืนเงิน',
      acceptableUse: 'นโยบายการใช้งานที่ยอมรับได้',
    },
  },
};

/** The language switch: the page in each language it comes in (an hreflang map), this one marked. */
function Languages({
  lang,
  current,
  languages,
}: {
  lang: SiteLang;
  current: Lang;
  languages: Record<string, string>;
}) {
  const others = (Object.keys(languages) as Lang[]).filter((l) => l in LANGS && l !== current);
  if (others.length === 0) return null;
  return (
    <details className="nav-lang">
      <summary
        aria-label={`${NAV[lang].language}: ${LANGS[current].name}`}
        title={LANGS[current].name}
      >
        {current.toUpperCase()}
      </summary>
      <ul>
        {others.map((l) => (
          <li key={l}>
            <a href={languages[l]} hrefLang={l} lang={l} dir={LANGS[l].dir}>
              {LANGS[l].name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** cta: the button's words. Pages for creators say "Get started", without trial language. */
/** strip: the live demo strip under the nav; policy pages leave it out, so they hold only the policy. */
/**
 * lang: the language of the nav's words; current: the page's own language when it has no nav of
 * its own (a guide-only language); languages: the page in each language it comes in, for the switch.
 */
export function Nav({
  cta,
  strip = true,
  lang = 'en',
  current = lang,
  languages,
}: {
  cta?: string;
  strip?: boolean;
  lang?: SiteLang;
  current?: Lang;
  languages?: Record<string, string>;
}) {
  const t = NAV[lang];
  const at = (path: string) => sitePath(path, lang);
  return (
    <header
      className="nav"
      lang={lang === 'en' ? undefined : lang}
      dir={lang === 'en' ? undefined : LANGS[lang].dir}
    >
      <div className="nav-inner">
        <a className="wordmark" href={at('/')} translate="no">
          <Marker />
          <Logotype />
        </a>
        <nav className="nav-links" aria-label="Sections">
          <a className="nav-live" href={LIVE_DEMO} rel="noopener" data-track="Live demo: menu">
            {t.watch}
          </a>
          <a href={`${at('/')}#session`}>{t.how}</a>
          <a href={at('/demos')}>{t.demos}</a>
          <a className="nav-more" href={at('/features')}>
            {t.features}
          </a>
          <a className="nav-more" href={at('/mcp')}>
            {t.mcp}
          </a>
          <a href={at('/connect')}>{t.connect}</a>
          <a className="nav-dev" href={at('/how-to-connect#builders')}>
            {t.developers}
          </a>
          <a href={at('/pricing')}>{t.pricing}</a>
          <NavSignIn href={SIGN_IN} label={t.signIn} />
        </nav>
        {languages && <Languages lang={lang} current={current} languages={languages} />}
        <NavCta cta={cta ?? t.cta} signUp={SIGN_UP} account={SIGN_IN} accountLabel={t.account} />
      </div>
      {strip ? (
        <>
          <a
            className="live-strip"
            href={LIVE_DEMO}
            rel="noopener"
            data-track="Live demo: strip"
            {...NOT_FROM_AGENT}
            {...NOT_ANDROID}
          >
            <b>
              {t.live} <span aria-hidden="true">→</span>
            </b>
            <small>{t.liveHow}</small>
          </a>
          {(['ChatGPT', 'Claude'] as const).map((name) => (
            <a
              key={`computer-${name}`}
              className="live-strip on-computer"
              href={`${at('/connect')}#${name === 'ChatGPT' ? 'chatgpt' : 'claude'}`}
              data-track={`From ${name}: strip`}
              {...onlyFrom(name === 'ChatGPT' ? 'chatgpt' : 'claude')}
              {...NOT_ANDROID}
            >
              <b>
                {t.add(name)} <span aria-hidden="true">→</span>
              </b>
              <small>{t.addHow(name)}</small>
            </a>
          ))}
          {/* ChatGPT and Claude add servers only on a computer; Kazi works on this phone. */}
          {(['ChatGPT', 'Claude'] as const).map((name) => (
            <a
              key={name}
              className="live-strip on-phone"
              href={PHONE_KAZI}
              rel="noopener"
              data-track={`From ${name}: phone strip`}
              {...onlyFrom(name === 'ChatGPT' ? 'chatgpt' : 'claude')}
              {...NOT_ANDROID}
            >
              <b>
                {t.phone} <span aria-hidden="true">→</span>
              </b>
              <small>{t.phoneHow(name)}</small>
            </a>
          ))}
          {/* An Android phone, wherever it came from: the app that edits by voice (android.tsx). */}
          <a
            className="live-strip"
            href={playUrl('strip')}
            rel="noopener"
            data-track="Android: Google Play: strip"
            {...onlyAndroid()}
          >
            <b>
              {t.android} <span aria-hidden="true">→</span>
            </b>
            <small>{t.androidHow}</small>
          </a>
        </>
      ) : null}
    </header>
  );
}

export function Footer({
  cta,
  lang = 'en',
  current = lang,
  languages,
}: {
  cta?: string;
  lang?: SiteLang;
  current?: Lang;
  languages?: Record<string, string>;
}) {
  const t = FOOT[lang];
  const others = languages
    ? (Object.keys(languages) as Lang[]).filter((l) => l in LANGS && l !== current)
    : [];
  return (
    <footer className="cell footer marks">
      <span className="mark-b" />
      <div>
        <p className="display">
          {t.tagline}
          <Check />
        </p>
        <div className="footer-links">
          <a href={SIGN_UP}>{cta ?? NAV[lang].cta}</a>
          {FOOT_LINKS.map(([key, href]) => (
            <a key={key} href={sitePath(href, lang)}>
              {t.links[key]}
            </a>
          ))}
          <a href={DOCS_URL}>GitHub</a>
          {others.length > 0 ? (
            others.map((l) => (
              <a key={l} href={languages?.[l]} hrefLang={l} lang={l} dir={LANGS[l].dir}>
                {LANGS[l].name}
              </a>
            ))
          ) : (
            <a href="/es/editar-videos-con-ia" hrefLang="es" lang="es">
              En español
            </a>
          )}
        </div>
      </div>
      <div className="win">
        <div className="win-bar">
          <span>{t.about}</span>
          <span className="grip" />
        </div>
        <p>
          cuttingfloor {cli.version}
          <br />© {new Date().getFullYear()}{' '}
          <a href="https://mvp2o.ai" rel="noopener">
            {LEGAL_NAME}
          </a>
          .
          <br />
          {t.rights}
          <br />
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </p>
      </div>
    </footer>
  );
}

export type Crumb = { name: string; href: string };

/** The trail, shown and as BreadcrumbList. The last crumb is the page itself. */
/** home and homeHref: the first crumb's words and address in the page's language. */
export function Breadcrumbs({
  trail,
  home = 'Home',
  homeHref = '/',
}: {
  trail: Crumb[];
  home?: string;
  homeHref?: string;
}) {
  const all = [{ name: home, href: homeHref }, ...trail];
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: all.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: new URL(c.href, SITE_URL).toString(),
    })),
  };
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <JsonLd data={data} />
      <ol>
        {all.map((c, i) =>
          i === all.length - 1 ? (
            <li key={c.href} aria-current="page">
              {c.name}
            </li>
          ) : (
            <li key={c.href}>
              <a href={c.href}>{c.name}</a>
            </li>
          ),
        )}
      </ol>
    </nav>
  );
}

export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own constant data, serialised for crawlers
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

/** "18 October 2026" (or "18 de octubre de 2026"), for the visible Updated line. */
export function formatDate(iso: string, lang: Lang = 'en'): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(LANGS[lang].date, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
