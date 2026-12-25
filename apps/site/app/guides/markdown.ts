import { AGENTS } from '../../content/agents.ts';
import { DEMOS } from '../../content/demos.ts';
import { guide, guidePath, type Lang, translations } from '../../content/guides.ts';
import { LANGS } from '../../content/langs.ts';
import { toolCallsMarkdown } from '../../content/tool-calls.ts';
import { BUILDER_WAYS } from '../../content/ways.ts';
import { doc, list, pageLink } from '../lib/markdown.ts';

// Each guide as Markdown, in its own language: /guides/<slug>.md and /<lang>/<slug>.md.

const HEAD: Record<
  Lang,
  { steps: string; say: string; clip: string; agents: string; demos: string }
> = {
  en: {
    steps: 'How',
    say: 'What to type',
    clip: 'A clip to try it on',
    agents: 'Do it from your agent',
    demos: 'Watch',
  },
  es: {
    steps: 'Cómo',
    say: 'Qué escribir',
    clip: 'Un clip para probar',
    agents: 'Hazlo desde tu agente',
    demos: 'Ejemplos',
  },
  ar: {
    steps: 'الطريقة',
    say: 'ما تكتبه',
    clip: 'مقطع للتجربة',
    agents: 'استخدمه من مساعدك',
    demos: 'أمثلة',
  },
  fr: {
    steps: 'Étapes',
    say: 'Que dire',
    clip: 'Un clip pour essayer',
    agents: 'Depuis votre assistant',
    demos: 'Exemples',
  },
  pt: {
    steps: 'Como fazer',
    say: 'O que escrever',
    clip: 'Um clipe para testar',
    agents: 'Faça pelo seu assistente',
    demos: 'Exemplos',
  },
  th: {
    steps: 'วิธีทำ',
    say: 'ข้อความสั่งงาน',
    clip: 'คลิปตัวอย่างสำหรับลอง',
    agents: 'ทำจากผู้ช่วย AI ของคุณ',
    demos: 'ตัวอย่าง',
  },
  ur: {
    steps: 'طریقہ',
    say: 'کیا کہیں',
    clip: 'آزمانے کے لیے ایک کلپ',
    agents: 'اپنے اسسٹنٹ سے کریں',
    demos: 'مثالیں',
  },
};

export const guideMarkdown = (lang: Lang) => (slug: string) => {
  const g = guide(lang, slug);
  if (!g) return undefined;
  const h = HEAD[lang];
  const demos = g.demos.flatMap((s) => DEMOS.filter((d) => d.slug === s));
  return doc({
    path: guidePath(g),
    title: g.title,
    summary: g.answer,
    updated: g.updated,
    body: [
      `## ${h.steps}\n\n${g.steps.map((s, i) => `${i + 1}. **${s.title}.** ${s.body}`).join('\n')}`,
      `## ${h.say}\n\n\`\`\`\n${g.prompt}\n\`\`\`${g.clip ? `\n\n${pageLink(h.clip, g.clip)}` : ''}`,
      g.tools ? toolCallsMarkdown(g.tools, lang) : '',
      g.audience === 'builder'
        ? `## Call it\n\n${BUILDER_WAYS.map((w) => `### ${w.name}\n\n${w.text}${w.snippet ? `\n\n\`\`\`\n${w.snippet.code}\n\`\`\`` : ''}`).join('\n\n')}\n\n- ${pageLink('How to connect', '/how-to-connect#builders')}`
        : `## ${h.agents}\n\n${list(AGENTS.map((a) => pageLink(a.name, `/agents/${a.slug}`)))}\n- ${pageLink('Connect', '/connect')}`,
      demos.length
        ? `## ${h.demos}\n\n${list(demos.map((d) => `${pageLink(d.title, `/demos/${d.slug}`)} (${d.agent})`))}`
        : '',
      ...g.faqs.map((f) => `## ${f.q}\n\n${f.a}`),
      list(
        translations(g)
          .filter((x) => x !== g)
          .map((x) => pageLink(LANGS[x.lang].name, guidePath(x))),
      ),
    ]
      .filter(Boolean)
      .join('\n\n'),
  });
};
