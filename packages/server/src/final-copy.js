// The Download control the player and the editor share. A watermarked file has no download: the
// control is "Remove the watermark · N", which spends its release_credits once (export.release)
// and then downloads the clean file; the user's click, with the price shown beside their balance,
// is their go-ahead. Short of credits, it says so and links pricing. Until then the file plays in
// the view and on its page (page_url). A file without the watermark downloads as it is.
// player.ts inlines it at the top of each view's script; it defines window.cfFinalCopy.
(() => {
  const CSS = `
  .fc { position: relative; display: inline-flex; }
  .fc .fc-go { border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .fc .fc-go .fc-price { font-weight: 500; opacity: .75; }
  .fc .fc-more { border-top-left-radius: 0; border-bottom-left-radius: 0; padding: 0 6px; margin-left: 1px; }
  .fc.plain .fc-go { border-radius: inherit; }
  .fc.plain .fc-more { display: none; }
  .fc .fc-go[aria-busy="true"] { cursor: progress; }
  .fc-menu { position: fixed; z-index: 50; width: min(300px, calc(100vw - 16px)); padding: 6px; border-radius: 12px;
    background: var(--card, #1b1b1f); color: var(--fg, #f2f2f3); border: 1px solid var(--line, rgba(255,255,255,.12));
    box-shadow: 0 12px 32px rgba(0,0,0,.35); font: 13px/1.4 var(--font, system-ui, sans-serif); text-align: left; }
  .fc-menu[hidden] { display: none; }
  .fc-opt { display: grid; grid-template-columns: 18px 1fr; gap: 2px 8px; align-items: start; padding: 8px; border-radius: 8px; cursor: pointer; }
  .fc-opt:hover { background: var(--card-2, rgba(255,255,255,.06)); }
  .fc-opt input { margin: 2px 0 0; accent-color: var(--accent, #7c5cff); }
  .fc-opt b { font-weight: 600; }
  .fc-opt span { grid-column: 2; color: var(--muted, #a1a1aa); font-size: 12px; }
  .fc-opt.off { cursor: default; }
  .fc-opt.off b { opacity: .6; }
  .fc-buy { grid-column: 2; justify-self: start; margin-top: 2px; padding: 0; border: 0; background: none; color: var(--accent, #7c5cff); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
  .fc-why { margin: 2px 8px 6px; padding-top: 8px; border-top: 1px solid var(--line, rgba(255,255,255,.12)); color: var(--muted, #a1a1aa); font-size: 12px; }
  .fc-why summary { cursor: pointer; color: var(--fg, #f2f2f3); list-style: none; }
  .fc-why summary::-webkit-details-marker { display: none; }
  .fc-why p { margin: 6px 0 0; }`;

  const CARET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  // One link for every app: a page about plans, never one that buys (ChatGPT's plugin rules).
  const GET_MORE = { label: 'See pricing', url: 'https://cuttingfloor.ai/pricing' };

  const n = (x) => String(Math.round(x * 100) / 100);
  const credits = (x) => `${n(x)} credit${x === 1 ? '' : 's'}`;

  /** What export.release takes for this file: its media, or the job its signed link names. */
  function releaseRef(file) {
    if (file.media_id) return { media_id: file.media_id };
    const job = /\/(j_[0-9a-z]{26})(?:\/|$)/.exec(
      `${file.uri || ''} ${file.url ? new URL(file.url).pathname : ''} ${file.page_url ? new URL(file.page_url).pathname : ''}`,
    );
    return job ? { job_id: job[1] } : null;
  }

  /**
   * o: { btnClass, icon (download svg), callTool(name, args) → structuredContent (throws on an
   * error result), save(file) downloads it, openLink(url), toast(text), onReleased(file) }.
   * Returns { node, set(file) }.
   */
  window.cfFinalCopy = function finalCopy(o) {
    if (!document.getElementById('fc-css')) {
      const s = document.createElement('style');
      s.id = 'fc-css';
      s.textContent = CSS;
      document.head.append(s);
    }
    const node = document.createElement('div');
    node.className = 'fc plain';
    node.innerHTML = `
      <button class="${o.btnClass} fc-go" type="button">${o.icon}<span class="lbl">Download</span></button>
      <button class="${o.btnClass} fc-more" type="button" aria-haspopup="true" aria-expanded="false" title="Final or review copy">${CARET}</button>`;
    const menu = document.createElement('div');
    menu.className = 'fc-menu';
    menu.hidden = true;
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'Which copy to download');
    document.body.append(menu);
    const go = node.querySelector('.fc-go');
    const more = node.querySelector('.fc-more');
    const lbl = go.querySelector('.lbl');

    let file = null;
    let busy = false;

    const price = () => file?.release_credits ?? 0;
    const left = () => file?.credits_left;
    const marked = () => Boolean(file?.watermarked && releaseRef(file));
    const affords = () => left() === null || left() === undefined || left() >= price();

    function paint() {
      const m = marked();
      node.classList.toggle('plain', !m);
      go.disabled = !file || busy;
      more.disabled = !file || busy;
      if (busy) return;
      if (!m) {
        lbl.textContent = 'Download';
        go.title = file?.watermarked ? 'Download the file (watermarked)' : 'Download the file';
        return;
      }
      lbl.innerHTML = `Remove the watermark <span class="fc-price">· ${n(price())}</span>`;
      go.title = `Removes the watermark for ${credits(price())}${typeof left() === 'number' ? ` (you have ${n(left())})` : ''}, then downloads the clean copy`;
    }

    function paintMenu() {
      const have = left();
      const cost =
        have === null
          ? `${credits(price())} · no credit cap`
          : typeof have === 'number'
            ? have < price()
              ? `${credits(price())} · you have ${n(have)}`
              : `${n(price())} of your ${credits(have)}`
            : credits(price());
      const short = !affords();
      menu.innerHTML = `
        <div class="fc-opt off"><span></span>
          <b>Remove the watermark</b><span>${cost}</span>
          ${short ? `<button class="fc-buy" type="button">${GET_MORE.label}</button>` : ''}</div>
        <details class="fc-why" open><summary>Why is there a watermark?</summary>
          <p>Watching and sharing are free: this copy plays here and on its page, where the people you share it with watch and discuss it. It has no download. Removing the watermark uses credits once, priced by its length; then it downloads clean.</p></details>`;
      menu.querySelector('details').ontoggle = place;
      const buy = menu.querySelector('.fc-buy');
      if (buy)
        buy.onclick = (e) => {
          e.preventDefault();
          o.openLink(GET_MORE.url);
        };
    }

    function place() {
      const r = more.getBoundingClientRect();
      const w = menu.offsetWidth;
      const h = menu.offsetHeight;
      menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
      // Below the button when it fits, else above it (the player's strip sits at the bottom).
      const below = r.bottom + 6 + h <= window.innerHeight;
      menu.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - h)}px`;
    }
    function open() {
      paintMenu();
      menu.hidden = false;
      more.setAttribute('aria-expanded', 'true');
      place();
    }
    function close() {
      menu.hidden = true;
      more.setAttribute('aria-expanded', 'false');
    }
    more.onclick = (e) => {
      e.stopPropagation();
      menu.hidden ? open() : close();
    };
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !menu.contains(e.target)) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) close();
    });
    window.addEventListener('resize', () => {
      if (!menu.hidden) place();
    });

    go.onclick = async () => {
      if (!file || busy) return;
      if (!marked()) return o.save(file);
      if (!affords()) return menu.hidden ? open() : close();
      busy = true;
      go.setAttribute('aria-busy', 'true');
      lbl.textContent = 'Removing watermark…';
      paint();
      try {
        const r = await o.callTool('export.release', releaseRef(file));
        file = {
          ...file,
          url: r.url,
          page_url: r.page_url,
          expires_at: r.expires_at,
          watermarked: false,
        };
        delete file.release_credits;
        delete file.watermark_note;
        file.credits_left = r.balance;
        o.toast(r.credits ? `Watermark removed: ${credits(r.credits)} used` : 'Watermark removed');
        o.onReleased?.(file);
        o.save(file);
      } catch (e) {
        o.toast(String(e?.message || 'The watermark could not be removed').split('\n')[0]);
      } finally {
        busy = false;
        go.removeAttribute('aria-busy');
        paint();
      }
    };

    return {
      node,
      // Called again whenever the view repaints; the menu closes only for a different file.
      set(f) {
        const key = (x) => x?.url || x?.uri || x?.media_id || null;
        const fresh = key(f) !== key(file);
        file = f || null;
        if (fresh) close();
        if (!busy) paint();
      },
    };
  };
})();
