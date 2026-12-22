// What the player and the editor share for a watermarked file: its play, share and Kazi links
// from a result's _meta, and "Share for discussion". The people added get an email with a link to
// the video's page (Kazi). There they watch it, open the supporting documents, reply, and ask Kazi,
// which reads the documents. "Show me" makes the share first with nobody emailed and opens it in
// Kazi as the sender; Send then goes out on that same share. Opening the dialog tells the person's
// agent what it is (ui/update-model-context) and asks it, as them, to explain (ui/message). Words
// are plain English: most people using this speak it as a second language.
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
  .sh small { font-weight: 400; font-size: 12px; color: var(--muted, #a1a1aa); }
  .sh input[type="text"], .sh textarea { font: inherit; font-size: 14px; color: var(--fg, #f2f2f3); background: var(--card-2, rgba(255,255,255,.05));
    border: 1px solid var(--line, rgba(255,255,255,.12)); border-radius: 9px; padding: 8px 10px; }
  .sh textarea { min-height: 64px; resize: vertical; }
  .sh .sh-docs { display: grid; gap: 6px; padding: 10px; border: 1.5px dashed var(--line, rgba(255,255,255,.2)); border-radius: 10px; }
  .sh .sh-docs.over { border-color: var(--accent, #7c5cff); }
  .sh .sh-add { padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line, rgba(255,255,255,.12));
    background: none; color: var(--fg, #f2f2f3); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .sh .sh-docs ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .sh .sh-docs ul:empty { display: none; }
  .sh .sh-docs li { display: flex; gap: 8px; align-items: center; font-weight: 400; color: var(--fg, #f2f2f3); font-size: 13px; }
  .sh .sh-docs li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sh .sh-docs li button { background: none; border: 0; color: var(--muted, #a1a1aa); cursor: pointer; font: inherit; padding: 0 4px; }
  .sh .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .sh .sh-foot { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
  .sh .sh-quiet { display: flex; gap: 12px; margin-right: auto; }
  .sh .sh-link { background: none; border: 0; padding: 0; color: var(--muted, #a1a1aa); font: inherit; font-size: 12px; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
  .sh .note { font-size: 12px; min-height: 1em; }
  .sh .note.err { color: #e5484d; }`;

  const LABEL = 'Share for discussion';
  const ASK = 'Can you explain this to me?';
  const PLAY = 'cuttingfloor/play_url';
  const PLAYS = 'cuttingfloor/play_urls';
  const SHARES = 'cuttingfloor/share_urls';
  const KAZIS = 'cuttingfloor/kazi_urls';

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
  const credits = (x) => `${Math.round(x * 100) / 100} credit${x === 1 ? '' : 's'}`;

  /**
   * Puts a result's links (its _meta, never shown to the model) on the file they are for, and on a
   * job's result inside: the short-lived play link of a watermarked file (url null), and the
   * owner's share link and Kazi download link for the file's page, by release id (the page's last
   * segment).
   */
  function withLinks(data, meta) {
    if (!data || !meta) return data;
    const one = meta[PLAY];
    const many = meta[PLAYS] || {};
    const shares = meta[SHARES] || {};
    const kazis = meta[KAZIS] || {};
    for (const d of [data, data.result]) {
      // A job's handle is not the file: its links go on the result inside, or the view would
      // try to play the handle and lose the file's watermark.
      if (!d || typeof d !== 'object' || (d.status && d.result)) continue;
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
        if (kazis[release]) d.kazi_url = kazis[release];
      }
    }
    return data;
  }

  /** Whether the file can be shared for discussion: a watermarked file with its page. */
  const canShare = (file) => Boolean(file?.watermarked && file.page_url);

  /**
   * What the person's agent is told when they open the dialog: what Share for discussion is, what
   * the dialog holds, and the facts it needs to help (free to share and watch; this file's
   * download price against their balance; the way to download it on Kazi). Plain words, so the
   * agent can put it in the person's own words and language.
   */
  function brief(file) {
    const name = file.name || 'this video';
    const price = file.release_credits;
    const left = file.credits_left;
    return [
      `The person pressed "${LABEL}" on ${name} in the cuttingfloor view and asked you to explain it.`,
      'What it does: they send this video by email to the people they choose, with supporting documents (notes, slides, a paper, readings: anything that supports the topic). Each person gets one link. It opens the video on Kazi. There they watch it, open the documents, reply to everyone it was sent to, and ask Kazi questions. Kazi reads the documents, so it can answer questions about the topic when the sender is not there.',
      'The dialog has: Send to (email addresses, as many as they like); Supporting documents (add files or drop them in); Message (what to look at or think about); Show me (opens the share in Kazi as them, so they see what people will get, before anyone gets an email); Send.',
      'Facts: sharing and watching are free. People sign in to Kazi with the email it was sent to. Only those people see the documents and the replies. The people it is sent to cannot download the video.',
      typeof price === 'number'
        ? `Download: the full-quality copy of this video uses ${credits(price)}${typeof left === 'number' ? `; they have ${credits(left)}` : left === null ? '; their account has no credit limit' : ''}.${file.kazi_url ? ` Or download it on Kazi now: ${file.kazi_url}` : ''}`
        : file.kazi_url
          ? `Or download it on Kazi now: ${file.kazi_url}`
          : '',
      'Help them in their own words and language: say simply what it does, help them choose who to send it to and which documents to add, and suggest Show me before Send.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  /** The brief the views keep in their context once Share was opened (none before). */
  let current = '';
  const told = new Set();

  /**
   * Opens the dialog for a file (from withLinks). o: { openLink(url), btnClass (the view's button
   * class), request(method, params) and caps (the host's capabilities) to tell the agent, and
   * context() (the view's own context text, kept beside the brief) }.
   */
  function open(file, o) {
    if (!document.getElementById('sh-css')) {
      const s = document.createElement('style');
      s.id = 'sh-css';
      s.textContent = CSS;
      document.head.append(s);
    }
    tellAgent(file, o);
    const btn = o.btnClass || 'act';
    const emails = el('input', {
      type: 'text',
      id: 'sh-emails',
      placeholder: 'name@example.com, another@example.com',
      autocomplete: 'email',
    });
    const message = el('textarea', {
      id: 'sh-message',
      placeholder: 'What should they look at or think about?',
    });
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
      el('span', {}, 'Supporting documents'),
      el(
        'small',
        {},
        'Files that support your topic and your video: notes, slides, a paper, readings.',
      ),
      list,
      el('div', { class: 'row' }, add, el('small', {}, 'or drop files here')),
      files,
    );
    const note = el('div', { class: 'note', role: 'status' });
    const show = el(
      'button',
      { class: btn, type: 'button' },
      el('span', { class: 'lbl' }, 'Show me'),
    );
    const send = el(
      'button',
      { class: `${btn} primary`, type: 'button' },
      el('span', { class: 'lbl' }, 'Send'),
    );
    const copy = el('button', { class: 'sh-link', type: 'button' }, 'Copy link');
    const cancel = el('button', { class: 'sh-link', type: 'button' }, 'Close');
    const box = el(
      'div',
      { class: 'sh', role: 'dialog', 'aria-label': LABEL },
      el('h2', {}, LABEL),
      el(
        'p',
        {},
        'They watch your video on Kazi and ask questions. Kazi learns your topic from the documents you add. So it can answer them when you are not there. Sharing is free.',
      ),
      el('label', {}, 'Send to', emails),
      docs,
      el('label', {}, 'Message', message),
      note,
      el('div', { class: 'sh-foot' }, el('div', { class: 'sh-quiet' }, copy, cancel), show, send),
      el(
        'small',
        {},
        'Show me opens it in Kazi as you, with your documents. Nobody gets an email yet.',
      ),
    );
    const back = el('div', { class: 'sh-back' }, box);
    const close = () => back.remove();
    back.addEventListener('click', (e) => {
      if (e.target === back) close();
    });
    cancel.addEventListener('click', close);
    function setNote(text, err) {
      note.textContent = text;
      note.classList.toggle('err', Boolean(err));
    }
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(file.page_url);
        setNote("Link copied. It opens the video's page on Kazi.");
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
    if (!file.share_url) {
      send.disabled = true;
      show.disabled = true;
      setNote('Sharing needs a fresh link. Ask for the video again, then share.');
    }

    const newKey = () =>
      (crypto.randomUUID && crypto.randomUUID()) ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    // What the share holds now: Show me's share is used by Send only while this is unchanged.
    const contents = () =>
      JSON.stringify([message.value.trim(), picked.map((f) => [f.name, f.size, f.lastModified])]);
    // Show me's share (post_id) and what it held; one key per share, so sending again after a
    // dropped answer makes nothing twice.
    let draft = null;
    let key = newKey();
    let keyFor = '';

    /** Posts to this server's share link; uploads each document Kazi asks for. */
    async function post(body) {
      const r = await fetch(file.share_url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.message || 'The share could not be sent.');
      const sending = body.attachments ? picked.slice() : [];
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
      return out;
    }
    const content = () => ({
      ...(message.value.trim() ? { message: message.value.trim() } : {}),
      ...(picked.length
        ? {
            attachments: picked.map((f) => ({
              name: f.name,
              content_type: f.type || 'application/octet-stream',
              size_bytes: f.size,
            })),
          }
        : {}),
    });
    const keyNow = (what) => {
      const k = `${what}:${contents()}`;
      if (keyFor !== k) {
        keyFor = k;
        key = newKey();
      }
      return key;
    };

    show.addEventListener('click', async () => {
      show.disabled = true;
      try {
        if (!draft || draft.contents !== contents()) {
          setNote('Getting it ready…');
          const out = await post({ recipients: [], ...content(), idempotency_key: keyNow('show') });
          draft = {
            post_id: out.post_id,
            page_url: out.page_url || file.page_url,
            contents: contents(),
          };
        }
        setNote('Opened in Kazi. Nobody got an email. Send when it looks right.');
        o.openLink(draft.page_url);
      } catch (e) {
        setNote(String(e?.message || 'It could not open just now.'), true);
      } finally {
        show.disabled = !file.share_url;
      }
    });

    send.addEventListener('click', async () => {
      const recipients = emails.value
        .split(/[\s,;]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      if (!recipients.length) return setNote('Add at least one email.', true);
      send.disabled = true;
      setNote('Sending…');
      try {
        // After Show me, unchanged: the same share goes to them. Otherwise one share with it all.
        const same = draft && draft.contents === contents();
        const out = await post(
          same
            ? { recipients, post_id: draft.post_id, idempotency_key: keyNow(`send:${recipients}`) }
            : { recipients, ...content(), idempotency_key: keyNow(`send:${recipients}`) },
        );
        const all = out.recipients || [];
        const failed = all.filter((x) => x.status === 'failed').map((x) => x.email);
        const sent = all.length - failed.length;
        setNote(
          failed.length
            ? `Sent to ${sent}. Not sent to ${failed.join(', ')}.`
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

  /**
   * Tells the person's agent what they opened: the brief in the view's context slot (it starts no
   * turn), then, once per file, "Can you explain this to me?" as their message, which starts the
   * turn (they did press Share). Only what the host advertises.
   */
  function tellAgent(file, o) {
    const caps = o.caps || {};
    if (!o.request) return;
    // The view's own context, read before the brief is kept, so it is not in there twice.
    const own = o.context?.();
    current = brief(file);
    if (caps.updateModelContext) {
      const text = [own, current].filter(Boolean).join('\n\n');
      o.request('ui/update-model-context', {
        content: [{ type: 'text', text }],
        structuredContent: { share_for_discussion: current },
      }).catch(() => {});
    }
    const id = file.page_url;
    if (caps.message && !told.has(id)) {
      told.add(id);
      o.request('ui/message', { role: 'user', content: [{ type: 'text', text: ASK }] }).catch(() =>
        told.delete(id),
      );
    }
  }

  window.cfShare = { LABEL, withLinks, canShare, open, brief, current: () => current };
})();
