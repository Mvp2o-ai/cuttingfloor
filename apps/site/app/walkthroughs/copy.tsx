'use client';

import { useState } from 'react';

/** Copies the text. Without JavaScript the text is still there to select. done: the word once copied. */
export function Copy({
  text,
  label = 'Copy prompt',
  done: doneLabel = 'Copied',
}: {
  text: string;
  label?: string;
  done?: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          },
          () => {},
        )
      }
    >
      {done ? doneLabel : label}
    </button>
  );
}
