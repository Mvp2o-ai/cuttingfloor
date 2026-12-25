'use client';

import { useEffect, useRef } from 'react';
import type { DemoVideo } from '../content/demos.ts';

/** A caption file in another language sits beside the first: explainer.vtt → explainer.th.vtt. */
const captionsIn = (captions: string, lang: string) => captions.replace(/\.vtt$/, `.${lang}.vtt`);

const ownName = (lang: string) =>
  new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang;

/**
 * A video with its captions in every language they come in. A page in another language shows
 * that language's; an English page shows the browser's first language that has them, else the
 * spoken language's. The visitor can still pick another in the player.
 */
export function CaptionedVideo({ v, lang, id }: { v: DemoVideo; lang: string; id?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const spoken = v.lang ?? 'en';
  const langs = [spoken, ...(v.captionLangs ?? [])];
  const first = langs.includes(lang) ? lang : spoken;

  // Once, on an English page: the browser's language over English when its captions exist.
  useEffect(() => {
    const video = ref.current;
    if (!video || lang !== 'en') return;
    const have = Array.from(video.textTracks);
    const wanted = navigator.languages
      .map((l) => l.toLowerCase().split('-')[0] ?? '')
      .find((l) => have.some((t) => t.language === l));
    if (!wanted || wanted === first) return;
    for (const t of have) t.mode = t.language === wanted ? 'showing' : 'disabled';
  }, [lang, first]);

  return (
    <video
      ref={ref}
      id={id}
      src={v.src}
      poster={v.poster}
      width={v.wide ? 960 : 540}
      height={v.wide ? 540 : 960}
      controls
      playsInline
      preload="none"
    >
      <track
        kind="captions"
        srcLang={spoken}
        label={ownName(spoken)}
        src={v.captions}
        default={first === spoken}
      />
      {v.captions &&
        langs
          .slice(1)
          .map((l) => (
            <track
              key={l}
              kind="captions"
              srcLang={l}
              label={ownName(l)}
              src={captionsIn(v.captions as string, l)}
              default={l === first}
            />
          ))}
    </video>
  );
}
