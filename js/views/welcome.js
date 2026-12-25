// First-run flow: what this is, what it is not, arena and practice time.

import { html, bind, setHTML, $, $$, haptic } from '../ui.js';
import { icon } from '../icons.js';
import { ARENAS } from '../engine.js';

// Plain skill goals. What the user picks or writes stays on the device.
const WHY_CHOICES = [
  'To answer in the moment',
  'To say no without a long excuse',
  'To get my point across',
  'To ask for what I want',
  'To tell a fair ask from pressure',
  'To stay steady when pushed',
];

const WEEK_LINES = [
  { icon: 'shield', text: 'Buy time, say no in one sentence, keep your answer when pushed.' },
  { icon: 'mic', text: 'Point first, one reason, speak early, make your work visible.' },
  { icon: 'eye', text: 'Check the request, not the person. Tell pressure from a fair ask.' },
  { icon: 'drive', text: 'Ask, trade, know your numbers, book the conversation that matters.' },
];

function needsInstall() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  return ios && !standalone;
}

export default function welcome(ctx) {
  const draft = {
    name: ctx.state.profile.name || '',
    arena: ctx.state.profile.arena || 'mix',
    why: ctx.state.profile.why || '',
    reminder: ctx.state.profile.reminder || '08:00',
  };
  const weeks = ctx.content?.weeks || [];
  let page = 0;

  const pages = [
    // 0: what it is
    () => ({
      body: html`
        <img class="brand-mark" src="assets/icons/icon-192.png" alt="" width="64" height="64" />
        <div class="eyebrow">28 days · about 15 minutes a day</div>
        <h1 class="h-xl mt-s">Hold your ground.<br />Be heard.<br />Ask fairly.</h1>
        <p class="sub mt-m">
          A daily practice for answering in the moment, getting your point across, telling a fair ask from pressure, and asking for what you want.
        </p>
        <div class="pillars compact">
          ${WEEK_LINES.map(
            (w, i) => html`
              <div class="pillar w${i + 1}">
                <div class="li-icon">${icon(w.icon)}</div>
                <div><div class="h-s">Week ${i + 1} · ${weeks[i]?.name || ['Hold', 'Say', 'See', 'Ask'][i]}</div><div class="sub">${w.text}</div></div>
              </div>
            `
          )}
        </div>
        ${needsInstall()
          ? html`<div class="banner warn mt-m">${icon('download')}<div>
              <strong>On iPhone, install this first.</strong> In Safari tap Share, then "Add to Home Screen", and set up inside the installed app. Safari and the installed app keep
              separate data.
            </div></div>`
          : ''}
      `,
      next: 'Continue',
    }),

    // 1: honest ground rules
    () => ({
      body: html`
        <div class="eyebrow">Before you start</div>
        <h1 class="h-l mt-s">Four honest things</h1>
        <div class="stack loose mt-l">
          <div class="pillar">
            <div class="li-icon">${icon('target')}</div>
            <div>
              <div class="h-s">The app is the warm-up</div>
              <div class="sub">Each day ends with one small thing to do with a real person. That is where anything changes. The app is the rehearsal and the notebook.</div>
            </div>
          </div>
          <div class="pillar">
            <div class="li-icon">${icon('scale')}</div>
            <div>
              <div class="h-s">No mind-reading</div>
              <div class="sub">Nobody reliably spots lies from body language, and most of NLP does not hold up when tested. You'll check the request, not the person, and every lesson says how strong its evidence is.</div>
            </div>
          </div>
          <div class="pillar">
            <div class="li-icon">${icon('heart')}</div>
            <div>
              <div class="h-s">Most people are being straight with you</div>
              <div class="sub">About half of every drill is a fair ask. The aim is to answer well, not to grow suspicious. And you'll only learn to ask for things honestly.</div>
            </div>
          </div>
          <div class="pillar">
            <div class="li-icon">${icon('lock')}</div>
            <div>
              <div class="h-s">Private by design</div>
              <div class="sub">No account, no tracking, no server. Everything you write stays on this phone.</div>
            </div>
          </div>
        </div>
        <p class="cap mt-l">This is a practice tool. It isn't therapy, legal advice or a promise of results. The Help page says when something else is the better tool.</p>
      `,
      next: 'Sounds right',
    }),

    // 2: arena
    () => ({
      body: html`
        <div class="eyebrow">Step 1 of 3</div>
        <h1 class="h-l mt-s">Where do you want to practice first?</h1>
        <p class="sub mt-s">Most drills come from the arena you pick. Everyday scenes, and one scene a day from another arena, are mixed in. You can switch any day.</p>
        <div class="list mt-l">
          ${[{ id: 'mix', name: 'Mix of all', blurb: 'A different arena each day' }, ...ARENAS].map(
            (a) => html`
              <button class="li" data-a="arena" data-id="${a.id}" aria-pressed="${draft.arena === a.id ? 'true' : 'false'}">
                <div class="grow">
                  <div class="li-title">${a.name}</div>
                  <div class="li-sub">${a.blurb}</div>
                </div>
                <div class="li-end">${draft.arena === a.id ? icon('check') : ''}</div>
              </button>
            `
          )}
        </div>
      `,
      next: 'Continue',
    }),

    // 3: why
    () => ({
      body: html`
        <div class="eyebrow">Step 2 of 3</div>
        <h1 class="h-l mt-s">What is this for?</h1>
        <p class="sub mt-s">On the days you don't feel like it, this is the line you'll see. Pick one or write your own.</p>
        <div class="chips mt-l" style="gap:10px">
          ${WHY_CHOICES.map((w) => html`<button class="chip ${draft.why === w ? 'on' : ''}" data-a="why" data-v="${w}">${w}</button>`)}
        </div>
        <label class="field mt-l">
          <span>In your own words</span>
          <input class="input" id="why-input" value="${draft.why}" placeholder="So that…" maxlength="120" autocomplete="off" />
        </label>
        <label class="field mt-m">
          <span>What should the app call you? (optional)</span>
          <input class="input" id="name-input" value="${draft.name}" placeholder="First name" maxlength="30" autocomplete="given-name" />
        </label>
      `,
      next: 'Continue',
    }),

    // 4: time
    () => ({
      body: html`
        <div class="eyebrow">Step 3 of 3</div>
        <h1 class="h-l mt-s">When will you practice?</h1>
        <p class="sub mt-s">
          Pick a time you can keep on most days, weekends included. Tying it to something you already do, such as your first coffee, works better than relying on motivation.
        </p>
        <label class="field mt-l">
          <span>Daily session time</span>
          <input class="input" type="time" id="time-input" value="${draft.reminder}" />
        </label>
        <div class="banner mt-l">
          ${icon('info')}
          <div>
            A web app can't send notifications by itself. After setup, open <strong>Settings</strong> in Decode to add a repeating reminder to your iPhone calendar.
          </div>
        </div>
        <div class="card flat mt-m">
          <div class="h-s">Day 1 starts with a check, not a lesson</div>
          <p class="sub mt-s">It takes about 20 minutes: 30 short scenes and 10 ratings, before any teaching, so that day 28 has something honest to compare with.</p>
        </div>
      `,
      next: 'Start day 1',
    }),
  ];

  function capture(root) {
    const why = $('#why-input', root);
    const name = $('#name-input', root);
    const time = $('#time-input', root);
    if (why) draft.why = why.value.trim();
    if (name) draft.name = name.value.trim();
    if (time && time.value) draft.reminder = time.value;
  }

  function draw(root) {
    const p = pages[page]();
    setHTML(
      root,
      html`
        <div class="welcome">
          <div class="welcome-body"><div class="step-in">${p.body}</div></div>
          <div class="welcome-bar">
            <button class="btn primary block" data-a="next">${p.next} ${icon('arrowR')}</button>
            ${page > 0 ? html`<button class="btn ghost block" data-a="prev">Back</button>` : ''}
          </div>
        </div>
      `
    );
  }

  return {
    body: '',
    mount(root) {
      draw(root);
      return bind(root, {
        next: () => {
          capture(root);
          haptic();
          if (page < pages.length - 1) {
            page += 1;
            draw(root);
            return;
          }
          ctx.store.update((s) => {
            s.profile.name = draft.name;
            s.profile.arena = draft.arena;
            s.profile.why = draft.why;
            s.profile.reminder = draft.reminder;
            s.profile.onboarded = true;
          });
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
          ctx.replace('/today');
        },
        prev: () => {
          capture(root);
          page = Math.max(0, page - 1);
          draw(root);
        },
        // Both choices update the page in place, so it does not jump back to the top.
        arena: (el) => {
          haptic();
          draft.arena = el.dataset.id;
          $$('[data-a="arena"]', root).forEach((b) => {
            const on = b === el;
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            setHTML($('.li-end', b), on ? icon('check') : '');
          });
        },
        why: (el) => {
          haptic();
          draft.why = el.dataset.v;
          $$('[data-a="why"]', root).forEach((b) => b.classList.toggle('on', b === el));
          const input = $('#why-input', root);
          if (input) input.value = draft.why;
        },
      });
    },
  };
}
