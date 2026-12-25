import { DEMOS, type Demo, finished, length } from '../content/demos.ts';
import { LANGS, type SiteLang, sitePath } from '../content/langs.ts';
import { SendToSelf } from './agents/send.tsx';
import { APPS } from './connect-now.tsx';
import { Loop } from './demos/pair.tsx';
import { type AgentSource, NOT_FROM_AGENT, onlyFrom } from './from.tsx';
import { kaziUrl } from './kazi.tsx';

// The card at the top of every page, where the eyes go: the end of a real run looping beside the
// one thing to do. For most visitors that is the live demo in Kazi; the menu link and the strip
// under the nav (shell.tsx) open the same demo. A visitor who came from ChatGPT or Claude sees how
// to add cuttingfloor to that app instead, beside a real edit made in that app, with the live demo
// a line below (from.tsx). ChatGPT and Claude add servers only on a computer, so on a phone that
// visitor gets the phone way in: the edit first, then Kazi on this phone or the setup sent for
// later (globals.css, "Phone or computer").

const ENDING = {
  src: '/demo/live/ending.mp4',
  poster: '/demo/live/ending.jpg',
  label: 'Big Buck Bunny with a happier ending',
  seconds: 13,
  wide: true,
};

const AGENT_NAME: Record<AgentSource, Demo['agent']> = { chatgpt: 'ChatGPT', claude: 'Claude' };

/** The first demo edited in `source`'s app. */
function agentDemo(source: AgentSource): Demo | undefined {
  return DEMOS.find((d) => d.agent === AGENT_NAME[source]);
}

// The other apps, in each language's own "and".
const OTHERS: Record<AgentSource, string[]> = {
  chatgpt: ['Kazi', 'Claude', 'Codex', 'Cursor'],
  claude: ['Kazi', 'ChatGPT', 'Codex', 'Cursor'],
};

/** The arrow onward, pointing the way the text runs. */
export function arrow(lang: SiteLang) {
  return LANGS[lang].dir === 'rtl' ? '←' : '→';
}

/** The cards' words in each site language. */
const TEXT: Record<
  SiteLang,
  {
    list: (names: string[]) => string;
    edit: (app: string) => string;
    add: (app: string) => string;
    same: (others: string) => string;
    addFacts: string;
    rather: string;
    watchKazi: string;
    made: (app: string) => string;
    madeFacts: (length: string) => string;
    live: string;
    watch: string;
    bunny: string;
    oneWay: string;
    liveFacts: string;
  }
> = {
  en: {
    list: (n) => `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`,
    edit: (app) => `Edit your video in ${app}`,
    add: (app) =>
      `Add cuttingfloor to ${app}: paste one address as a connector, sign in, then ask it to edit.`,
    same: (others) => `It works the same in ${others}.`,
    addFacts: 'Free to make · about a minute · no card',
    rather: 'Rather watch first?',
    watchKazi: 'Watch Kazi edit one live, free',
    made: (app) => `Made in ${app}`,
    madeFacts: (len) => `Before and after · ${len} · every step`,
    live: 'Live',
    watch: 'Watch it live now',
    bunny: 'Kazi gives Big Buck Bunny a happier ending.',
    oneWay: 'Kazi is one way in: ChatGPT, Claude or any MCP app connects the same way.',
    liveFacts: 'Free · a few minutes · no sign-up',
  },
  es: {
    list: (n) => `${n.slice(0, -1).join(', ')} y ${n.at(-1)}`,
    edit: (app) => `Edita tu video en ${app}`,
    add: (app) =>
      `Agrega cuttingfloor a ${app}: pega una dirección como conector, inicia sesión y pídele la edición.`,
    same: (others) => `Funciona igual en ${others}.`,
    addFacts: 'Crear es gratis · como un minuto · sin tarjeta',
    rather: '¿Prefieres verlo primero?',
    watchKazi: 'Mira a Kazi editar uno en vivo, gratis',
    made: (app) => `Hecho en ${app}`,
    madeFacts: (len) => `Antes y después · ${len} · cada paso`,
    live: 'En vivo',
    watch: 'Míralo en vivo ahora',
    bunny: 'Kazi le da a Big Buck Bunny un final más feliz.',
    oneWay:
      'Kazi es una forma de entrar: ChatGPT, Claude o cualquier app con MCP se conecta igual.',
    liveFacts: 'Gratis · unos minutos · sin registro',
  },
  ar: {
    list: (n) => `${n.slice(0, -1).join('، ')} و${n.at(-1)}`,
    edit: (app) => `عدّل الفيديو الخاص بك في ${app}`,
    add: (app) =>
      `أضف cuttingfloor إلى ${app}: الصق عنواناً واحداً كموصّل، وسجّل الدخول، ثم اطلب منه المونتاج.`,
    same: (others) => `ويعمل بالطريقة نفسها في ${others}.`,
    addFacts: 'الإنشاء مجاني · دقيقة تقريباً · بلا بطاقة',
    rather: 'تفضّل أن تشاهد أولاً؟',
    watchKazi: 'شاهد Kazi يعدّل فيديو مباشرة، مجاناً',
    made: (app) => `صُنع في ${app}`,
    madeFacts: (len) => `قبل وبعد · ${len} · كل خطوة`,
    live: 'مباشر',
    watch: 'شاهده مباشرة الآن',
    bunny: 'Kazi يمنح Big Buck Bunny نهاية أسعد.',
    oneWay: 'Kazi طريقة واحدة للبدء: ChatGPT وClaude وأي تطبيق يدعم MCP يتصل بالطريقة نفسها.',
    liveFacts: 'مجاني · بضع دقائق · بلا تسجيل',
  },
  fr: {
    list: (n) => `${n.slice(0, -1).join(', ')} et ${n.at(-1)}`,
    edit: (app) => `Montez votre vidéo dans ${app}`,
    add: (app) =>
      `Ajoutez cuttingfloor à ${app} : collez une adresse comme connecteur, connectez-vous, puis demandez le montage.`,
    same: (others) => `Ça marche pareil dans ${others}.`,
    addFacts: 'Gratuit pour créer · une minute environ · sans carte',
    rather: 'Envie de voir d’abord ?',
    watchKazi: 'Regardez Kazi en monter une en direct, gratuitement',
    made: (app) => `Fait dans ${app}`,
    madeFacts: (len) => `Avant et après · ${len} · chaque étape`,
    live: 'En direct',
    watch: 'Regardez en direct',
    bunny: 'Kazi offre à Big Buck Bunny une fin plus heureuse.',
    oneWay:
      'Kazi n’est qu’une porte d’entrée : ChatGPT, Claude ou toute app MCP se connecte de la même façon.',
    liveFacts: 'Gratuit · quelques minutes · sans inscription',
  },
  pt: {
    list: (n) => `${n.slice(0, -1).join(', ')} e ${n.at(-1)}`,
    edit: (app) => `Edite seu vídeo no ${app}`,
    add: (app) =>
      `Adicione o cuttingfloor ao ${app}: cole um endereço como conector, entre na conta e peça a edição.`,
    same: (others) => `Funciona do mesmo jeito no ${others}.`,
    addFacts: 'Criar é grátis · cerca de um minuto · sem cartão',
    rather: 'Prefere ver antes?',
    watchKazi: 'Veja o Kazi editar um ao vivo, grátis',
    made: (app) => `Feito no ${app}`,
    madeFacts: (len) => `Antes e depois · ${len} · cada passo`,
    live: 'Ao vivo',
    watch: 'Assista ao vivo agora',
    bunny: 'O Kazi dá ao Big Buck Bunny um final mais feliz.',
    oneWay:
      'O Kazi é um jeito de começar: ChatGPT, Claude ou qualquer app com MCP se conecta do mesmo jeito.',
    liveFacts: 'Grátis · poucos minutos · sem cadastro',
  },
  th: {
    list: (n) => `${n.slice(0, -1).join(' ')} และ ${n.at(-1)}`,
    edit: (app) => `ตัดต่อวิดีโอของคุณใน ${app}`,
    add: (app) => `เพิ่ม cuttingfloor ใน ${app}: วางที่อยู่เดียวเป็นคอนเนกเตอร์ ล็อกอิน แล้วสั่งให้ตัดต่อได้เลย`,
    same: (others) => `ใช้ได้แบบเดียวกันใน ${others}`,
    addFacts: 'สร้างฟรี · ราวหนึ่งนาที · ไม่ต้องใช้บัตร',
    rather: 'อยากดูก่อนไหม',
    watchKazi: 'ดู Kazi ตัดต่อสด ๆ ฟรี',
    made: (app) => `ทำใน ${app}`,
    madeFacts: (len) => `ก่อนและหลัง · ${len} · ทุกขั้นตอน`,
    live: 'สด',
    watch: 'ดูสดตอนนี้',
    bunny: 'Kazi เปลี่ยนตอนจบของ Big Buck Bunny ให้มีความสุขกว่าเดิม',
    oneWay: 'Kazi เป็นแค่ทางหนึ่ง: ChatGPT, Claude หรือแอปไหนก็ได้ที่รองรับ MCP เชื่อมต่อแบบเดียวกัน',
    liveFacts: 'ฟรี · ไม่กี่นาที · ไม่ต้องสมัคร',
  },
};

/**
 * How to add cuttingfloor to `source`'s app, shown only to visitors who came from it. `clip: false`
 * leaves the demo out of the phone version, for a page that already opens on a video.
 */
export function AgentCard({
  source,
  clip = true,
  lang = 'en',
}: {
  source: AgentSource;
  clip?: boolean;
  lang?: SiteLang;
}) {
  const t = TEXT[lang];
  const app = APPS.find((a) => a.slug === source);
  const d = agentDemo(source);
  if (!app || !d) return null;
  const v = finished(d);
  const shape = v.wide ? '' : ' tall';
  return (
    <div className="from-card" {...onlyFrom(source)}>
      <div className="on-computer">
        <a
          className={`live-card${shape}`}
          href={sitePath(`/connect#${source}`, lang)}
          data-track={`From ${app.name}: card`}
        >
          <span className="live-card-shot">
            <Loop v={v} />
            <span className="live-card-app">{app.mark}</span>
          </span>
          <span className="live-card-copy">
            <b>
              {t.edit(app.name)} <span aria-hidden="true">{arrow(lang)}</span>
            </b>
            <small>{t.add(app.name)}</small>
            <small>{t.same(t.list(OTHERS[source]))}</small>
            <small className="live-card-facts">{t.addFacts}</small>
          </span>
        </a>
        <p className="from-alt">
          {t.rather}{' '}
          <a href={kaziUrl('demos')} rel="noopener" data-track={`From ${app.name}: live demo`}>
            {t.watchKazi}
          </a>
        </p>
      </div>
      <div className="on-phone from-phone">
        {clip && (
          <a
            className={`live-card${shape}`}
            href={`/demos/${d.slug}`}
            data-track={`From ${app.name}: phone demo`}
          >
            <span className="live-card-shot">
              <Loop v={v} />
              <span className="live-card-app">{app.mark}</span>
            </span>
            <span className="live-card-copy">
              <b>
                {t.made(app.name)} <span aria-hidden="true">{arrow(lang)}</span>
              </b>
              <small
                lang={lang === 'en' ? undefined : 'en'}
                dir={lang === 'en' ? undefined : 'ltr'}
              >
                {d.title}.
              </small>
              <small className="live-card-facts">{t.madeFacts(length(v))}</small>
            </span>
          </a>
        )}
        <SendToSelf lang={lang} app={app.name} />
      </div>
    </div>
  );
}

/** `clip: false` for a page that already opens on a video (see AgentCard). */
export function LiveCard({ clip = true, lang = 'en' }: { clip?: boolean; lang?: SiteLang }) {
  const t = TEXT[lang];
  return (
    <>
      <a
        className="live-card"
        href={kaziUrl('demos')}
        rel="noopener"
        data-track="Live demo: card"
        {...NOT_FROM_AGENT}
      >
        <span className="live-card-shot">
          <Loop v={ENDING} />
          <span className="live-card-dot">{t.live}</span>
        </span>
        <span className="live-card-copy">
          <b>
            {t.watch} <span aria-hidden="true">{arrow(lang)}</span>
          </b>
          <small>{t.bunny}</small>
          <small>{t.oneWay}</small>
          <small className="live-card-facts">{t.liveFacts}</small>
        </span>
      </a>
      <AgentCard source="chatgpt" clip={clip} lang={lang} />
      <AgentCard source="claude" clip={clip} lang={lang} />
    </>
  );
}
