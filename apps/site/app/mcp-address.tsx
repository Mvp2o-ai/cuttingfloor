'use client';

import { useState } from 'react';
import { MCP_URL } from '../content/clients.ts';
import type { SiteLang } from '../content/langs.ts';

const TEXT: Record<SiteLang, { copy: string; copied: string }> = {
  en: { copy: 'Copy', copied: 'Copied' },
  es: { copy: 'Copiar', copied: 'Copiado' },
  ar: { copy: 'نسخ', copied: 'تم النسخ' },
  fr: { copy: 'Copier', copied: 'Copié' },
  pt: { copy: 'Copiar', copied: 'Copiado' },
  th: { copy: 'คัดลอก', copied: 'คัดลอกแล้ว' },
};

// The server address in the hero, with a copy button: the one thing a visitor pastes into their app.
export function McpAddress({
  track = 'Copy: MCP address (hero)',
  lang = 'en',
}: {
  track?: string;
  lang?: SiteLang;
}) {
  const [copied, setCopied] = useState(false);
  const t = TEXT[lang];
  return (
    <div className="code-line mcp-address">
      <code>{MCP_URL}</code>
      <button
        type="button"
        data-track={track}
        onClick={() => {
          navigator.clipboard.writeText(MCP_URL).then(() => setCopied(true));
        }}
      >
        {copied ? t.copied : t.copy}
      </button>
    </div>
  );
}
