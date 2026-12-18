'use client';

import { track } from '@vercel/analytics';
import { useState } from 'react';
import { chatgptUrl, claudeUrl } from './ask-urls.ts';

// One request for your AI, three ways to send it: a new ChatGPT chat or a new Claude chat with the
// words already typed in, or copied for any other app. Both open with nothing else: an agent
// without cuttingfloor connected says what to connect.

export function AskLinks({ ask, from }: { ask: string; from: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="ask-links">
      <a href={chatgptUrl(ask)} target="_blank" rel="noopener" data-track={`Ask ChatGPT: ${from}`}>
        Open in ChatGPT
      </a>
      <a href={claudeUrl(ask)} target="_blank" rel="noopener" data-track={`Ask Claude: ${from}`}>
        Open in Claude
      </a>
      <button
        type="button"
        className="link"
        onClick={() => {
          void navigator.clipboard?.writeText(ask).then(() => setCopied(true));
          track('Ask copied', { from });
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}
