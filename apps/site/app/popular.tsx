import { GUIDES, guidePath, translations } from '../content/guides.ts';
import type { SiteLang } from '../content/langs.ts';

// Three jobs people come for, on the home page right under the hero: each with its finished video
// to play, what you give and what you get, and its way in. Sound effects and motion graphics have
// English pages; the thesis guide comes in every site language.

type Job = { key: 'sounds' | 'motion' | 'thesis'; src: string; poster: string; captions?: string };

const JOBS: Job[] = [
  {
    key: 'motion',
    src: '/demo/explainer/master.mp4',
    poster: '/demo/explainer/master.jpg',
    captions: '/demo/explainer/master.vtt',
  },
  {
    key: 'sounds',
    src: '/demo/sounds/bunny-with-sound.mp4',
    poster: '/demo/sounds/bunny-pelted.jpg',
  },
  {
    key: 'thesis',
    src: '/demo/thesis/cut.mp4',
    poster: '/demo/thesis/cut.jpg',
    captions: '/demo/thesis/cut.vtt',
  },
];

type Words = {
  label: string;
  head: string;
  give: string;
  get: string;
  jobs: Record<Job['key'], { title: string; give: string; get: string; go: string }>;
};

const WORDS: Record<SiteLang, Words> = {
  en: {
    label: 'Most made',
    head: 'Three things people make with it.',
    give: 'You give',
    get: 'You get',
    jobs: {
      motion: {
        title: 'Motion graphics from a script',
        give: 'A script, a slide or a talk',
        get: 'An animated explainer with a voice and sound on every hit',
        go: 'Make motion graphics',
      },
      sounds: {
        title: 'Sound effects, by asking',
        give: 'Your video and the sounds you want',
        get: 'Every whoosh, hit and laugh on its moment',
        go: 'Add sound effects',
      },
      thesis: {
        title: 'Your thesis as a narrated video',
        give: 'Your slides and a recording of your talk',
        get: 'Each slide on its words, chapter cards and subtitles',
        go: 'Turn your thesis into a video',
      },
    },
  },
  es: {
    label: 'Lo más hecho',
    head: 'Tres cosas que la gente hace con él.',
    give: 'Tú das',
    get: 'Recibes',
    jobs: {
      motion: {
        title: 'Gráficos animados desde un guion',
        give: 'Un guion, una diapositiva o una charla',
        get: 'Un video explicativo animado, con voz y un sonido en cada golpe',
        go: 'Hacer gráficos animados (en inglés)',
      },
      sounds: {
        title: 'Efectos de sonido, con solo pedirlo',
        give: 'Tu video y los sonidos que quieres',
        get: 'Cada whoosh, golpe y risa en su momento',
        go: 'Añadir efectos de sonido (en inglés)',
      },
      thesis: {
        title: 'Tu tesis como video narrado',
        give: 'Tus diapositivas y una grabación de tu exposición',
        get: 'Cada diapositiva con sus palabras, títulos por capítulo y subtítulos',
        go: 'Convertir tu tesis en video',
      },
    },
  },
  ar: {
    label: 'الأكثر صنعًا',
    head: 'ثلاثة أشياء يصنعها الناس به.',
    give: 'تعطيه',
    get: 'تحصل على',
    jobs: {
      motion: {
        title: 'رسوم متحركة من نص',
        give: 'نص أو شريحة أو محاضرة',
        get: 'فيديو شرح متحرك بصوت ومؤثر على كل لحظة مهمة',
        go: 'اصنع رسومًا متحركة (بالإنجليزية)',
      },
      sounds: {
        title: 'مؤثرات صوتية بمجرد الطلب',
        give: 'الفيديو والأصوات التي تريدها',
        get: 'كل صوت في لحظته',
        go: 'أضف مؤثرات صوتية (بالإنجليزية)',
      },
      thesis: {
        title: 'رسالتك فيديو بصوتك',
        give: 'شرائحك وتسجيل لعرضك',
        get: 'كل شريحة مع كلامها، وبطاقات للفصول وترجمة',
        go: 'حوّل رسالتك إلى فيديو',
      },
    },
  },
  fr: {
    label: 'Les plus faits',
    head: 'Trois choses que les gens en font.',
    give: 'Vous donnez',
    get: 'Vous recevez',
    jobs: {
      motion: {
        title: 'Du motion design à partir d’un script',
        give: 'Un script, une diapositive ou une conférence',
        get: 'Une vidéo explicative animée, avec une voix et un son sur chaque temps fort',
        go: 'Faire du motion design (en anglais)',
      },
      sounds: {
        title: 'Des effets sonores, en le demandant',
        give: 'Votre vidéo et les sons que vous voulez',
        get: 'Chaque whoosh, choc et rire au bon moment',
        go: 'Ajouter des effets sonores (en anglais)',
      },
      thesis: {
        title: 'Votre thèse en vidéo commentée',
        give: 'Vos diapositives et un enregistrement de votre présentation',
        get: 'Chaque diapositive sur ses mots, des cartons de chapitre et des sous-titres',
        go: 'Transformer sa thèse en vidéo',
      },
    },
  },
  pt: {
    label: 'Os mais feitos',
    head: 'Três coisas que as pessoas fazem com ele.',
    give: 'Você dá',
    get: 'Você recebe',
    jobs: {
      motion: {
        title: 'Motion graphics a partir de um roteiro',
        give: 'Um roteiro, um slide ou uma palestra',
        get: 'Um vídeo explicativo animado, com voz e um som em cada destaque',
        go: 'Fazer motion graphics (em inglês)',
      },
      sounds: {
        title: 'Efeitos sonoros, só pedindo',
        give: 'Seu vídeo e os sons que você quer',
        get: 'Cada whoosh, batida e risada no seu momento',
        go: 'Adicionar efeitos sonoros (em inglês)',
      },
      thesis: {
        title: 'Sua tese como vídeo narrado',
        give: 'Seus slides e uma gravação da sua apresentação',
        get: 'Cada slide nas suas palavras, cartões de capítulo e legendas',
        go: 'Transformar sua tese em vídeo',
      },
    },
  },
  th: {
    label: 'ทำกันมากที่สุด',
    head: 'สามอย่างที่คนทำกับมัน',
    give: 'คุณให้',
    get: 'คุณได้',
    jobs: {
      motion: {
        title: 'โมชันกราฟิกจากสคริปต์',
        give: 'สคริปต์ สไลด์ หรือคลิปบรรยาย',
        get: 'วิดีโออธิบายแบบเคลื่อนไหว มีเสียงพากย์และเสียงประกอบทุกจังหวะ',
        go: 'ทำโมชันกราฟิก (ภาษาอังกฤษ)',
      },
      sounds: {
        title: 'เสียงประกอบ แค่บอก',
        give: 'วิดีโอของคุณและเสียงที่อยากได้',
        get: 'ทุกเสียงลงตรงจังหวะของมัน',
        go: 'ใส่เสียงประกอบ (ภาษาอังกฤษ)',
      },
      thesis: {
        title: 'วิทยานิพนธ์เป็นวิดีโอพร้อมเสียงบรรยาย',
        give: 'สไลด์และคลิปที่คุณนำเสนอ',
        get: 'สไลด์ขึ้นตรงคำพูด มีการ์ดบทและคำบรรยาย',
        go: 'ทำวิทยานิพนธ์เป็นวิดีโอ',
      },
    },
  },
};

const THESIS = GUIDES.find((g) => g.lang === 'en' && g.slug === 'turn-your-thesis-into-a-video');

/** Where a job's way in is for `lang`: the thesis guide in that language when it has one. */
function href(key: Job['key'], lang: SiteLang): string {
  if (key === 'sounds') return '/sound-effects';
  if (key === 'motion') return '/motion-graphics';
  const own = THESIS && translations(THESIS).find((g) => g.lang === lang);
  return own ? guidePath(own) : '/guides/turn-your-thesis-into-a-video';
}

export function Popular({ lang }: { lang: SiteLang }) {
  const t = WORDS[lang];
  return (
    <section className="cell" id="popular" aria-label={t.head}>
      <div className="head">
        <span className="label">{t.label}</span>
        <h2 className="display">{t.head}</h2>
      </div>
      <ul className="popular">
        {JOBS.map((j) => {
          const w = t.jobs[j.key];
          const to = href(j.key, lang);
          return (
            <li key={j.key}>
              {/* biome-ignore lint/a11y/useMediaCaption: the sound effects video has no words; the others carry captions */}
              <video src={j.src} poster={j.poster} controls playsInline preload="none">
                {j.captions ? <track kind="captions" src={j.captions} srcLang="en" /> : null}
              </video>
              <h3>
                <a href={to} data-track={`Popular: ${j.key}`}>
                  {w.title}
                </a>
              </h3>
              <dl>
                <dt>{t.give}</dt>
                <dd>{w.give}</dd>
                <dt>{t.get}</dt>
                <dd>{w.get}</dd>
              </dl>
              <a className="popular-go" href={to} data-track={`Popular go: ${j.key}`}>
                {w.go} <span aria-hidden="true">→</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
