// Things to say to it, in the words people use. Fixes first: rescuing footage is most of editing.
// Each one is within the tools: transcript cuts, gain and loudness, transforms, captions, measuring the edit.
import type { SiteLang } from '../content/langs.ts';

type Group = { title: string; items: string[] };

const GROUPS: Record<SiteLang, Group[]> = {
  en: [
    {
      title: 'Fix the cut',
      items: [
        'Hide my jump cuts with punch-in zooms.',
        'There’s a black flash somewhere around 2:14. Find it and get rid of it.',
        'It rambles. Cut it to the point without losing the jokes.',
        'Take out every “um” and long pause, but keep it sounding like me.',
        'Speed through the setup at 4×, slow down for the result.',
      ],
    },
    {
      title: 'Fix the sound, captions and picture',
      items: [
        'Music is drowning out my voice. Fix the mix.',
        'The captions drifted after I sped it up. Redo them.',
        'Mute the swearing, don’t cut it.',
        'Make it loud enough for phones and check it before you send it.',
        'Add a lower third with my name the first time I appear.',
        'Put me in front of the product screenshot instead of my messy office.',
      ],
    },
    {
      title: 'Turn one video into many',
      items: [
        'Turn this webinar into five 30-second clips, one idea each.',
        'Make a vertical version for Reels: captions centred, logo at the end.',
        'Cut a 15-second trailer to the beat of this song.',
      ],
    },
    {
      title: 'Hand it off, or build from your library',
      items: [
        'Export for YouTube and hand me an FCPXML so my editor can finish it.',
        'Take our footage library and cut a sixty-second product film.',
        'Write and voice a 20-second intro, then animate the title.',
        'Make music for it that hits on every cut, then make it darker.',
      ],
    },
  ],
  es: [
    {
      title: 'Arregla el corte',
      items: [
        'Disimula mis jump cuts con zooms de acercamiento.',
        'Hay un flash negro por ahí del 2:14. Encuéntralo y quítalo.',
        'Se va por las ramas. Ve al grano sin perder los chistes.',
        'Quita cada “eh” y cada pausa larga, pero que siga sonando como yo.',
        'Acelera la preparación a 4× y baja la velocidad en el resultado.',
      ],
    },
    {
      title: 'Arregla el sonido, los subtítulos y la imagen',
      items: [
        'La música tapa mi voz. Arregla la mezcla.',
        'Los subtítulos se desfasaron cuando lo aceleré. Rehazlos.',
        'Silencia las groserías, no las cortes.',
        'Súbele el volumen para que se oiga bien en el celular y revísalo antes de mandármelo.',
        'Pon un rótulo con mi nombre la primera vez que salgo.',
        'Pon la captura del producto detrás de mí en vez de mi oficina desordenada.',
      ],
    },
    {
      title: 'Saca muchos videos de uno',
      items: [
        'Convierte este webinar en cinco clips de 30 segundos, con una idea cada uno.',
        'Haz una versión vertical para Reels: subtítulos centrados, logo al final.',
        'Corta un tráiler de 15 segundos al ritmo de esta canción.',
      ],
    },
    {
      title: 'Pásalo a tu editor o crea desde tu material',
      items: [
        'Exporta para YouTube y dame un FCPXML para que mi editor lo termine.',
        'Toma nuestro material de archivo y arma un video de producto de un minuto.',
        'Escribe una intro de 20 segundos, ponle voz y luego anima el título.',
        'Hazle música que pegue con cada corte y luego hazla más oscura.',
      ],
    },
  ],
  ar: [
    {
      title: 'أصلح القصّ',
      items: [
        'أخفِ القفزات بين اللقطات بتقريب سريع للصورة.',
        'هناك وميض أسود في حدود الدقيقة 2:14. ابحث عنه واحذفه.',
        'الكلام طويل ومشتت. اختصره إلى المهم من دون أن تضيع النكات.',
        'احذف كل «إممم» وكل وقفة طويلة، لكن ليبقَ صوتي طبيعياً.',
        'سرّع جزء التحضير إلى 4× وأبطئ عند النتيجة.',
      ],
    },
    {
      title: 'أصلح الصوت والترجمة والصورة',
      items: [
        'الموسيقى تغطي على صوتي. أصلح المزج.',
        'الترجمة خرجت عن التوقيت بعد أن سرّعت الفيديو. أعد ضبط توقيتها.',
        'اكتم الشتائم، لا تقصّها.',
        'ارفع الصوت بما يكفي للهواتف وافحصه قبل أن ترسله.',
        'أضف شريط اسم أسفل الشاشة عند أول ظهور لي.',
        'ضعني أمام لقطة شاشة المنتج بدلاً من مكتبي الفوضوي.',
      ],
    },
    {
      title: 'حوّل فيديو واحداً إلى عدة فيديوهات',
      items: [
        'حوّل هذا الويبينار إلى خمسة مقاطع مدة كل منها 30 ثانية، فكرة واحدة في كل مقطع.',
        'اصنع نسخة عمودية لـ Reels: الترجمة في الوسط والشعار في النهاية.',
        'اصنع تيزر مدته 15 ثانية على إيقاع هذه الأغنية.',
      ],
    },
    {
      title: 'سلّمه لمحرّرك، أو ابنِ من مكتبتك',
      items: [
        'صدّره لـ YouTube وأعطني ملف FCPXML ليكمله المحرّر عندي.',
        'خذ مكتبة اللقطات عندنا واصنع فيلماً عن المنتج مدته دقيقة.',
        'اكتب مقدمة مدتها 20 ثانية وسجّل لها تعليقاً صوتياً، ثم حرّك العنوان.',
        'اصنع موسيقى للفيديو تنزل ضرباتها مع كل قطع، ثم اجعلها أكثر قتامة.',
      ],
    },
  ],
  fr: [
    {
      title: 'Rattraper le montage',
      items: [
        'Cache mes jump cuts avec des zooms.',
        'Il y a un flash noir vers 2:14. Trouve-le et enlève-le.',
        'Ça traîne. Va à l’essentiel sans perdre les blagues.',
        'Enlève chaque « euh » et chaque longue pause, mais que ça sonne toujours comme moi.',
        'Accélère la mise en place à 4×, ralentis sur le résultat.',
      ],
    },
    {
      title: 'Rattraper le son, les sous-titres et l’image',
      items: [
        'La musique couvre ma voix. Refais le mixage.',
        'Les sous-titres sont décalés depuis que j’ai accéléré. Refais-les.',
        'Coupe le son sur les gros mots, sans couper l’image.',
        'Mets le son assez fort pour un téléphone et vérifie avant de me l’envoyer.',
        'Ajoute un bandeau avec mon nom la première fois que j’apparais.',
        'Mets-moi devant la capture d’écran du produit au lieu de mon bureau en bazar.',
      ],
    },
    {
      title: 'Une vidéo, plein de formats',
      items: [
        'Transforme ce webinaire en cinq clips de 30 secondes, une idée chacun.',
        'Fais une version verticale pour Reels : sous-titres centrés, logo à la fin.',
        'Monte un teaser de 15 secondes sur le rythme de cette chanson.',
      ],
    },
    {
      title: 'Passer la main, ou partir de vos rushes',
      items: [
        'Exporte pour YouTube et donne-moi un FCPXML pour que mon monteur finisse.',
        'Prends nos rushes et monte une vidéo produit d’une minute.',
        'Écris et enregistre une intro de 20 secondes, puis anime le titre.',
        'Fais une musique qui tombe sur chaque coupe, puis rends-la plus sombre.',
      ],
    },
  ],
  pt: [
    {
      title: 'Conserte o corte',
      items: [
        'Disfarce meus jump cuts com zoom.',
        'Tem um flash preto lá pelo 2:14. Ache e tire.',
        'O vídeo está enrolando. Deixe mais direto, sem perder as piadas.',
        'Tire todo “é…” e toda pausa longa, mas sem deixar de soar como eu.',
        'Acelere a preparação em 4× e desacelere no resultado.',
      ],
    },
    {
      title: 'Conserte o som, a legenda e a imagem',
      items: [
        'A música está abafando minha voz. Arrume a mixagem.',
        'A legenda dessincronizou depois que acelerei. Refaça.',
        'Coloque um bipe nos palavrões em vez de cortar.',
        'Deixe alto o bastante para celular e confira antes de me mandar.',
        'Coloque uma tarja com meu nome na primeira vez que eu apareço.',
        'Me coloque na frente do print do produto em vez do meu escritório bagunçado.',
      ],
    },
    {
      title: 'Transforme um vídeo em vários',
      items: [
        'Transforme este webinar em cinco cortes de 30 segundos, uma ideia em cada.',
        'Faça uma versão vertical para Reels: legenda no centro, logo no final.',
        'Monte um teaser de 15 segundos no ritmo desta música.',
      ],
    },
    {
      title: 'Passe adiante ou crie a partir do seu acervo',
      items: [
        'Exporte para o YouTube e me dê um FCPXML para meu editor finalizar.',
        'Pegue nosso acervo de imagens e monte um vídeo de produto de um minuto.',
        'Escreva e grave uma narração de abertura de 20 segundos e anime o título.',
        'Faça uma música que bata em cada corte, depois deixe mais sombria.',
      ],
    },
  ],
  th: [
    {
      title: 'แก้การตัด',
      items: [
        'ซ่อนรอยจั๊มพ์คัตด้วยการซูมเข้า',
        'มีจอดำวูบแถว ๆ 2:14 หาให้เจอแล้วเอาออก',
        'พูดวนไปมา ตัดให้กระชับแต่อย่าให้มุกหาย',
        'ตัด “เอ่อ” กับช่วงเงียบนาน ๆ ออกให้หมด แต่ยังให้ฟังเป็นธรรมชาติเหมือนฉันพูด',
        'เร่งช่วงเตรียมของเป็น 4× แล้วกลับมาช้าลงตอนเฉลย',
      ],
    },
    {
      title: 'แก้เสียง ซับ และภาพ',
      items: [
        'เพลงกลบเสียงพูด ช่วยมิกซ์ใหม่',
        'ซับไม่ตรงหลังจากเร่งความเร็ว ทำใหม่ให้หน่อย',
        'ปิดเสียงคำหยาบ ไม่ต้องตัดออก',
        'ทำเสียงให้ดังพอสำหรับมือถือ แล้วเช็กก่อนส่งมา',
        'ใส่แถบชื่อฉันตอนที่ฉันโผล่มาครั้งแรก',
        'เอาฉันไปอยู่หน้าภาพแคปหน้าจอสินค้าแทนออฟฟิศรก ๆ',
      ],
    },
    {
      title: 'วิดีโอเดียว แตกเป็นหลายคลิป',
      items: [
        'ทำเว็บบินาร์นี้เป็นคลิป 30 วินาที 5 คลิป คลิปละหนึ่งประเด็น',
        'ทำเวอร์ชันแนวตั้งสำหรับ Reels: ซับอยู่ตรงกลาง โลโก้ตอนจบ',
        'ตัดเทรลเลอร์ 15 วินาทีให้ลงจังหวะเพลงนี้',
      ],
    },
    {
      title: 'ส่งต่อให้คนตัดต่อ หรือสร้างจากคลังฟุตเทจ',
      items: [
        'เรนเดอร์สำหรับ YouTube แล้วส่ง FCPXML ให้คนตัดต่อของฉันทำต่อ',
        'เอาคลังฟุตเทจของเรามาตัดเป็นวิดีโอสินค้า 1 นาที',
        'เขียนและพากย์อินโทร 20 วินาที แล้วทำไตเติลให้เคลื่อนไหว',
        'ทำเพลงที่ลงจังหวะทุกคัต แล้วทำให้มืดหม่นขึ้น',
      ],
    },
  ],
};

// The homepage groups these. /index.md lists the same sentences flat.
export const PROMPTS = GROUPS.en.flatMap((group) => group.items);

const YOU: Record<SiteLang, string> = {
  en: 'You',
  es: 'Tú',
  ar: 'أنت',
  fr: 'Vous',
  pt: 'Você',
  th: 'คุณ',
};

export function Prompts({ lang = 'en' }: { lang?: SiteLang }) {
  return (
    <ul className="prompts">
      {GROUPS[lang].flatMap((group) => [
        <li key={group.title} className="label">
          {group.title}
        </li>,
        ...group.items.map((p) => (
          <li key={p}>
            <span className="who">{YOU[lang]}</span>
            {p}
          </li>
        )),
      ])}
    </ul>
  );
}
