'use client';

import { track } from '@vercel/analytics';
import { useRef, useState } from 'react';
import type { Sound } from '../lib/sounds.ts';

// The sounds a demo used, each played in the page: no sign-in, one at a time.
export function PlaySounds({ sounds, where }: { sounds: Sound[]; where: Record<string, string> }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  function play(sound: Sound) {
    const el = audio.current;
    if (!el) return;
    if (playing === sound.sound_id) {
      el.pause();
      setPlaying(null);
      return;
    }
    el.src = sound.url;
    void el.play().then(
      () => setPlaying(sound.sound_id),
      () => setPlaying(null),
    );
    track('Sound played', { pack: sound.pack, from: 'sound-effects' });
  }

  return (
    <>
      {/* biome-ignore lint/a11y/useMediaCaption: sound effects have no words to caption */}
      <audio ref={audio} onEnded={() => setPlaying(null)} preload="none" />
      <ul className="sound-list">
        {sounds.map((s) => (
          <li className="sound" key={s.sound_id}>
            <button
              type="button"
              className={`sound-play${playing === s.sound_id ? ' on' : ''}`}
              onClick={() => play(s)}
              aria-label={playing === s.sound_id ? `Stop ${s.name}` : `Play ${s.name}`}
            >
              {playing === s.sound_id ? '■' : '▶'}
            </button>
            <div className="sound-main">
              <span className="sound-name">{s.name}</span>
              <span className="sound-meta">
                {where[s.sound_id] ? `${where[s.sound_id]} · ` : ''}
                {s.category} · {s.seconds < 10 ? s.seconds.toFixed(1) : Math.round(s.seconds)} s
              </span>
            </div>
            <div className="sound-actions">
              <span className="sound-meta">{s.author ? `by ${s.author}` : s.pack}</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
