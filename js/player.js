// The session player: walks through a list of steps (check-in, recall, lesson,
// drills, mission) one screen at a time. Used by program days, quick sets and
// the gym. Spoken drills come before anything that shows an answer.

import { html, inline, prose, bind, setHTML, $, $$, haptic, toast, scene, dialogue, lessonCard, meter, tagChips } from './ui.js';
import { icon } from './icons.js';
import * as E from './engine.js';
import { grade as previewGrade, newCard, variantIndex } from './srs.js';
import { diffDays, dayKey } from './dates.js';
import { missionLogSheet, closeMission, tacticSheet, scale11, careLink } from './shared.js';

const STEP_NAME = {
  checkin: 'Start',
  assess: 'Check-in',
  recall: 'Recall',
  learn: 'Learn',
  spot: 'Fair or pressure',
  reply: 'Say it, then compare',
  say: 'Say it',
  mission: 'Mission',
  wrap: 'Done',
};

const DEFAULT_RUBRIC = ['I said it out loud, not just in my head', 'The first sentence carried it', 'I stopped talking'];

function chunk(list, n) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

function dueWord(card, g, today) {
  const n = diffDays(today, previewGrade(card, g, today).due);
  return n <= 1 ? 'tomorrow' : `in ${n} days`;
}

/** The screens of a check-in, in order. parts come from the day's content. */
export function assessPages(parts, A) {
  const pages = [{ t: 'intro' }];
  for (const p of parts) {
    if (p.kind === 'radar') {
      const items = A.forms?.[p.form] || [];
      items.forEach((_, i) => pages.push({ t: 'radar', form: p.form, i, n: items.length }));
    } else if (p.kind === 'spoken') {
      const set = A.spoken?.[p.set] || [];
      pages.push({ t: 'spoken-intro', set: p.set, n: set.length });
      set.forEach((_, i) => pages.push({ t: 'spoken', set: p.set, i, n: set.length }));
    } else if (p.kind === 'confidence' || p.kind === 'then') {
      chunk(A.confidence || [], 5).forEach((group, i, all) => pages.push({ t: 'conf', key: p.kind, group, page: i, pages: all.length }));
    }
  }
  pages.push({ t: 'result' });
  return pages;
}

const PART_TEXT = {
  radar: (p, A) => `**${(A.forms?.[p.form] || []).length} short scenes.** For each one you decide: fair, or pressure? About half are fair. There is no feedback until the end, so the result is honest.`,
  spoken: () => '**Six things to say out loud**, then a one-minute pitch. No preparation. You check your own answers.',
  confidence: () => "**Ten quick ratings** of how sure you'd be if each situation came up tomorrow.",
  then: () => '**One look back** at where you now think you stood on day 1.',
};

/**
 * o: {
 *   ctx, steps, itemById, weekClass,
 *   start: { step, sub, ms },
 *   day, arena, away      (program days only)
 *   timed                 countdown on spoken drills (never on a program day's first meeting)
 *   rubricFor(item)       -> string[]
 *   onProgress(step, sub, ms), onDrill(), onDone(ms), onExit(), onFinish()
 *   wrap(api)             -> { body, label }
 * }
 * Returns a cleanup function.
 */
// Long enough to swallow the second tap of an accidental double tap, short enough not to be felt.
const TAP_GUARD_MS = 300;

export function runPlayer(root, o) {
  const { ctx, steps } = o;
  const { store, content } = ctx;
  const state = () => store.state;
  let today = ctx.today;

  const S = {
    i: Math.min(Math.max(0, o.start?.step || 0), steps.length - 1),
    sub: o.start?.sub || 0,
    phase: null,
    tmp: {},
  };
  let current = null;
  let ms = o.start?.ms || 0;
  let lastTick = Date.now();
  let timerId = null;
  let recorder = null;
  let stream = null;
  let audioUrl = null;
  let doneFired = false;
  let dead = false;
  // The place to resume at once the item on screen has been answered and recorded.
  let ahead = null;
  // A double tap must not land on the control that replaced the one just tapped.
  let controls = '';
  let settling = false;
  let settleTimer = null;

  // ------------------------------------------------------------- plumbing

  function tick() {
    const now = Date.now();
    ms += Math.min(now - lastTick, 90000);
    lastTick = now;
  }

  function persist(step = S.i, sub = S.sub) {
    if (o.onProgress) o.onProgress(step, sub, ms);
  }

  /** Saves the position after the current item, so quitting mid-feedback does not repeat it. */
  function persistAhead(total) {
    ahead = S.sub + 1 < total ? [S.i, S.sub + 1] : [Math.min(S.i + 1, steps.length - 1), 0];
    persist(ahead[0], ahead[1]);
  }

  /** Called when the user leaves mid-session: keeps typed text and the right place to resume. */
  function leave() {
    if (current && current.leave) current.leave();
    if (ahead) persist(ahead[0], ahead[1]);
    else persist();
  }

  function resetItem() {
    ahead = null;
    S.phase = null;
    S.tmp = {};
    stopTimer();
    stopRecording(true);
  }

  function nextStep() {
    resetItem();
    S.i = Math.min(S.i + 1, steps.length - 1);
    S.sub = 0;
    persist();
    enterStep();
    draw();
  }

  function nextSub(total) {
    if (S.sub + 1 < total) {
      resetItem();
      S.sub += 1;
      persist();
      draw();
    } else {
      nextStep();
    }
  }

  function enterStep() {
    if (steps[S.i].kind === 'wrap' && !doneFired) {
      doneFired = true;
      tick();
      if (o.onDone) o.onDone(ms);
    }
  }

  function progressOf(idx) {
    if (idx < S.i) return 1;
    if (idx > S.i) return 0;
    const total = current?.count ? current.count[1] : 1;
    const at = current?.count ? current.count[0] - 1 : 0;
    return Math.max(0.06, at / total);
  }

  function draw(animate = true) {
    if (dead) return;
    // A session can run past the 3am rollover, or be picked up the next morning.
    today = dayKey();
    stopTimer();
    const step = steps[S.i];
    const v = KIND[step.kind](step);
    if (!v) return; // the step skipped itself
    current = v;
    const body = $('#pbody', root);
    const keepScroll = !animate && body ? body.scrollTop : 0;
    setHTML(
      root,
      html`
        <div class="player ${o.weekClass || ''}">
          <div class="player-top">
            <button class="icon-btn" data-a="exit" aria-label="Close">${icon('x')}</button>
            <div class="steps" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${S.i}">
              ${steps.map((_, idx) => html`<i style="--p:${progressOf(idx)}"></i>`)}
            </div>
            <div class="player-count">${v.count ? `${v.count[0]}/${v.count[1]}` : ''}</div>
          </div>
          <div class="player-body" id="pbody"><div class="${animate ? 'step-in' : ''}">${v.body}</div></div>
          <div class="player-bar">${v.bar}</div>
        </div>
      `
    );
    const nb = $('#pbody', root);
    if (nb) nb.scrollTop = keepScroll;
    settle();
    if (v.after) v.after();
  }

  /** After the controls on screen change, taps are ignored for a moment. */
  function settle() {
    const now = `${S.i}:${S.sub}:${S.phase || ''}|${$$('[data-a]', root)
      .map((el) => el.dataset.a)
      .join(',')}`;
    if (now === controls) return;
    controls = now;
    settling = true;
    root.setAttribute('data-settling', '');
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      settling = false;
      root.removeAttribute('data-settling');
    }, TAP_GUARD_MS);
  }

  function reveal(sel) {
    requestAnimationFrame(() => {
      const el = $(sel, root);
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function toTop() {
    const b = $('#pbody', root);
    if (b) b.scrollTop = 0;
  }

  function label(kind, extra = '') {
    return html`<div class="step-label"><span class="eyebrow accent">${STEP_NAME[kind]}</span>${extra ? html`<span class="eyebrow">${extra}</span>` : ''}</div>`;
  }

  // --------------------------------------------------------------- timers

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function startTimer(secs, onEnd) {
    stopTimer();
    const t0 = performance.now();
    const size = 132;
    const r = (size - 8) / 2;
    const c = 2 * Math.PI * r;
    const update = () => {
      const left = Math.max(0, secs - (performance.now() - t0) / 1000);
      const num = $('.timer-num', root);
      const fill = $('.timer .ring-fill', root);
      if (num) num.textContent = String(Math.ceil(left));
      if (fill) fill.setAttribute('stroke-dashoffset', (c * (1 - left / secs)).toFixed(1));
      if (left <= 0) {
        stopTimer();
        onEnd();
      }
    };
    timerId = setInterval(update, 200);
    update();
  }

  function timerRing(secs) {
    const size = 132;
    const r = (size - 8) / 2;
    const c = 2 * Math.PI * r;
    return html`
      <div class="timer">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
          <circle class="ring-track" cx="66" cy="66" r="${r}" stroke-width="8" fill="none" />
          <circle class="ring-fill" cx="66" cy="66" r="${r}" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="0" transform="rotate(-90 66 66)" />
        </svg>
        <div class="timer-num" aria-live="off">${secs}</div>
      </div>
    `;
  }

  // ------------------------------------------------------------ recording
  // Optional, and off unless switched on in Settings. A take lives in memory
  // until the next drill and is never stored.

  function releaseStream() {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  }

  async function startRecording() {
    if (!state().settings.record) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (dead || S.phase !== 'run') {
        releaseStream();
        return;
      }
      const chunks = [];
      const rec = new MediaRecorder(stream);
      recorder = rec;
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        releaseStream();
        if (rec.discard || !chunks.length) return;
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        audioUrl = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' }));
        const slot = $('#rec-slot', root);
        if (slot) setHTML(slot, recPlayer());
      };
      rec.start();
      const dot = $('#rec-live', root);
      if (dot) dot.hidden = false;
    } catch {
      releaseStream();
      toast('Microphone unavailable. You can still practice out loud.');
    }
  }

  function stopRecording(discard = false) {
    if (recorder && recorder.state !== 'inactive') {
      recorder.discard = discard;
      try {
        recorder.stop();
      } catch {
        releaseStream();
      }
    } else {
      releaseStream();
    }
    recorder = null;
    if (discard && audioUrl) {
      URL.revokeObjectURL(audioUrl);
      audioUrl = null;
    }
  }

  function recPlayer() {
    if (!audioUrl) return '';
    return html`<div class="rec"><span class="cap">Your take</span><audio controls preload="metadata" src="${audioUrl}"></audio></div>`;
  }

  // -------------------------------------------------------------- helpers

  function checkList(labels, marks) {
    return html`
      <div class="checks mt-s">
        ${labels.map(
          (r, i) => html`
            <button class="check ${marks[i] ? 'on' : ''}" data-a="check" data-i="${i}" aria-pressed="${marks[i] ? 'true' : 'false'}">
              <span class="check-box">${icon('check')}</span><span>${inline(r)}</span>
            </button>
          `
        )}
      </div>
    `;
  }

  function toggleCheck(el, marks) {
    haptic();
    const i = Number(el.dataset.i);
    marks[i] = !marks[i];
    el.classList.toggle('on', marks[i]);
    el.setAttribute('aria-pressed', marks[i] ? 'true' : 'false');
  }

  function verdict(tone, title, sub = '') {
    const mark = tone === 'good' ? 'check' : tone === 'bad' ? 'x' : 'info';
    return html`
      <div class="verdict ${tone}" role="status">
        <div class="verdict-mark">${icon(mark)}</div>
        <div><div class="verdict-title">${title}</div>${sub ? html`<div class="verdict-sub">${sub}</div>` : ''}</div>
      </div>
    `;
  }

  // ---------------------------------------------------------------- steps

  const KIND = {
    // ------------------------------------------------------------ checkin
    checkin(step) {
      const d = o.day;
      const wk = content.week(d.week);
      const open = step.mission && !S.tmp.handled && state().missions[step.mission.n]?.status === 'planned' ? step.mission : null;
      const md = open ? content.day(open.n) : null;
      const handled = () => {
        S.tmp.handled = true;
        draw(false);
      };
      const body = html`
        <div class="eyebrow accent">Day ${d.n} of ${E.TOTAL_DAYS}${wk ? ` · ${wk.name}` : ''}</div>
        <h1 class="h-xl mt-s">${d.title}</h1>
        <p class="hero-goal">${inline(d.goal)}</p>
        <div class="chips mt-m">
          <span class="chip">${icon('clock')} about ${d.minutes || 15} min</span>
          ${o.arena ? html`<span class="chip">${o.arena.name}</span>` : ''}
        </div>
        ${open
          ? html`
              <div class="card mt-l" id="open-mission">
                <div class="eyebrow">Your mission from day ${open.n}</div>
                <div class="h-s mt-s">${md?.mission?.title || 'Your mission'}</div>
                ${open.then ? html`<p class="sub mt-s">${E.planSentence(open)}</p>` : html`<p class="sub mt-s">${inline(md?.mission?.do || '')}</p>`}
                <div class="stack tight mt-m">
                  <button class="btn accent block" data-a="did">${icon('check')} I did it</button>
                  <div class="grid2">
                    <button class="btn quiet small" data-a="none">It didn't come up</button>
                    <button class="btn quiet small" data-a="drop">Let it go</button>
                  </div>
                  <button class="link quiet" data-a="later">Still planning to</button>
                </div>
              </div>
            `
          : ''}
        ${o.away
          ? html`<div class="banner mt-l">${icon('info')}<div>
              You've been away ${o.away} days. There's nothing to catch up on. Today's recall is cut to three cards so you can ease back in.
            </div></div>`
          : ''}
        ${d.assess?.length
          ? html`<div class="banner mt-l">${icon('info')}<div>${
              d.n <= 2
                ? 'Today starts with a short check, before any teaching, so that day 14 and day 28 have something honest to compare with.'
                : 'Today is a check-in: the same kind of check you took at the start, with new scenes, and no drills.'
            }</div></div>`
          : ''}
        ${d.care ? html`<div class="mt-l">${careLink()}</div>` : ''}
      `;
      return {
        body,
        bar: html`<button class="btn primary" data-a="begin">Begin ${icon('arrowR')}</button>`,
        on: {
          begin: () => {
            haptic();
            nextStep();
          },
          did: () => missionLogSheet(ctx, open.n, handled),
          none: () => {
            closeMission(ctx, open.n, 'none');
            toast("Noted. Some days it doesn't come up.");
            handled();
          },
          drop: () => {
            closeMission(ctx, open.n, 'dropped');
            toast('Let go. On to today.');
            handled();
          },
          later: handled,
        },
      };
    },

    // ------------------------------------------------------------- assess
    assess(step) {
      const A = content.assess;
      const n = o.day.n;
      const pages = assessPages(step.parts, A);
      const total = pages.length;
      const p = pages[Math.min(S.sub, total - 1)];
      const count = [Math.min(S.sub, total - 1) + 1, total];
      const saved = { radar: [], confidence: {}, then: {}, spoken: {}, ...(state().days[n]?.assess || {}) };
      const save = (fn) =>
        store.update((s) => {
          const rec = (s.days[n] ||= {});
          rec.assess = { radar: [], confidence: {}, then: {}, spoken: {}, ...(rec.assess || {}) };
          fn(rec.assess, rec);
        });
      const heading = n <= 2 ? 'Your starting line' : n < E.TOTAL_DAYS ? 'Midpoint check' : 'Final check';

      if (p.t === 'intro') {
        return {
          count,
          body: html`
            ${label('assess')}
            <h2 class="h-l">${heading}</h2>
            <div class="lesson-body">
              ${step.parts.map((part) => html`<p>${inline(PART_TEXT[part.kind](part, A))}</p>`)}
              <p class="t2">This is a measuring stick, not a grade. Small changes between checks are mostly luck, and the screen will say so.</p>
            </div>
          `,
          bar: html`<button class="btn primary" data-a="go">Start ${icon('arrowR')}</button>`,
          on: { go: () => nextSub(total) },
        };
      }

      if (p.t === 'radar') {
        const item = A.forms[p.form][p.i];
        return {
          count,
          body: html`
            ${label('assess', `Scene ${p.i + 1} of ${p.n}`)}
            ${scene(item)}
            <p class="ask">Fair, or pressure?</p>
            <div class="duo">
              <button class="btn quiet" data-a="ans" data-v="fair">Fair<small>I'd take it at face value</small></button>
              <button class="btn quiet" data-a="ans" data-v="pressure">Pressure<small>something is pushing me</small></button>
            </div>
          `,
          bar: '',
          on: {
            ans: (el) => {
              haptic();
              save((a) => {
                a.radar[p.i] = el.dataset.v;
              });
              nextSub(total);
            },
          },
        };
      }

      if (p.t === 'conf') {
        const then = p.key === 'then';
        const vals = saved[p.key] || {};
        const all = p.group.every((it) => Number.isFinite(vals[it.id]));
        return {
          count,
          body: html`
            ${label('assess', then ? 'Looking back' : 'How sure are you?')}
            <h2 class="h-m">${then ? 'How sure would you honestly have been on day 1?' : 'If this came up tomorrow, how sure are you that you could do it?'}</h2>
            <p class="sub mt-s">
              ${then
                ? "People often overrate themselves before they know what a skill involves, so this second look is a fairer starting line. 0 means no chance, 10 means certain."
                : '0 means no chance. 10 means certain.'}
            </p>
            <div class="stack loose mt-l">
              ${p.group.map(
                (it) => html`
                  <div data-item="${it.id}">
                    <p class="conf-text">${it.text}</p>
                    <div class="mt-s">${scale11(it.id, Number.isFinite(vals[it.id]) ? vals[it.id] : null)}</div>
                  </div>
                `
              )}
            </div>
          `,
          bar: html`<button class="btn primary" data-a="go" ${all ? '' : 'disabled'}>Next</button>`,
          on: {
            scale: (el) => {
              haptic();
              const id = el.closest('[data-scale]').dataset.scale;
              save((a) => {
                (a[p.key] ||= {})[id] = Number(el.dataset.v);
              });
              draw(false);
            },
            go: () => nextSub(total),
          },
        };
      }

      if (p.t === 'spoken-intro') {
        return {
          count,
          body: html`
            ${label('assess', 'Out loud')}
            <h2 class="h-l">Six things to say</h2>
            <div class="lesson-body">
              <p>Each screen shows a moment. Read it, then <strong>answer out loud right away</strong>, the way you would if it happened.</p>
              <p>Don't prepare and don't polish. A rough, honest answer is what is being measured.</p>
              <p>After each one you tick what was true of your answer. Be strict. Nobody else sees this.</p>
              <p class="t2">If you can't speak where you are, come back to this later. Whispering counts. Reading silently doesn't.</p>
            </div>
          `,
          bar: html`<button class="btn primary" data-a="go">I'm ready ${icon('arrowR')}</button>`,
          on: { go: () => nextSub(total) },
        };
      }

      if (p.t === 'spoken') {
        const prompt = A.spoken[p.set][p.i];
        const labels = prompt.pitch ? A.pitchChecks : A.spokenChecks;
        const phase = S.phase || (prompt.pitch ? 'ready' : 'show');
        const toCheck = () => {
          stopTimer();
          S.phase = 'check';
          S.tmp.marks ||= labels.map(() => false);
          haptic();
          draw(false);
          toTop();
        };
        if (phase === 'ready') {
          return {
            count,
            body: html`
              ${label('assess', 'One-minute pitch')}
              <h2 class="h-l">Sixty seconds</h2>
              <p class="lesson-body">${inline(prompt.setup)}</p>
              <p class="sub mt-m">Use the same idea every time you take this check, so the takes can be compared.</p>
            `,
            bar: html`<button class="btn primary" data-a="start">${icon('mic')} Start the minute</button>`,
            on: {
              start: () => {
                S.phase = 'show';
                haptic();
                draw(false);
              },
            },
          };
        }
        if (phase === 'show') {
          return {
            count,
            body: html`
              ${label('assess', `Out loud · ${p.i + 1} of ${p.n}`)}
              ${prompt.pitch
                ? html`<div class="timer-wrap">${timerRing(prompt.secs || 60)}<div class="h-m center">Pitch it out loud now</div></div>`
                : html`${scene(prompt)}
                    <p class="ask">Answer out loud now.</p>`}
            `,
            bar: html`<button class="btn primary" data-a="done">Done speaking</button>`,
            on: { done: toCheck },
            after: () => {
              if (prompt.pitch) {
                startTimer(prompt.secs || 60, () => {
                  const el = $('.timer', root);
                  if (el) el.classList.add('done');
                });
              }
            },
          };
        }
        const marks = S.tmp.marks || labels.map(() => false);
        return {
          count,
          body: html`
            ${label('assess', prompt.skill || 'Out loud')}
            <h2 class="h-m">What was true of your answer?</h2>
            ${checkList(labels, marks)}
            <p class="cap mt-m">Tick only what really happened. An unticked box is information, not a failure.</p>
          `,
          bar: html`<button class="btn primary" data-a="go">Next</button>`,
          on: {
            check: (el) => {
              toggleCheck(el, marks);
              S.tmp.marks = marks;
            },
            go: () => {
              save((a) => {
                a.spoken[prompt.id] = marks.slice();
              });
              nextSub(total);
            },
          },
        };
      }

      // Result page.
      const res = {};
      for (const part of step.parts) {
        if (part.kind === 'radar') {
          const items = A.forms[part.form] || [];
          res.radar = { form: part.form, items, ...E.scoreRadar(items, saved.radar) };
        } else if (part.kind === 'spoken') {
          res.spoken = { set: part.set, ...E.scoreSpoken(A.spoken[part.set] || [], saved.spoken) };
        } else if (part.kind === 'confidence') {
          res.confidence = { ...saved.confidence };
        } else if (part.kind === 'then') {
          res.then = { ...saved.then };
        }
      }
      if (!state().days[n]?.assessDone) {
        store.update((s) => {
          (s.days[n] ||= {}).assessDone = true;
          const entry = { day: n, on: today };
          if (res.radar) {
            const { hit, miss, fa, cr, correct, total: t, form } = res.radar;
            entry.radar = { form, hit, miss, fa, cr, correct, total: t };
          }
          if (res.spoken) entry.spoken = res.spoken;
          if (res.confidence) entry.confidence = res.confidence;
          if (res.then) entry.then = res.then;
          s.assessments = s.assessments.filter((a) => a.day !== n);
          s.assessments.push(entry);
          s.assessments.sort((a, b) => a.day - b.day);
        });
      }
      const earlier = state().assessments.filter((a) => a.day < n);
      const firstOf = (part) => earlier.find((a) => a[part]) || null;
      const byId = res.radar ? new Map(res.radar.items.map((it) => [it.id, it])) : null;
      const wrongList = (kind) =>
        res.radar.wrong
          .filter((w) => w.kind === kind)
          .map((w) => byId.get(w.id))
          .filter(Boolean);

      const radarBlock = () => {
        const r = res.radar;
        const base = firstOf('radar');
        const ch = base ? E.radarChange(base.radar, r) : null;
        const flags = wrongList('fa');
        const misses = wrongList('miss');
        const row = (it) => html`
          <div class="review-item">
            <div class="cap">${it.cue}</div>
            ${it.setup ? html`<p class="sub">${it.setup}</p>` : ''}
            <p class="review-text">${it.lines.map((l) => `${l.who}: \u201c${l.text}\u201d`).join(' ')}</p>
            <p class="sub">${inline(it.why)}</p>
          </div>
        `;
        return html`
          <div class="card mt-m" id="radar-result">
            <div class="eyebrow">Fair or pressure</div>
            <div class="stat-grid mt-s">
              <div class="stat"><div class="stat-num">${r.hit}<small> / ${r.pressure}</small></div><div class="stat-label">Pressure caught</div></div>
              <div class="stat"><div class="stat-num">${r.fa}<small> / ${r.fair}</small></div><div class="stat-label">Wrongly flagged</div></div>
            </div>
            ${earlier
              .filter((a) => a.radar)
              .map((a) => html`<p class="cap mt-s">Day ${a.day}: caught ${a.radar.hit} of ${a.radar.hit + a.radar.miss}, wrongly flagged ${a.radar.fa} of ${a.radar.fa + a.radar.cr}.</p>`)}
            ${ch
              ? html`<p class="sub mt-m">
                  ${ch.real
                    ? `Against day ${base.day} that is ${Math.abs(ch.delta)} ${ch.delta > 0 ? 'more' : 'fewer'} right out of 30. That is more than luck usually produces.`
                    : `Against day ${base.day} that is ${ch.delta === 0 ? 'the same number' : `${Math.abs(ch.delta)} ${ch.delta > 0 ? 'more' : 'fewer'}`} right out of 30. Anything under ${E.RADAR_NOISE} can happen by luck alone, so read this as no clear change.`}
                </p>`
              : html`<p class="cap mt-m">There is no single score on purpose. Calling everything pressure would catch all 15 and wrongly flag all 15.</p>`}
          </div>
          ${flags.length
            ? html`<div class="card mt-m">
                <div class="h-s">Fair asks you flagged</div>
                <p class="cap mt-s">These come first because a wrong flag costs trust with someone who was being straight.</p>
                ${flags.map(row)}
              </div>`
            : ''}
          ${misses.length ? html`<div class="card mt-m"><div class="h-s">Pressure you let through</div>${misses.map(row)}</div>` : ''}
        `;
      };

      const confBlock = () => {
        const now = E.mean(Object.values(res.confidence));
        const base = firstOf('confidence');
        const was = base ? E.mean(Object.values(base.confidence)) : null;
        const then = res.then ? E.mean(Object.values(res.then)) : null;
        return html`
          <div class="card mt-m" id="conf-result">
            <div class="eyebrow">How sure you are</div>
            <div class="stat-grid mt-s">
              <div class="stat"><div class="stat-num">${now != null ? now.toFixed(1) : '\u2013'}<small> / 10</small></div><div class="stat-label">Average now</div></div>
              ${was != null ? html`<div class="stat"><div class="stat-num">${was.toFixed(1)}<small> / 10</small></div><div class="stat-label">On day ${base.day}</div></div>` : ''}
            </div>
            ${then != null
              ? html`<p class="sub mt-m">Looking back, you'd put day 1 at <strong>${then.toFixed(1)}</strong>${was != null ? `, where on the day you said ${was.toFixed(1)}` : ''}. Read both and lean on neither: on day 1 you were partly guessing, and a look back can flatter progress.</p>`
              : ''}
            <div class="mt-m">
              ${(A.confidence || []).map((it) => {
                const v = res.confidence[it.id];
                const b = base?.confidence?.[it.id];
                return html`
                  <div class="cmp">
                    <div>
                      <span class="sub">${it.text}</span>
                      <div class="cmp-bars mt-s">
                        ${Number.isFinite(b) ? html`<div class="cmp-bar was"><i style="width:${b * 10}%"></i></div>` : ''}
                        <div class="cmp-bar now"><i style="width:${(v || 0) * 10}%"></i></div>
                      </div>
                    </div>
                    <div class="delta">${Number.isFinite(v) ? v : '\u2013'}</div>
                  </div>
                `;
              })}
            </div>
            ${base
              ? html`<p class="cap mt-m">Gray is day ${base.day}. A dip can mean you now see what the task involves. It isn't a sign of getting worse.</p>`
              : html`<p class="cap mt-m">You will rate these again on day 14 and day 28.</p>`}
          </div>
        `;
      };

      const spokenBlock = () => {
        const sp = res.spoken;
        const same = earlier.find((a) => a.spoken && a.spoken.set === sp.set) || null;
        const other = same ? null : firstOf('spoken');
        return html`
          <div class="card mt-m" id="spoken-result">
            <div class="eyebrow">Out loud</div>
            <div class="stat-grid mt-s">
              <div class="stat"><div class="stat-num">${sp.total}<small> / ${sp.max}</small></div><div class="stat-label">Self-checks, six prompts</div></div>
              ${sp.pitch != null ? html`<div class="stat"><div class="stat-num">${sp.pitch}<small> / ${sp.pitchMax}</small></div><div class="stat-label">One-minute pitch</div></div>` : ''}
            </div>
            ${same
              ? html`<p class="sub mt-m">The same six prompts on day ${same.day}: ${same.spoken.total} of ${same.spoken.max}${same.spoken.pitch != null ? `, pitch ${same.spoken.pitch} of ${same.spoken.pitchMax}` : ''}.</p>`
              : other
                ? html`<p class="cap mt-m">Day ${other.day} used different prompts (${other.spoken.total} of ${other.spoken.max}), so compare loosely. Day 28 repeats the day 2 prompts exactly.</p>`
                : html`<p class="cap mt-m">You will meet these same six prompts once more, on day 28, and not in between.</p>`}
            <p class="cap mt-s">You scored these yourself, so they show what you noticed. A friend's ear is a better judge than yours.</p>
          </div>
        `;
      };

      return {
        count,
        body: html`
          ${label('assess', 'Result')}
          <h2 class="h-l">${earlier.length ? "Here's where you are" : 'This is your starting line'}</h2>
          ${res.radar ? radarBlock() : ''} ${res.spoken ? spokenBlock() : ''} ${res.confidence ? confBlock() : ''}
        `,
        bar: html`<button class="btn primary" data-a="go">Continue ${icon('arrowR')}</button>`,
        on: { go: () => nextStep() },
      };
    },

    // ------------------------------------------------------------- recall
    recall(step) {
      const ids = step.ids.filter((id) => content.card(id, state().cards));
      if (!ids.length || S.sub >= ids.length) {
        nextStep();
        return null;
      }
      const id = ids[S.sub];
      const card = content.card(id, state().cards);
      const srs = state().srs[id] || newCard(today);
      const prompt = card.prompts[(S.tmp.variant ??= variantIndex(srs, card.prompts.length))];
      const flipped = S.phase === 'back';
      return {
        count: [S.sub + 1, ids.length],
        body: html`
          ${label('recall', card.own ? 'Your own card' : `Day ${card.day} · ${card.skill}`)}
          <button class="flash" data-a="flip" ${flipped ? 'disabled' : ''}>
            <div class="flash-q">${inline(prompt.q)}</div>
            ${flipped
              ? html`<div class="flash-a">${prose(prompt.a)}</div>`
              : html`<div class="flash-hint">${icon('mic')} Say it out loud, then tap</div>`}
          </button>
          ${flipped ? html`<p class="cap mt-m center">How did it come out?</p>` : ''}
        `,
        bar: flipped
          ? html`
              <div class="grades grow">
                <button class="btn quiet g-again" data-a="grade" data-g="again">Looked<small>${dueWord(srs, 'again', today)}</small></button>
                <button class="btn quiet" data-a="grade" data-g="hard">Slow<small>${dueWord(srs, 'hard', today)}</small></button>
                <button class="btn g-good" data-a="grade" data-g="good">Clean<small>${dueWord(srs, 'good', today)}</small></button>
              </div>
            `
          : html`<button class="btn primary" data-a="flip">Show answer</button>`,
        on: {
          flip: () => {
            S.phase = 'back';
            haptic();
            draw(false);
          },
          grade: (el) => {
            haptic();
            store.update((s) => E.recordRecall(s, today, id, el.dataset.g));
            persistAhead(ids.length);
            nextSub(ids.length);
          },
        },
      };
    },

    // -------------------------------------------------------------- learn
    learn() {
      const cards = o.day.lesson;
      const c = cards[Math.min(S.sub, cards.length - 1)];
      const hidden = !!c.ask && !S.tmp.revealed;
      return {
        count: [S.sub + 1, cards.length],
        body: lessonCard(c, { revealed: !hidden }),
        bar: html`
          ${S.sub > 0 ? html`<button class="btn quiet narrow" data-a="prev" aria-label="Previous card">${icon('chevL')}</button>` : ''}
          ${hidden
            ? html`<button class="btn primary" data-a="show">I've answered. Show me</button>`
            : html`<button class="btn primary" data-a="next">${S.sub + 1 < cards.length ? 'Continue' : 'Got it'}</button>`}
        `,
        on: {
          prev: () => {
            resetItem();
            S.sub = Math.max(0, S.sub - 1);
            S.tmp.revealed = true;
            draw();
          },
          show: () => {
            S.tmp.revealed = true;
            haptic();
            draw(false);
            reveal('#reveal');
          },
          next: () => {
            haptic();
            nextSub(cards.length);
          },
        },
      };
    },

    // --------------------------------------------------------------- spot
    spot(step) {
      const ids = step.ids.filter((id) => o.itemById.has(id));
      if (!ids.length || S.sub >= ids.length) {
        nextStep();
        return null;
      }
      const item = o.itemById.get(ids[S.sub]);
      const own = !!item.own;
      const t = item.tactic ? content.tactic(item.tactic) : null;
      const look = !item.tactic && item.lookalike ? content.tactic(item.lookalike) : null;
      const phase = S.phase || 'judge';
      const count = [S.sub + 1, ids.length];
      const head = html`${label('spot', own ? 'Your own draft' : '')}${scene(item)}`;

      if (phase === 'judge') {
        return {
          count,
          body: html`
            ${head}
            <p class="ask">${own ? "You're about to send this. Is it a fair ask, or does it lean on them?" : 'Fair, pressure, or would you need to ask?'}</p>
            <div class="trio">
              <button class="btn quiet" data-a="say" data-v="fair">${own ? 'Fair to send' : 'Fair'}<small>${own ? 'true, open, and a no is fine' : "I'd take it at face value"}</small></button>
              <button class="btn quiet" data-a="say" data-v="pressure">Pressure<small>${own ? 'it pushes them' : 'something is pushing me'}</small></button>
              ${own ? '' : html`<button class="btn quiet" data-a="say" data-v="ask">I'd need to ask<small>can't tell from the words</small></button>`}
            </div>
          `,
          bar: '',
          on: {
            say: (el) => {
              haptic();
              let res;
              store.update((s) => {
                res = E.recordSpot(s, today, item, el.dataset.v);
              });
              S.tmp.res = res;
              S.phase = 'why';
              if (o.onDrill) o.onDrill();
              persistAhead(ids.length);
              draw(false);
              reveal('.verdict');
            },
          },
        };
      }

      const out = S.tmp.res?.outcome || E.spotOutcome(item, item.verdict);
      const V = {
        hit: ['good', own ? 'Yes, this leans on them' : 'Yes, this is pressure'],
        miss: ['bad', 'This one is pressure', own ? "It would probably work, which is why it's tempting." : 'It can sound perfectly friendly.'],
        askP: ['info', 'Asking is the right instinct', 'As it stands, this one is pressure.'],
        cr: ['good', own ? 'Yes, fair to send' : 'Yes, this is fair'],
        fa: ['bad', own ? 'Wrong flag: this is a fair ask' : 'Wrong flag: this one is fair', own ? 'Asking plainly is not pushing.' : 'Urgent, blunt or emotional is not the same as unfair.'],
        askF: ['info', 'Asking never hurts', 'As it stands, this one is fair.'],
        ambOk: ['good', 'Good question to ask', "You can't tell from the words alone."],
        ambNo: ['info', "There isn't enough here to tell", 'A sensible person would ask one question first.'],
      }[out];

      const detail =
        item.verdict === 'pressure'
          ? html`
              ${own
                ? html`<div class="kv"><div class="eyebrow">Fairness tests it fails</div><div class="mt-s">${tagChips((item.tests || []).map(E.testName))}</div></div>`
                : html`<div class="kv"><div class="eyebrow">Checks it trips</div><div class="mt-s">${tagChips((item.checks || []).map(E.checkName))}</div></div>`}
              ${item.tell ? html`<div class="kv"><div class="eyebrow">What gives it away</div><p>${inline(item.tell)}</p></div>` : ''}
              ${item.why ? html`<div class="kv"><div class="eyebrow">${own ? 'What it costs you' : 'Why it works'}</div><p>${inline(item.why)}</p></div>` : ''}
            `
          : item.verdict === 'fair'
            ? html`
                ${item.why ? html`<div class="kv"><div class="eyebrow">Why it's fair</div><p>${inline(item.why)}</p></div>` : ''}
                ${look ? html`<p class="cap mt-m">On the surface it looks like the tactic called ${look.name}. The difference is in the line above.</p>` : ''}
              `
            : html`
                ${item.why ? html`<div class="kv"><div class="eyebrow">What you can't tell</div><p>${inline(item.why)}</p></div>` : ''}
                ${item.innocent ? html`<div class="kv"><div class="eyebrow">The innocent reading</div><p>${inline(item.innocent)}</p></div>` : ''}
                ${item.other ? html`<div class="kv"><div class="eyebrow">The other reading</div><p>${inline(item.other)}</p></div>` : ''}
              `;

      const lineLabel = own
        ? item.verdict === 'pressure'
          ? 'The honest version'
          : 'A clean version'
        : item.verdict === 'fair'
          ? 'A normal reply'
          : `Your move: ${E.moveName(item.move)}`;

      if (phase === 'why') {
        return {
          count,
          body: html`
            ${head} ${verdict(V[0], V[1], V[2])} ${detail}
            <p class="ask mt-l" id="say-now">${own ? 'How would you put it fairly? Say it out loud.' : 'What would you say back? Say it out loud.'}</p>
          `,
          bar: html`<button class="btn primary" data-a="said">I said it. Show a reply</button>`,
          on: {
            said: () => {
              S.phase = 'line';
              haptic();
              draw(false);
              reveal('#model-line');
            },
          },
        };
      }

      return {
        count,
        body: html`
          ${head} ${verdict(V[0], V[1], V[2])} ${detail}
          <div class="kv move" id="model-line">
            <div class="eyebrow">${lineLabel}</div>
            <p class="say-line">“${item.line}”</p>
          </div>
          ${t ? html`<button class="link mt-m" data-a="about">${icon('book')} The name for this: ${t.name}</button>` : ''}
        `,
        bar: html`<button class="btn primary" data-a="next">Continue</button>`,
        on: {
          next: () => nextSub(ids.length),
          about: () => tacticSheet(ctx, item.tactic),
        },
      };
    },

    // -------------------------------------------------------------- reply
    reply(step) {
      const ids = step.ids.filter((id) => o.itemById.has(id));
      if (!ids.length || S.sub >= ids.length) {
        nextStep();
        return null;
      }
      const item = o.itemById.get(ids[S.sub]);
      const phase = S.phase || 'speak';
      const count = [S.sub + 1, ids.length];

      if (phase === 'speak') {
        return {
          count,
          body: html`
            ${label('reply')}${scene(item)}
            <p class="ask">Say your reply out loud first.</p>
            <p class="sub mt-s">Then you'll see three versions and pick the one closest to yours.</p>
          `,
          bar: html`<button class="btn primary" data-a="said">${icon('mic')} I said it</button>`,
          on: {
            said: () => {
              S.phase = 'pick';
              haptic();
              draw(false);
              reveal('#closest');
            },
          },
        };
      }

      const order = (S.tmp.order ||= E.shuffled(item.options.map((_, i) => i)));
      const done = phase === 'done';
      const picked = S.tmp.picked;
      const choose = (i) => {
        haptic();
        S.tmp.picked = i;
        S.phase = 'done';
        store.update((s) => E.recordReply(s, today, item, i));
        if (o.onDrill) o.onDrill();
        persistAhead(ids.length);
        draw(false);
        reveal('.verdict');
      };
      return {
        count,
        body: html`
          ${label('reply')}${scene(item)}
          ${done
            ? verdict(
                picked === item.best ? 'good' : 'info',
                picked === item.best ? 'That is the strong one' : picked === -1 ? 'Blanking is normal. Here is the strong one' : 'Close to a common one. Here is the stronger version',
                picked === item.best ? '' : 'Say the strong version out loud once before you go on.'
              )
            : html`<p class="ask" id="closest">Which is closest to what you said?</p>`}
          <div class="opts">
            ${order.map((i) => {
              const opt = item.options[i];
              const best = i === item.best;
              let cls = '';
              if (done) cls = best ? 'right' : i === picked ? 'wrong' : 'dim';
              return html`
                <button class="opt quote ${cls}" data-a="pick" data-i="${i}" ${done ? 'disabled' : ''}>
                  ${done ? html`<div class="opt-tag">${best ? icon('check') : i === picked ? icon('x') : ''}${opt.tag || (best ? 'Strongest' : '')}</div>` : ''}
                  <div>${inline(opt.text)}</div>
                  ${done && opt.why ? html`<div class="opt-why">${inline(opt.why)}</div>` : ''}
                </button>
              `;
            })}
          </div>
          ${done ? '' : html`<button class="link quiet mt-m" data-a="blank">None of these. I blanked.</button>`}
          ${done && item.principle ? html`<div class="kv move" id="principle"><div class="eyebrow">The principle</div><p>${inline(item.principle)}</p></div>` : ''}
        `,
        bar: done ? html`<button class="btn primary" data-a="next">Continue</button>` : '',
        on: {
          pick: (el) => choose(Number(el.dataset.i)),
          blank: () => choose(-1),
          next: () => nextSub(ids.length),
        },
      };
    },

    // ---------------------------------------------------------------- say
    say(step) {
      const ids = step.ids.filter((id) => o.itemById.has(id));
      if (!ids.length || S.sub >= ids.length) {
        nextStep();
        return null;
      }
      const item = o.itemById.get(ids[S.sub]);
      const timed = !!o.timed;
      const secs = item.secs || 15;
      const rubric = (o.rubricFor && o.rubricFor(item)) || DEFAULT_RUBRIC;
      const pushes = item.push || [];
      const phase = S.phase || 'ready';
      const count = [S.sub + 1, ids.length];

      const toReview = () => {
        stopTimer();
        stopRecording(false);
        S.phase = 'review';
        S.tmp.checks ||= rubric.map(() => false);
        haptic();
        draw(false);
        toTop();
      };

      const afterAnswer = () => {
        tick();
        const typed = $('#say-text', root);
        if (typed) S.tmp.typed = typed.value.trim();
        const k = S.tmp.push || 0;
        if (k < pushes.length) {
          stopTimer();
          S.tmp.push = k + 1;
          S.phase = 'push';
          haptic();
          draw(false);
          toTop();
        } else {
          toReview();
        }
      };

      if (phase === 'ready') {
        return {
          count,
          body: html`
            ${label('say')}${scene(item)}
            <p class="ask">${item.ask || 'Your turn. What do you say?'}</p>
            <p class="sub mt-s">
              ${timed ? `You get ${secs} seconds, as in a real conversation.` : 'Take one breath, then answer.'} Say it out loud. A rough answer now beats a perfect
              one an hour later.
            </p>
          `,
          bar: html`<button class="btn primary" data-a="start">${icon('mic')} ${timed ? `Start · ${secs}s` : "I'm ready"}</button>`,
          on: {
            start: () => {
              S.phase = 'run';
              haptic();
              draw(false);
            },
          },
        };
      }

      if (phase === 'run') {
        return {
          count,
          body: html`
            ${label('say')}
            <p class="scene-setup">${inline(item.setup || '')}</p>
            ${item.lines?.length ? dialogue(item.lines.slice(-1)) : ''}
            <div class="timer-wrap">
              ${timed ? timerRing(secs) : ''}
              <div class="h-m center">Say it out loud now</div>
              <div class="row cap" id="rec-live" hidden><span class="rec-dot"></span> Recording your take</div>
            </div>
            <label class="field mt-l">
              <span>Or type what you'd say (optional)</span>
              <textarea class="input" id="say-text" rows="3" placeholder="Your reply">${S.tmp.typed || ''}</textarea>
            </label>
          `,
          bar: html`<button class="btn primary" data-a="done">Done</button>`,
          on: { done: afterAnswer },
          after: () => {
            const turn = S.tmp;
            const begin = () => {
              // The turn may have ended while the microphone prompt was open.
              if (!timed || dead || S.tmp !== turn || S.phase !== 'run') return;
              startTimer(secs, () => {
                const el = $('.timer', root);
                if (el) el.classList.add('done');
                const typing = document.activeElement && document.activeElement.id === 'say-text';
                // Someone mid-sentence in the text box keeps the floor; otherwise move on.
                if (!typing) afterAnswer();
              });
            };
            // The clock starts once the microphone has answered, not while its prompt is open.
            startRecording().then(begin, begin);
          },
        };
      }

      if (phase === 'push') {
        const k = S.tmp.push || 1;
        const who = item.lines?.length ? item.lines[item.lines.length - 1].who : 'They';
        return {
          count,
          body: html`
            ${label('say', pushes.length > 1 ? `Their reply ${k} of ${pushes.length}` : 'Their reply')}
            <p class="scene-setup">They come back with this.</p>
            ${dialogue([{ who, text: pushes[k - 1] }])}
            <div class="timer-wrap"><div class="h-m center">Your turn again, out loud</div></div>
            <p class="sub center">If nothing new was said, say your answer again in the same words. If it's a real answer or a real reason, respond to that.</p>
          `,
          bar: html`<button class="btn primary" data-a="done">Done</button>`,
          on: { done: afterAnswer },
        };
      }

      const checks = S.tmp.checks || rubric.map(() => false);
      return {
        count,
        body: html`
          ${label('say', 'Compare')}
          ${S.tmp.typed ? html`<div class="kv"><div class="eyebrow">You wrote</div><p>${S.tmp.typed}</p></div>` : ''}
          <div id="rec-slot" class="mt-m">${recPlayer()}</div>
          <div class="eyebrow mt-m">Two strong versions</div>
          <div class="stack tight mt-s">${(item.model || []).map((m) => html`<div class="model">“${m}”</div>`)}</div>
          ${item.note ? html`<p class="sub mt-m">${inline(item.note)}</p>` : ''}
          <div class="eyebrow mt-l">What was true of your answer?</div>
          ${checkList(rubric, checks)}
          <p class="cap mt-m">Now say a strong version once more, out loud, in your own words. The repetition is the training.</p>
        `,
        bar: html`
          <button class="btn quiet narrow" data-a="again" aria-label="Try again">${icon('refresh')}</button>
          <button class="btn primary" data-a="next">Continue</button>
        `,
        on: {
          check: (el) => {
            toggleCheck(el, checks);
            S.tmp.checks = checks;
          },
          again: () => {
            const keep = S.tmp.checks;
            resetItem();
            S.phase = 'run';
            S.tmp.checks = keep;
            draw();
          },
          next: () => {
            const score = checks.filter(Boolean).length / (checks.length || 1);
            store.update((s) => E.recordSay(s, today, item, score));
            if (o.onDrill) o.onDrill();
            persistAhead(ids.length);
            nextSub(ids.length);
          },
        },
      };
    },

    // ------------------------------------------------------------ mission
    mission() {
      const d = o.day;
      const m = d.mission;
      const saved = state().missions[d.n] || {};
      // What was typed before the user left this screen, if anything.
      const draft = state().days[d.n]?.plan || {};
      const auto = E.suggestedLevel(state(), d.n, today);
      const level = S.tmp.level || draft.level || saved.level || auto;
      const nudged = !S.tmp.level && !draft.level && !saved.level && auto === 'easier';
      const text = level === 'easier' && m.easier ? m.easier : level === 'harder' && m.harder ? m.harder : m.do;
      const flavor = o.arena?.missions?.[d.n] || o.arena?.missions?.[String(d.n)];
      const vIf = S.tmp.if ?? draft.if ?? saved.if ?? m.if ?? '';
      const vThen = S.tmp.then ?? draft.then ?? saved.then ?? m.then ?? '';
      const vFear = S.tmp.fear ?? draft.fear ?? saved.fear ?? '';
      const odds = S.tmp.odds ?? (Number.isFinite(draft.odds) ? draft.odds : Number.isFinite(saved.odds) ? saved.odds : null);
      const capture = () => {
        S.tmp.if = $('#m-if', root)?.value ?? vIf;
        S.tmp.then = $('#m-then', root)?.value ?? vThen;
        S.tmp.fear = $('#m-fear', root)?.value ?? vFear;
      };
      const keepDraft = () => {
        capture();
        store.update((s) => {
          const rec = s.days[d.n];
          if (!rec || rec.doneOn) return;
          rec.plan = { if: S.tmp.if, then: S.tmp.then, fear: S.tmp.fear, odds: S.tmp.odds ?? odds, level: S.tmp.level || draft.level || null };
        });
      };
      const dropDraft = () =>
        store.update((s) => {
          if (s.days[d.n]) delete s.days[d.n].plan;
        });
      const steep = odds != null && odds >= 8 && level !== 'easier' && !!m.easier;
      return {
        body: html`
          ${label('mission', 'With a real person')}
          <h2 class="h-l">${m.title}</h2>
          <p class="mission-do">${inline(text)}</p>
          ${m.easier || m.harder
            ? html`
                <div class="seg mt-m" role="group" aria-label="Size">
                  ${E.MISSION_LEVELS.filter((l) => l.id === 'base' || m[l.id]).map(
                    (l) => html`<button class="${level === l.id ? 'on' : ''}" data-a="level" data-v="${l.id}">${l.name}</button>`
                  )}
                </div>
              `
            : ''}
          ${nudged ? html`<p class="cap mt-s">The last two didn't happen, so this one starts on the smaller version. Choosing small is a success, not a retreat.</p>` : ''}
          ${flavor ? html`<div class="kv"><div class="eyebrow">In ${o.arena.name}</div><p>${inline(flavor)}</p></div>` : ''}
          ${m.why ? html`<div class="kv"><div class="eyebrow">Why this one</div><p>${inline(m.why)}</p></div>` : ''}
          <div class="card mt-l">
            <div class="eyebrow">Make the plan concrete</div>
            <p class="cap mt-s">Deciding the moment in advance makes it more likely you act when it arrives.</p>
            <div class="ifthen mt-m">
              <label class="field"><span class="word">If</span><input class="input" id="m-if" value="${vIf}" placeholder="the moment it will come up" autocomplete="off" /></label>
              <label class="field"><span class="word">then I will</span><input class="input" id="m-then" value="${vThen}" placeholder="the exact thing you'll do or say" autocomplete="off" /></label>
            </div>
          </div>
          <div class="card mt-m">
            <div class="eyebrow">Your prediction</div>
            <label class="field mt-s">
              <span>What would "badly" look like?</span>
              <input class="input" id="m-fear" value="${vFear}" placeholder="${m.fear || 'They get annoyed with me.'}" autocomplete="off" />
            </label>
            <div class="label mt-m">How likely is that? 0 means it won't happen, 10 means it surely will.</div>
            <div class="mt-s">${scale11('odds', odds)}</div>
            <p class="cap mt-s">Writing it down first lets you compare it with what really happens.</p>
            ${steep
              ? html`<div class="banner mt-m">${icon('info')}<div>You expect this to go badly. Try the smaller version first: <button class="link" data-a="level" data-v="easier">switch to Smaller</button></div></div>`
              : ''}
          </div>
          ${d.care ? html`<div class="mt-m">${careLink()}</div>` : ''}
          <p class="cap mt-m">Feeling awkward is what practicing this feels like. If today isn't the day, skip it. Nothing is lost.</p>
          <button class="link quiet mt-s" data-a="skip">Skip the mission today</button>
        `,
        bar: html`<button class="btn primary" data-a="commit">${icon('target')} I'm in</button>`,
        input: capture,
        leave: keepDraft,
        on: {
          level: (el) => {
            S.tmp.level = el.dataset.v;
            keepDraft();
            haptic();
            draw(false);
          },
          scale: (el) => {
            S.tmp.odds = Number(el.dataset.v);
            keepDraft();
            haptic();
            draw(false);
          },
          commit: () => {
            capture();
            // Only the user's own words are stored as the prediction. The example stays an example.
            const fear = S.tmp.fear.trim();
            store.update((s) => E.planMission(s, d.n, today, { if: S.tmp.if.trim(), then: S.tmp.then.trim(), level, fear, odds: S.tmp.odds ?? odds }));
            dropDraft();
            haptic();
            nextStep();
          },
          skip: () => {
            dropDraft();
            nextStep();
          },
        },
      };
    },

    // --------------------------------------------------------------- wrap
    wrap() {
      const w = o.wrap ? o.wrap({ minutes: ms / 60000 }) : { body: html`<h2 class="h-l center">Done</h2>`, label: 'Finish' };
      return {
        body: w.body,
        bar: html`<button class="btn primary" data-a="finish">${w.label || 'Finish'}</button>`,
        on: {
          finish: () => {
            haptic();
            if (o.onFinish) o.onFinish();
          },
          ...(w.on || {}),
        },
      };
    },
  };

  // ------------------------------------------------------------------ run

  const off = bind(
    root,
    new Proxy(
      {},
      {
        get: (_, name) => (el, e) => {
          tick();
          if (name === 'exit') {
            leave();
            if (o.onExit) o.onExit();
            return;
          }
          if (settling) return;
          const h = current && current.on ? current.on[name] : null;
          if (h) h(el, e);
        },
      }
    )
  );

  const onInput = () => {
    tick();
    if (current && current.input) current.input();
  };
  root.addEventListener('input', onInput);
  // The phone can drop the page while it is in the background, so save on the way out.
  const onHide = () => {
    if (document.visibilityState === 'hidden' && !dead) leave();
  };
  document.addEventListener('visibilitychange', onHide);

  enterStep();
  draw();

  return () => {
    if (current && current.leave) current.leave();
    dead = true;
    off();
    root.removeEventListener('input', onInput);
    document.removeEventListener('visibilitychange', onHide);
    clearTimeout(settleTimer);
    root.removeAttribute('data-settling');
    stopTimer();
    stopRecording(true);
  };
}

/** Summary block reused by wrap screens. */
export function tallyStats(rows) {
  return html`
    <div class="stat-grid">
      ${rows.map(
        (r) => html`
          <div class="stat">
            <div class="stat-num">${r.value}${r.of != null ? html`<small> / ${r.of}</small>` : ''}</div>
            <div class="stat-label">${r.label}</div>
            ${r.bar != null ? html`<div class="mt-s">${meter(r.bar, 'thin')}</div>` : ''}
          </div>
        `
      )}
    </div>
  `;
}
