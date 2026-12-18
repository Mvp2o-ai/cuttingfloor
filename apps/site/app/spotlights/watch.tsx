'use client';

import { track } from '@vercel/analytics';
import { useState } from 'react';

// A spotlight on YouTube, shown as its picture with a play button; YouTube's player (privacy-enhanced,
// no cookies until it plays) loads only when pressed, so the page stays light with three of them.
export function Watch({ id, title, poster }: { id: string; title: string; poster: string }) {
  const [on, setOn] = useState(false);
  if (on)
    return (
      <iframe
        className="spot-frame"
        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
        title={title}
        width={960}
        height={540}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    );
  return (
    <button
      type="button"
      className="spot-frame spot-poster"
      onClick={() => {
        setOn(true);
        track('Spotlight played', { id });
      }}
      aria-label={`Play ${title}`}
    >
      <img src={poster} alt="" width={960} height={540} loading="lazy" />
      <span className="spot-play" aria-hidden="true">
        ▶
      </span>
    </button>
  );
}
