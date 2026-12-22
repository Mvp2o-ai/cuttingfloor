// The Download control the player and the editor share. The button always reads "Download". A
// watermarked file has no download of its own: pressing it pops a small confirm by the button
// saying what the download uses and what the user has, in plain words (no "watermark", which most
// people don't know); its Download spends the file's release_credits once (export.release) and
// saves the clean copy, so that press is the user's go-ahead. Short of credits, the confirm links
// pricing instead. An account without a credit cap downloads straight away. Until then the file
// plays in the view and on its page (page_url). A file without the watermark downloads as it is.
// player.ts inlines it at the top of each view's script; it defines window.cfFinalCopy.
(() => {
  const CSS = `
  .fc { position: relative; display: inline-flex; }
  .fc .fc-go[aria-busy="true"] { cursor: progress; }
  .fc-menu { position: fixed; z-index: 50; width: min(280px, calc(100vw - 16px)); padding: 12px; border-radius: 12px;
    background: var(--card, #1b1b1f); color: var(--fg, #f2f2f3); border: 1px solid var(--line, rgba(255,255,255,.12));
    box-shadow: 0 12px 32px rgba(0,0,0,.35); font: 13px/1.4 var(--font, system-ui, sans-serif); text-align: left; }
  .fc-menu[hidden] { display: none; }
  .fc-menu b { display: block; font-size: 14px; font-weight: 600; margin-bottom: 4px; }
  .fc-menu p { margin: 0 0 4px; color: var(--muted, #a1a1aa); font-size: 12px; }
  .fc-menu .fc-cost { color: var(--fg, #f2f2f3); font-size: 13px; }
  .fc-row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px; }
  .fc-row button { padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line, rgba(255,255,255,.12));
    background: none; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
  .fc-row .fc-yes { background: var(--accent, #7c5cff); border-color: transparent; color: #fff; }`;

  // One link for every app: a page about plans, never one that buys (ChatGPT's plugin rules).
  const GET_MORE = { label: 'Get credits', url: 'https://cuttingfloor.ai/pricing' };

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
    node.className = 'fc';
    node.innerHTML = `<button class="${o.btnClass} fc-go" type="button" aria-haspopup="dialog" aria-expanded="false">${o.icon}<span class="lbl">Download</span></button>`;
    const menu = document.createElement('div');
    menu.className = 'fc-menu';
    menu.hidden = true;
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'Download');
    document.body.append(menu);
    const go = node.querySelector('.fc-go');
    const lbl = go.querySelector('.lbl');

    let file = null;
    let busy = false;

    const price = () => file?.release_credits ?? 0;
    const left = () => file?.credits_left;
    const marked = () => Boolean(file?.watermarked && releaseRef(file));
    const uncapped = () => left() === null;
    const affords = () => uncapped() || left() === undefined || left() >= price();

    function paint() {
      go.disabled = !file || busy;
      if (busy) return;
      lbl.textContent = 'Download';
      go.title = marked()
        ? `Download the full-quality video (${credits(price())})`
        : 'Download the file';
    }

    function paintMenu() {
      const have = left();
      const short = !affords();
      const after = typeof have === 'number' && !short ? ` (${n(have - price())} after)` : '';
      menu.innerHTML = `
        <b>Download this video</b>
        <p class="fc-cost">This download: ${credits(price())}</p>
        ${typeof have === 'number' ? `<p class="fc-cost">Your balance: ${credits(have)}${after}</p>` : ''}
        <p>Full quality, without the Cutting Floor logo. Watching and sharing stay free.</p>
        <div class="fc-row"><button class="fc-no" type="button">Not now</button>
          <button class="fc-yes" type="button">${short ? GET_MORE.label : 'Download'}</button></div>`;
      menu.querySelector('.fc-no').onclick = close;
      menu.querySelector('.fc-yes').onclick = () => {
        close();
        short ? o.openLink(GET_MORE.url) : release();
      };
    }

    function place() {
      const r = go.getBoundingClientRect();
      const w = menu.offsetWidth;
      const h = menu.offsetHeight;
      menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
      // Above the button when it fits (the player's strip sits at the bottom), else below it.
      const above = r.top - 6 - h >= 8;
      menu.style.top = `${above ? r.top - 6 - h : Math.min(window.innerHeight - h - 8, r.bottom + 6)}px`;
    }
    function open() {
      paintMenu();
      menu.hidden = false;
      go.setAttribute('aria-expanded', 'true');
      place();
      menu.querySelector('.fc-yes').focus();
    }
    function close() {
      menu.hidden = true;
      go.setAttribute('aria-expanded', 'false');
    }
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !menu.contains(e.target) && !go.contains(e.target)) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) close();
    });
    window.addEventListener('resize', () => {
      if (!menu.hidden) place();
    });

    async function release() {
      if (!file || busy) return;
      busy = true;
      go.setAttribute('aria-busy', 'true');
      lbl.textContent = 'Preparing…';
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
        o.toast(
          r.credits
            ? `Downloading · ${credits(r.credits)} used${typeof r.balance === 'number' ? `, ${n(r.balance)} left` : ''}`
            : 'Downloading',
        );
        o.onReleased?.(file);
        o.save(file);
      } catch (e) {
        o.toast(
          String(e?.message || 'The download could not be prepared: nothing was spent').split(
            '\n',
          )[0],
        );
      } finally {
        busy = false;
        go.removeAttribute('aria-busy');
        paint();
      }
    }

    go.onclick = (e) => {
      e.stopPropagation();
      if (!file || busy) return;
      if (!marked()) return o.save(file);
      if (uncapped()) return release();
      menu.hidden ? open() : close();
    };

    return {
      node,
      // Called again whenever the view repaints; the confirm closes only for a different file.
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
