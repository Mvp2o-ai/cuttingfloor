// What the player and the editor share for a watermarked file: its play and share links from a
// result's _meta, and "Share for discussion". The people added get an email with a link to the
// video's page (Kazi), where they watch it, open the documents sent with it and talk about it;
// the message and the documents start that discussion. The dialog leads with who and what to send:
// documents (notes, slides, a paper, readings) are the point, not an afterthought. Sharing is free.
// player.ts inlines it at the top of each view's script; it defines window.cfShare.
(() => {
  const CSS = `
  .sh-back { position: fixed; inset: 0; z-index: 40; background: rgba(0,0,0,.45); display: grid; place-items: center; padding: 12px; }
  .sh { width: min(460px, 100%); max-height: calc(100vh - 24px); overflow: auto; background: var(--card, #1b1b1f); color: var(--fg, #f2f2f3);
    border: 1px solid var(--line, rgba(255,255,255,.12)); border-radius: var(--radius, 12px); padding: 16px; display: grid; gap: 12px;
    box-shadow: 0 16px 40px rgba(0,0,0,.4); font: 14px/1.4 var(--font, system-ui, sans-serif); text-align: left; }
  .sh h2 { margin: 0; font-size: 16px; }
  .sh p { margin: 0; color: var(--muted, #a1a1aa); font-size: 13px; }
  .sh label, .sh .field { display: grid; gap: 4px; font-size: 12px; font-weight: 600; color: var(--muted, #a1a1aa); }
  .sh input[type="text"], .sh textarea { font: inherit; font-size: 14px; color: var(--fg, #f2f2f3); background: var(--card-2, rgba(255,255,255,.05));
    border: 1px solid var(--line, rgba(255,255,255,.12)); border-radius: 9px; padding: 8px 10px; }
  .sh textarea { min-height: 64px; resize: vertical; }
  .sh .sh-docs { display: grid; gap: 6px; padding: 10px; border: 1.5px dashed var(--line, rgba(255,255,255,.2)); border-radius: 10px; }
  .sh .sh-docs.over { border-color: var(--accent, #7c5cff); }
  .sh .sh-docs small { font-weight: 400; }
  .sh .sh-add { justify-self: start; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line, rgba(255,255,255,.12));
    background: none; color: var(--fg, #f2f2f3); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .sh .sh-docs ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .sh .sh-docs li { display: flex; gap: 8px; align-items: center; font-weight: 400; color: var(--fg, #f2f2f3); font-size: 13px; }
  .sh .sh-docs li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sh .sh-docs li button { background: none; border: 0; color: var(--muted, #a1a1aa); cursor: pointer; font: inherit; padding: 0 4px; }
  .sh .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .sh .row.end { justify-content: flex-end; }
  .sh .note { font-size: 12px; min-height: 1em; }
  .sh .note.err { color: #e5484d; }`;

  const LABEL = 'Share for discussion';
  const PLAY = 'cuttingfloor/play_url';
  const PLAYS = 'cuttingfloor/play_urls';
  const SHARES = 'cuttingfloor/share_urls';

  const bytes = (n) =>
    n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...kids.filter((x) => x != null));
    return e;
  };

  /**
   * Puts a result's links (its _meta, never shown to the model) on the file they are for, and on a
   * job's result inside: the short-lived play link of a watermarked file (url null), and the
   * owner's share link for the file's page, by release id (the page's last segment).
   */
  function withLinks(data, meta) {
    if (!data || !meta) return data;
    const one = meta[PLAY];
    const many = meta[PLAYS] || {};
    const shares = meta[SHARES] || {};
    for (const d of [data, data.result]) {
      if (!d || typeof d !== 'object') continue;
      if (!d.url) {
        const id =
          d.job_id ||
          d.media_id ||
          (/\/(j_[0-9a-z]{26}|m_[A-Za-z0-9_-]+)\b/.exec(d.uri || '') || [])[1];
        d.play_url = (id && many[id]) || one || d.play_url;
      }
      if (d.page_url) {
        const release = String(d.page_url).split('/').pop();
        if (shares[release]) d.share_url = shares[release];
      }
    }
    return data;
  }

  /** Whether the file can be shared for discussion: a watermarked file with its page. */
  const canShare = (file) => Boolean(file?.watermarked && file.page_url);

  /**
   * Opens the dialog for a file (from withLinks). o: { openLink(url), btnClass (the view's button
   * class) }.
   */
  function open(file, o) {
    if (!document.getElementById('sh-css')) {
      const s = document.createElement('style');
      s.id = 'sh-css';
      s.textContent = CSS;
      document.head.append(s);
    }
    const btn = o.btnClass || 'act';
    const emails = el('input', {
      type: 'text',
      placeholder: 'name@example.com, another@example.com',
      autocomplete: 'email',
    });
    const message = el('textarea', { placeholder: 'What should they look at, or think about?' });
    const files = el('input', { type: 'file', multiple: true, hidden: true });
    const picked = [];
    const list = el('ul');
    const add = el(
      'button',
      { type: 'button', class: 'sh-add', onclick: () => files.click() },
      'Add documents',
    );
    const docs = el(
      'div',
      { class: 'sh-docs field' },
      el(
        'span',
        {},
        'Documents to go with it ',
        el('small', {}, '(notes, slides, a paper, readings)'),
      ),
      list,
      el('div', { class: 'row' }, add, el('small', {}, 'or drop files here')),
      files,
    );
    const note = el('div', { class: 'note', role: 'status' });
    const send = el(
      'button',
      { class: `${btn} primary`, type: 'button' },
      el('span', { class: 'lbl' }, 'Send'),
    );
    const copy = el(
      'button',
      { class: btn, type: 'button' },
      el('span', { class: 'lbl' }, 'Copy link'),
    );
    const see = el(
      'button',
      { class: btn, type: 'button' },
      el('span', { class: 'lbl' }, "See what they'll see"),
    );
    const cancel = el(
      'button',
      { class: btn, type: 'button' },
      el('span', { class: 'lbl' }, 'Close'),
    );
    const box = el(
      'div',
      { class: 'sh', role: 'dialog', 'aria-label': LABEL },
      el('h2', {}, LABEL),
      el(
        'p',
        {},
        'Send this video with the documents behind it. Each person gets an email with a link: they watch it on Kazi, open your documents and talk it through with you there, or ask Kazi about it. Sharing is free.',
      ),
      el('label', {}, 'Send to', emails),
      docs,
      el('label', {}, 'Message', message),
      note,
      el('div', { class: 'row end' }, copy, see, cancel, send),
    );
    const back = el('div', { class: 'sh-back' }, box);
    const close = () => back.remove();
    back.addEventListener('click', (e) => {
      if (e.target === back) close();
    });
    cancel.addEventListener('click', close);
    see.addEventListener('click', () => o.openLink(file.page_url));
    function setNote(text, err) {
      note.textContent = text;
      note.classList.toggle('err', Boolean(err));
    }
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(file.page_url);
        setNote("Link copied: it opens the video's page on Kazi.");
      } catch {
        o.openLink(file.page_url);
      }
    });
    function paintDocs() {
      list.replaceChildren(
        ...picked.map((f, i) =>
          el(
            'li',
            {},
            el('span', { title: f.name }, `${f.name} (${bytes(f.size)})`),
            el(
              'button',
              {
                type: 'button',
                'aria-label': `Remove ${f.name}`,
                onclick: () => {
                  picked.splice(i, 1);
                  paintDocs();
                },
              },
              '×',
            ),
          ),
        ),
      );
      add.textContent = picked.length ? 'Add more' : 'Add documents';
    }
    const take = (more) => {
      for (const f of more)
        if (!picked.some((p) => p.name === f.name && p.size === f.size)) picked.push(f);
      paintDocs();
    };
    files.addEventListener('change', () => {
      take([...files.files]);
      files.value = '';
    });
    docs.addEventListener('dragover', (e) => {
      e.preventDefault();
      docs.classList.add('over');
    });
    docs.addEventListener('dragleave', () => docs.classList.remove('over'));
    docs.addEventListener('drop', (e) => {
      e.preventDefault();
      docs.classList.remove('over');
      take([...(e.dataTransfer?.files || [])]);
    });
    // One key per dialog: sending again after a dropped answer emails nobody twice.
    const key =
      (crypto.randomUUID && crypto.randomUUID()) ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (!file.share_url) {
      send.disabled = true;
      setNote('Sharing needs a fresh link: ask for the video again, then share.');
    }
    send.addEventListener('click', async () => {
      const recipients = emails.value
        .split(/[\s,;]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      if (!recipients.length) return setNote('Add at least one email.', true);
      const sending = [...picked];
      send.disabled = true;
      setNote('Sending…');
      try {
        const r = await fetch(file.share_url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            recipients,
            ...(message.value.trim() ? { message: message.value.trim() } : {}),
            ...(sending.length
              ? {
                  attachments: sending.map((f) => ({
                    name: f.name,
                    content_type: f.type || 'application/octet-stream',
                    size_bytes: f.size,
                  })),
                }
              : {}),
            idempotency_key: key,
          }),
        });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.message || 'The share could not be sent.');
        for (const [i, up] of (out.uploads || []).entries()) {
          // Kazi answers the uploads in the order the attachments were listed: by position, so two
          // documents with one name each get their own bytes.
          const f = sending[i];
          if (!f) continue;
          const parts = [];
          for (const part of up.parts) {
            setNote(`Uploading ${f.name}…`);
            const start = (part.part_number - 1) * up.part_size;
            // Through this server (relay_url): the storage takes no upload from a view's origin.
            const put = await fetch(part.relay_url, {
              method: 'POST',
              body: f.slice(start, start + up.part_size),
            });
            const got = await put.json().catch(() => ({}));
            if (!put.ok) throw new Error(`${f.name} did not upload.`);
            parts.push({ part_number: part.part_number, etag: got.etag });
          }
          const done = await fetch(up.complete_url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ parts }),
          });
          if (!done.ok) throw new Error(`${f.name} did not upload.`);
        }
        const all = out.recipients || [];
        const failed = all.filter((x) => x.status === 'failed').map((x) => x.email);
        const sent = all.length - failed.length;
        setNote(
          failed.length
            ? `Sent to ${sent}; not to ${failed.join(', ')}.`
            : `Sent to ${sent} ${sent === 1 ? 'person' : 'people'}.`,
          failed.length > 0,
        );
        send.querySelector('.lbl').textContent = 'Sent';
      } catch (e) {
        setNote(String(e?.message || 'The share could not be sent.'), true);
        send.disabled = false;
      }
    });
    document.body.append(back);
    emails.focus();
  }

  window.cfShare = { LABEL, withLinks, canShare, open };
})();
