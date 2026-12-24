'use client';

import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import type { DemoAnswer, DemoShare } from '../../content/demos.ts';

// The free share for discussion after an edit, recreated from a real share: the editor's Share
// for discussion dialog, the email a recipient gets, the video's page on Kazi and the recipient's
// own Ask Kazi chat, with Kazi's real answers. A 960x600 stage scaled to fit (on a phone, zoomed
// to the part of each screen that matters), beside the steps. The server renders it finished, so
// every word is in the HTML; in view, it plays from the top and loops. Reduced motion keeps the
// finished state, and a step shows its own last frame.

const EMAILS = 70; // characters a second, typing the addresses
const NOTE = 90; // characters a second, typing the message
const ASK = 60; // characters a second, typing a question
const BLOCK = 1.3; // seconds between the blocks of an answer
const MOVE = 0.9; // seconds the pointer takes to move

type Scene = 'share' | 'mail' | 'signin' | 'page' | 'chat';
type Point = { at: number; x: number; y: number; press?: boolean };

/** When everything happens, in seconds from the top of the loop. */
function plan(share: DemoShare) {
  const to = share.groups.flatMap((g) => g.people.map((p) => p.email)).join(', ');
  const moves: Point[] = [{ at: 0, x: 700, y: 420 }];
  const press = (at: number, x: number, y: number) => {
    moves.push({ at: at - MOVE, x, y }, { at, x, y, press: true });
    return at;
  };
  const steps: number[] = [0];
  // 1: Share for discussion opens the dialog.
  const share1 = press(2.4, 470, 98);
  const dialog = share1 + 0.2;
  steps.push(dialog + 2);
  // 2: the addresses, group by group.
  const focusTo = press(steps[1] + 1, 480, 222);
  const typeTo = focusTo + 0.2;
  const groupAt = share.groups.map((_, i) => {
    const before = share.groups
      .slice(0, i)
      .flatMap((g) => g.people.map((p) => p.email))
      .join(', ');
    return typeTo + (before ? before.length + 2 : 0) / EMAILS;
  });
  steps.push(typeTo + to.length / EMAILS + 1.2);
  // 3: the documents drop in, then the message.
  const filesAt = steps[2];
  const dropAt = share.documents.map((_, i) => filesAt + 0.9 + i * 0.65);
  const typeNote = filesAt + 0.9 + share.documents.length * 0.65 + 0.4;
  steps.push(typeNote + share.message.length / NOTE + 1);
  // 4: Send.
  const send = press(steps[3] + 1, 668, 470);
  const sent = send + 0.7;
  steps.push(sent + 2.2);
  // 5: the email, signing in, the page, Ask Kazi, the questions.
  const mail = steps[4];
  const newMail = mail + 0.7;
  const openMail = press(mail + 1.6, 220, 100) + 0.15;
  const watch = press(openMail + 2.3, 560, 228);
  const signIn = watch + 0.2;
  const go = press(signIn + 2, 480, 330);
  const page = go + 0.3;
  const ask = press(page + 3.5, 838, 34);
  const chat = ask + 1.4;
  moves.push({ at: chat, x: 960, y: 640 });
  let t = chat;
  const qa = share.qa.map((item) => {
    const typeAt = t + 0.3;
    const sendAt = typeAt + item.question.length / ASK + 0.4;
    const answerAt = sendAt + 1.8;
    const end = answerAt + item.answer.length * BLOCK + 3.2;
    t = end;
    return { typeAt, sendAt, answerAt, end };
  });
  return {
    to,
    moves,
    steps,
    beats: { dialog, focusTo, typeTo, groupAt, dropAt, typeNote, send, sent },
    mail: { newMail, openMail, watch, signIn, go, page, ask, chat },
    qa,
    length: t + 0.6,
  };
}

const slice = (text: string, since: number, cps: number) =>
  since <= 0 ? '' : text.slice(0, Math.floor(since * cps));

/** On a phone, the stage's left edge for each screen, so the part that matters fills the frame. */
const FOCUS: Record<Scene, number> = { share: 200, mail: 430, signin: 200, page: 400, chat: 380 };

export function ShareFlow({ share }: { share: DemoShare }) {
  const p = useMemo(() => plan(share), [share]);
  const frame = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // Infinity is the finished state: what the server renders and reduced motion keeps.
  const [t, setT] = useState(Number.POSITIVE_INFINITY);
  const [paused, setPaused] = useState(false);
  const [box, setBox] = useState({ k: 1, narrow: false });
  // The answer shown when it's finished: the viewer can pick another question.
  const [pick, setPick] = useState(0);
  const clock = useRef({ offset: 0, start: 0, paused: false, playing: false, still: false });

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => {
      const narrow = window.matchMedia('(max-width: 820px)').matches;
      setBox({ k: el.clientWidth / (narrow ? 560 : 960), narrow });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const c = clock.current;
    c.still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (c.still) return;
    let raf = 0;
    const tick = (now: number) => {
      if (!c.start) c.start = now;
      if (!c.paused) setT((c.offset + (now - c.start) / 1000) % p.length);
      raf = requestAnimationFrame(tick);
    };
    const seen = new IntersectionObserver(
      ([e]) => {
        const on = e?.isIntersecting ?? false;
        if (on && !c.playing) {
          c.playing = true;
          c.start = 0;
          raf = requestAnimationFrame(tick);
        } else if (!on && c.playing) {
          c.playing = false;
          c.offset = 0;
          cancelAnimationFrame(raf);
        }
      },
      { threshold: 0.35 },
    );
    seen.observe(el);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [p.length]);

  const done = t === Number.POSITIVE_INFINITY;
  /** Jump to a step: its start when playing, its last frame when motion is reduced. */
  const seek = (i: number) => {
    const c = clock.current;
    if (c.still) {
      const end = (p.steps[i + 1] ?? p.length) - 0.05;
      setT(end);
      return;
    }
    c.offset = p.steps[i] ?? 0;
    c.start = 0;
    c.paused = false;
    setPaused(false);
    if (!c.playing) setT(c.offset);
  };
  const toggle = () => {
    const c = clock.current;
    if (c.still) return;
    if (!c.paused) {
      c.offset = t === Number.POSITIVE_INFINITY ? 0 : t;
    } else {
      c.start = 0;
    }
    c.paused = !c.paused;
    setPaused(c.paused);
  };

  // Where we are.
  const T = done ? p.length : t;
  let step = 0;
  for (const [i, at] of p.steps.entries()) if (T >= at) step = i;
  const b = p.beats;
  const m = p.mail;
  const scene: Scene = done
    ? 'chat'
    : T < m.signIn && T >= p.steps[4]
      ? 'mail'
      : T >= m.signIn && T < m.page
        ? 'signin'
        : T >= m.page && T < m.chat
          ? 'page'
          : T >= m.chat
            ? 'chat'
            : 'share';
  const shown = scene === 'signin' ? 'mail' : scene;

  let cursor = p.moves[0] as Point;
  for (const mv of p.moves) if (T >= mv.at) cursor = mv;
  const pressing = p.moves.some((mv) => mv.press && T >= mv.at - 0.16 && T < mv.at);

  const dialogOn = T >= b.dialog;
  const to = T >= p.steps[2] ? p.to : slice(p.to, T - b.typeTo, EMAILS);
  const note = T >= p.steps[4] ? share.message : slice(share.message, T - b.typeNote, NOTE);
  const docs = b.dropAt.map((at) => T >= at + 0.35);
  const dropping = T >= p.steps[2] && T < b.typeNote - 0.2;

  // The question being typed, and the one on screen.
  const live = p.qa.findIndex((q) => T >= q.typeAt && T < q.end);
  const q = done ? pick : Math.max(0, live);
  const beat = p.qa[q];
  const item = share.qa[q];
  const asking = !done && beat && T >= beat.typeAt && T < beat.sendAt;
  const blocks =
    done || !beat
      ? (item?.answer.length ?? 0)
      : Math.max(0, Math.floor((T - beat.answerAt) / BLOCK) + 1);

  const caption = done
    ? ''
    : scene === 'share'
      ? T < b.dialog
        ? 'Her defense video is done, in the chat where she made it'
        : step === 1
          ? `Her ${share.groups.map((g) => g.role.toLowerCase()).join(', ')}`
          : step === 2
            ? T < b.typeNote
              ? 'The documents behind the talk'
              : 'And a note'
            : step === 3
              ? 'Send. Sharing is free.'
              : 'Share for discussion'
      : scene === 'mail'
        ? `${first(share.viewer.name)}, a classmate, gets the email`
        : scene === 'signin'
          ? 'She signs in to Kazi, free, with that email'
          : scene === 'page'
            ? T < m.ask
              ? `Her video, her note and her documents. Only the people ${first(share.sender)} named see the documents.`
              : 'Ask Kazi about this: her own chat, with the documents and the video'
            : asking
              ? ''
              : beat && T < beat.answerAt
                ? 'Kazi reads the documents and watches the video'
                : 'Its real answer, shortened';

  const stage: CSSProperties = {
    transform: `scale(${box.k}) translateX(${box.narrow ? -FOCUS[shown] : 0}px)`,
    ['--sf-capx' as string]: `${(box.narrow ? FOCUS[shown] : 0) + 18}px`,
  };
  const everyone = share.groups.flatMap((g) => g.people);

  return (
    <div className="sf" ref={root}>
      <div className="sf-side">
        <ol className="sf-steps">
          {share.steps.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                aria-current={i === step ? 'step' : undefined}
                onClick={() => seek(i)}
              >
                <span className="n">0{i + 1}</span>
                <span className="t">{s.title}</span>
                <span className="d">{s.line}</span>
                <span className="bar">
                  <i
                    style={{
                      width:
                        i === step
                          ? `${Math.min(100, ((T - (p.steps[i] ?? 0)) / ((p.steps[i + 1] ?? p.length) - (p.steps[i] ?? 0))) * 100)}%`
                          : 0,
                    }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
        <p className="sf-line">{share.steps[step]?.line}</p>
        <div className="sf-ctl">
          <button type="button" onClick={toggle}>
            {paused ? 'Play' : 'Pause'}
          </button>
          <button type="button" onClick={() => seek(0)}>
            Replay
          </button>
        </div>
        <p className="sf-note">{share.note}</p>
      </div>

      <div
        className="sf-frame"
        ref={frame}
        style={{ aspectRatio: box.narrow ? '560/600' : '960/600' }}
      >
        <div className="sf-stage" style={stage}>
          <div
            className={`sf-scene${shown === 'share' ? ' on' : ''}`}
            aria-hidden={shown !== 'share'}
          >
            <div className="sf-host">
              <p className="sf-chatline">Here is your video. It plays below.</p>
              <div className="sf-ed">
                <div className="sf-ed-top">
                  <span className="sf-ed-ttl">Export</span>
                  <span className="sf-ed-btn">Ask Claude</span>
                  <span
                    className={`sf-ed-btn pri${T >= b.dialog - 1 && T < b.dialog ? ' hit' : ''}`}
                  >
                    Share for discussion
                  </span>
                  <span className="sf-ed-btn">Download</span>
                </div>
                <div className="sf-ed-vid">
                  {/* biome-ignore lint/performance/noImgElement: a still inside a scaled stage; next/image adds nothing */}
                  <img src={share.frame} alt="" width={960} height={540} />
                  <span className="sf-wm">Cutting Floor AI</span>
                </div>
                <div className="sf-ed-ctrl">
                  <span className="sf-play" />
                  <span>2:07.40 / 3:51.12</span>
                </div>
                <div className="sf-ed-tl">
                  <i />
                  <i className="a" />
                </div>
              </div>
            </div>
            <div className={`sf-dim${dialogOn ? ' on' : ''}`} />
            <div className="sf-files" hidden={!dropping}>
              {share.documents.map((d, i) => (
                <div key={d.name} className={`sf-file${T >= (b.dropAt[i] ?? 0) ? ' gone' : ''}`}>
                  <span className={`ic${d.name.endsWith('.csv') ? ' csv' : ''}`}>
                    {d.name.split('.').pop()?.toUpperCase()}
                  </span>
                  {d.name}
                </div>
              ))}
            </div>
            <div className={`sf-dlg${dialogOn ? ' on' : ''}`}>
              <h3>Share for discussion</h3>
              <p>
                They watch your video on Kazi and ask questions. Kazi learns your topic from the
                documents you add. So it can answer them when you are not there. Sharing is free.
              </p>
              <div>
                <div className="lbl">Send to</div>
                <div className={`in${T >= b.focusTo && T < p.steps[2] ? ' focus' : ''}`}>{to}</div>
              </div>
              <div className={`docs${dropping ? ' over' : ''}`}>
                <div className="lbl">Supporting documents</div>
                <small>
                  Files that support your topic and your video: notes, slides, a paper, readings.
                </small>
                <ul>
                  {share.documents.map((d, i) => (
                    <li key={d.name} className={docs[i] || done ? 'on' : ''}>
                      <span>
                        {d.name} ({d.size})
                      </span>
                      <i>×</i>
                    </li>
                  ))}
                </ul>
                <div className="row">
                  <span className="add">Add documents</span>
                  <small>or drop files here</small>
                </div>
              </div>
              <div>
                <div className="lbl">Message</div>
                <div className={`in msg${T >= b.typeNote && T < p.steps[3] ? ' focus' : ''}`}>
                  {note}
                </div>
              </div>
              <div className="sf-sent">
                {T >= b.sent ? `Sent to ${everyone.length} people.` : ''}
              </div>
              <div className="foot">
                <span className="q">
                  <span>Copy link</span>
                  <span>Close</span>
                </span>
                <span className="b">Show me</span>
                <span className={`b send${T >= b.send - 1 && T < b.sent ? ' hit' : ''}`}>Send</span>
              </div>
            </div>
            <div className="sf-roles">
              {share.groups.map((g, i) => (
                <div key={g.role} className={`sf-role${T >= (b.groupAt[i] ?? 0) ? ' on' : ''}`}>
                  <b>{g.role}</b>
                  <span>{g.people.map((x) => x.name).join(', ')}</span>
                </div>
              ))}
            </div>
          </div>

          <div
            className={`sf-scene${shown === 'mail' ? ' on' : ''}`}
            aria-hidden={shown !== 'mail'}
          >
            <div className="sf-mail">
              <div className="inbox">
                <h4>Inbox · {share.viewer.email}</h4>
                <div className={`m new${T >= m.newMail ? ' on' : ''}`}>
                  <b>
                    {share.sender} shared {share.name} with you
                  </b>
                  Watch and discuss. {share.message.slice(0, 40)}…
                </div>
                <div className="m">
                  <b>Department office</b>Defense schedule: Thursday, room 2.14
                </div>
                <div className="m">
                  <b>Library</b>Your interlibrary loan has arrived
                </div>
              </div>
              <div className={`open${T >= m.openMail ? ' on' : ''}`}>
                <div className="sub">
                  {share.sender} shared {share.name} with you
                </div>
                <div className="from">via Kazi · to {share.viewer.email}</div>
                <div className="msg">{share.message}</div>
                <span className={`cta${T >= m.watch - 1 && T < m.signIn ? ' hit' : ''}`}>
                  Watch and discuss
                </span>
                <div className="docs">{share.documents.length} supporting documents</div>
              </div>
            </div>
            <div className={`sf-signin${scene === 'signin' ? ' on' : ''}`}>
              <div className="card">
                <h4>Watch it on Kazi, free</h4>
                <p>Sign in with the email it was sent to.</p>
                <div className="f">{share.viewer.email}</div>
                <div className={`go${T >= m.go - 1 && T < m.page ? ' hit' : ''}`}>Continue</div>
                <small>A free Kazi account. No card.</small>
              </div>
            </div>
          </div>

          <div
            className={`sf-scene${shown === 'page' ? ' on' : ''}`}
            aria-hidden={shown !== 'page'}
          >
            <div className="sf-kz">
              <div className="top">
                <div>
                  <div className="by">
                    Made with <u>Cutting Floor AI</u> · on Kazi
                  </div>
                  <div className="ttl">{share.name}</div>
                </div>
                <span
                  className={`ask${T >= m.ask - 1 && T < m.ask ? ' hit' : ''}${T >= m.ask ? ' busy' : ''}`}
                >
                  {T >= m.ask ? 'Opening…' : 'Ask Kazi about this'}
                </span>
              </div>
              {/* biome-ignore lint/performance/noImgElement: a still inside a scaled stage; next/image adds nothing */}
              <img className="vid" src={share.pageFrame} alt="" width={960} height={484} />
              <div className="disc">
                <div className="h">
                  <b>Discussion</b>
                  <span>{[first(share.sender), ...everyone.map((x) => x.name)].join(', ')}</span>
                </div>
                <div className="p">
                  <div className="w">
                    <b>{share.sender}</b> · Dec 24
                  </div>
                  {share.message}
                  <div className="docs">
                    Supporting documents
                    {share.documents.map((d) => (
                      <u key={d.name}>{d.name}</u>
                    ))}
                  </div>
                </div>
                <div className="r">
                  <div>Write a reply</div>
                </div>
              </div>
            </div>
          </div>

          <div
            className={`sf-scene${shown === 'chat' ? ' on' : ''}`}
            aria-hidden={shown !== 'chat'}
          >
            <div className="sf-kc">
              <div className="doc">
                <div className="nm">{item?.open.file}</div>
                <div className="pg">
                  <h5>{item?.open.heading}</h5>
                  {item?.open.body.map((x, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the blocks are fixed
                    <Block key={i} x={x} />
                  ))}
                </div>
              </div>
              <div className="chat">
                <div className="files">
                  {share.documents.map((d) => (
                    <span key={d.name}>{d.name}</span>
                  ))}
                  <span>▶ the video</span>
                </div>
                {done && (
                  <div className="picks">
                    {share.qa.map((x, i) => (
                      <button
                        key={x.question}
                        type="button"
                        aria-pressed={i === pick}
                        onClick={() => setPick(i)}
                      >
                        Question {i + 1}
                      </button>
                    ))}
                  </div>
                )}
                <div className="msgs">
                  {item && (done || (beat && T >= beat.sendAt)) && (
                    <>
                      <p className="you">{item.question}</p>
                      <p className={`act${done || (beat && T >= beat.answerAt) ? ' ok' : ''}`}>
                        <i />
                        {item.read}
                      </p>
                      <div className="ans">
                        {item.answer.slice(0, blocks).map((x, i) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: the blocks are fixed
                          <Block key={i} x={x} />
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <div className={`compose${asking ? ' typing' : ''}`}>
                  {asking && beat && item
                    ? slice(item.question, T - beat.typeAt, ASK)
                    : 'What do you need to get done?'}
                </div>
              </div>
            </div>
          </div>

          {caption && <div className="sf-cap">{caption}</div>}
          {!done && (
            <div
              className={`sf-cursor${pressing ? ' press' : ''}`}
              style={{ left: cursor.x, top: cursor.y }}
              aria-hidden="true"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M4 2l15 9-6.5 1.5L16 20l-3 1.5-3.5-7.5L4 18z"
                  fill="#fff"
                  stroke="#111"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const first = (name: string) => name.replace(/^(Dr\.|Prof\.)\s+/, '').split(' ')[0] ?? name;

function Block({ x }: { x: DemoAnswer }) {
  if ('table' in x) {
    const [head, ...rows] = x.table;
    return (
      <table>
        <thead>
          <tr>
            {head?.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.join('|')}>
              {r.map((c, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional
                <td key={i}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if ('quote' in x) return <blockquote>{x.quote}</blockquote>;
  return (
    <p>
      {x.lead && <b>{x.lead}</b>} {x.text}
    </p>
  );
}
