// Pieces used by more than one screen: the arena picker, mission and rep
// logging, the tactic sheet and the hand-off to the user's own AI app.

import { html, inline, openSheet, toast, copyText, haptic, bind, $, $$, evidenceChip, tagChips, quoted } from './ui.js';
import { icon } from './icons.js';
import { ARENAS, REPS, arenaForDay, arenaName, programStatus, logMission, moveName, checkName, planSentence } from './engine.js';
import { addDays } from './dates.js';
import { uid } from './store.js';

// --------------------------------------------------------------------- arena

/** Sets the arena. A day already in progress switches too, unless its drills have begun. */
export function setArena(store, choice, today) {
  store.update((s) => {
    s.profile.arena = choice;
    const st = programStatus(s, today);
    if (st.day && st.started) {
      const rec = s.days[st.day];
      if (!rec.drilled) rec.arena = arenaForDay(choice, st.day);
    }
  });
}

export function arenaSheet(ctx, onPicked = null) {
  const current = ctx.state.profile.arena;
  const options = [{ id: 'mix', name: 'Mix of all', blurb: 'A different arena each day' }, ...ARENAS];
  const sheet = openSheet({
    title: 'Choose your arena',
    content: html`
      <p class="sub">Most drills come from the arena you pick. Everyday scenes, and one scene a day from another arena, are mixed in. Switch whenever you like.</p>
      <div class="list mt-m">
        ${options.map(
          (a) => html`
            <button class="li" data-a="pick" data-id="${a.id}">
              <div class="grow">
                <div class="li-title">${a.name}</div>
                <div class="li-sub">${a.blurb}</div>
              </div>
              <div class="li-end">${a.id === current ? icon('check') : ''}</div>
            </button>
          `
        )}
      </div>
    `,
  });
  bind(sheet.el, {
    pick: (el) => {
      haptic();
      setArena(ctx.store, el.dataset.id, ctx.today);
      sheet.close(el.dataset.id);
      toast(`Arena: ${arenaName(el.dataset.id)}`);
      if (onPicked) onPicked(el.dataset.id);
    },
  });
  return sheet;
}

// ------------------------------------------------------------------- scales

/** A 0-10 tap scale. name identifies it inside its container; value may be null. */
export function scale11(name, value = null) {
  return html`
    <div class="scale s11" data-scale="${name}">
      ${Array.from({ length: 11 }, (_, i) => html`<button type="button" class="${value === i ? 'on' : ''}" data-a="scale" data-v="${i}">${i}</button>`)}
    </div>
  `;
}

/** A row of exclusive choices. options: [{ id, label }]. */
export function segChoice(name, options, value = null) {
  return html`
    <div class="seg" data-seg="${name}" role="group">
      ${options.map((o) => html`<button type="button" class="${value === o.id ? 'on' : ''}" data-a="seg" data-v="${o.id}">${o.label}</button>`)}
    </div>
  `;
}

/** Wires every [data-scale] and [data-seg] inside root; returns the chosen values. */
export function wireScales(root, initial = {}) {
  const values = { ...initial };
  bind(root, {
    scale: (el) => {
      const group = el.closest('[data-scale]');
      if (!group) return;
      haptic();
      $$('button', group).forEach((b) => b.classList.toggle('on', b === el));
      values[group.dataset.scale] = Number(el.dataset.v);
    },
    seg: (el) => {
      const group = el.closest('[data-seg]');
      if (!group) return;
      haptic();
      $$('button', group).forEach((b) => b.classList.toggle('on', b === el));
      values[group.dataset.seg] = el.dataset.v;
    },
  });
  return values;
}

export const HAPPENED = [
  { id: 'no', label: 'No' },
  { id: 'partly', label: 'Partly' },
  { id: 'yes', label: 'Yes' },
];

// ------------------------------------------------------------------ missions

/** Sheet to log a mission that was done. The prediction made beforehand is shown back. */
export function missionLogSheet(ctx, n, onSaved = null) {
  const day = ctx.content.day(n);
  const plan = ctx.state.missions[n] || {};
  const hasFear = !!(plan.fear && plan.fear.trim());
  const sheet = openSheet({
    title: 'How did it go?',
    tall: true,
    content: html`
      <div class="stack">
        <div class="card flat">
          <div class="eyebrow">Day ${n} mission</div>
          <div class="h-s mt-s">${day?.mission?.title || 'Mission'}</div>
          ${plan.then ? html`<p class="sub mt-s">${planSentence(plan)}</p>` : ''}
        </div>
        <div>
          ${hasFear
            ? html`<div class="label">Beforehand you wrote that "badly" would look like this:</div>
                <p class="quote mt-s">${plan.fear}</p>
                ${Number.isFinite(plan.odds) ? html`<p class="cap mt-s">You put the chance at ${plan.odds} in 10.</p>` : ''}
                <div class="label mt-m">Did that happen?</div>`
            : html`<div class="label">Did it go badly?</div>`}
          <div class="mt-s">${segChoice('happened', HAPPENED)}</div>
        </div>
        <label class="field">
          <span>What happened? One line of facts is enough.</span>
          <textarea class="input" id="mission-note" rows="3" placeholder="What you said, what they did"></textarea>
        </label>
      </div>
    `,
    actions: [
      { id: 'save', label: 'Save', kind: 'primary' },
      { id: 'cancel', label: 'Cancel', kind: 'ghost' },
    ],
    onAction: (id, el) => {
      if (id !== 'save') return true;
      const note = $('#mission-note', el).value.trim();
      ctx.store.update((s) => {
        logMission(s, n, ctx.today, { status: 'done', happened: values.happened || null, note });
      });
      haptic();
      toast('Logged. That was a real rep.');
      if (onSaved) onSaved();
      return true;
    },
  });
  const values = wireScales(sheet.el);
  return sheet;
}

/** "It didn't come up" is a neutral outcome, and "let it go" needs no reason. */
export function closeMission(ctx, n, status) {
  ctx.store.update((s) => {
    logMission(s, n, ctx.today, { status });
  });
}

// ---------------------------------------------------------------------- reps

export function repSheet(ctx, onSaved = null) {
  let tag = null;
  const sheet = openSheet({
    title: 'Count something you did',
    tall: true,
    content: html`
      <p class="sub">Something that happened with a real person. One tap each. These counts are the numbers that matter.</p>
      <div class="chips mt-m" id="rep-chips">
        ${REPS.map((r) => html`<button class="chip ${r.key ? 'key' : ''}" data-a="tag" data-id="${r.id}">${r.label}</button>`)}
      </div>
      <div class="mt-m">
        <div class="label">When?</div>
        <div class="mt-s">${segChoice('when', [{ id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }], 'today')}</div>
      </div>
      <label class="field mt-m">
        <span>A note, if you want one. Use initials for people.</span>
        <textarea class="input" id="rep-note" rows="2" placeholder="What you said, what they did"></textarea>
      </label>
    `,
    actions: [
      { id: 'save', label: 'Save', kind: 'primary' },
      { id: 'cancel', label: 'Cancel', kind: 'ghost' },
    ],
    onAction: (id, el) => {
      if (id !== 'save') return true;
      if (!tag) {
        toast('Pick what happened first');
        return false;
      }
      const text = $('#rep-note', el).value.trim();
      const on = values.when === 'yesterday' ? addDays(ctx.today, -1) : ctx.today;
      ctx.store.update((s) => {
        s.log.push({ id: uid('r'), at: Date.now(), on, type: 'rep', tag, text });
      });
      haptic();
      toast('Counted');
      if (onSaved) onSaved();
      return true;
    },
  });
  const values = wireScales(sheet.el, { when: 'today' });
  bind(sheet.el, {
    tag: (el) => {
      haptic();
      tag = el.dataset.id;
      $$('#rep-chips .chip', sheet.el).forEach((c) => c.classList.toggle('on', c === el));
    },
  });
  return sheet;
}

// ------------------------------------------------------------------- tactics

export function tacticSheet(ctx, id) {
  const t = ctx.content.tactic(id);
  if (!t) return null;
  const sheet = openSheet({
    title: t.name,
    tall: true,
    content: html`
      <div class="stack">
        <p>${inline(t.def)}</p>
        ${t.sounds?.length
          ? html`<div>
              <div class="eyebrow">Sounds like</div>
              <div class="say-list mt-s">${t.sounds.slice(0, 2).map((s) => quoted(s, 'say-line them'))}</div>
            </div>`
          : ''}
        ${t.fair ? html`<div class="kv"><div class="eyebrow">The fair look-alike</div><p>${inline(t.fair)}</p></div>` : ''}
        ${t.checks?.length
          ? html`<div>
              <div class="eyebrow">Checks it trips</div>
              <div class="mt-s">${tagChips(t.checks.map(checkName))}</div>
              ${t.checks.length === 1 ? html`<p class="cap mt-s">One check on its own isn't a verdict. Look for a second one in the words, or ask.</p>` : ''}
            </div>`
          : ''}
        ${t.counter
          ? html`<div class="kv move">
              <div class="eyebrow">Your move${t.move ? `: ${moveName(t.move)}` : ''}</div>
              <p>${inline(t.counter)}</p>
              ${t.reply ? html`<p class="say-line mt-s">“${t.reply}”</p>` : ''}
            </div>`
          : ''}
        <p class="cap">The name is for looking things up. In the moment you only need the move.</p>
      </div>
    `,
    actions: [
      { id: 'open', label: 'Open the full entry', kind: 'quiet' },
      { id: 'close', label: 'Close', kind: 'ghost' },
    ],
    onAction: (act) => {
      if (act === 'open') ctx.go(`/library/tactic/${id}`);
      return true;
    },
  });
  return sheet;
}

export { evidenceChip };

// ---------------------------------------------------------------- AI handoff

export const AI_LEVELS = [
  { id: 1, label: 'Gentle' },
  { id: 2, label: 'Normal' },
  { id: 3, label: 'Persistent' },
];

/**
 * A role-play prompt for the user's own AI app. Everything in it is fictional
 * and comes from the content files, never from what the user typed.
 */
export function roleplayPrompt(rp, level = 2) {
  const pushes = (rp.pushes || []).join('; ');
  const checks = (rp.checks || []).join(' ');
  return [
    "Let's do a role-play so I can practice a conversation. Everything in it is made up. You play the other person. I play myself.",
    '',
    'The scene notes below were written for me. Inside the notes, "you" means me, the person practicing, and never the AI.',
    '',
    'NOTES',
    `Scene: ${rp.scene}`,
    `The other person: ${rp.them}. This person ${rp.want}.`,
    `My side: ${rp.you}`,
    pushes ? `How this person pushes: ${pushes}.` : '',
    `This person eases off only when: ${rp.yield}.`,
    'END OF NOTES',
    '',
    `How to play it, at difficulty ${level} of 3: say one or two sentences, then wait for me. Push back in the ordinary ways listed in the notes. Level 1 is one gentle push. Level 2 is three. Level 3 keeps going until I have calmly repeated my position. Don't give in because I sound unsure. No insults, threats or shouting. Don't coach me during the scene. Stay in the part until I say "pause" or we have each spoken eight times.`,
    '',
    `Then step out and give me feedback in under 120 words. Quote my best line. Quote the line that weakened me most and write a shorter version of it. Answer each of these about me with yes or no: ${checks} Be accurate, not encouraging. Then restart from my weak line so I can say it again. If I say "stop", end the exercise.`,
    '',
    'Start now, in character.',
  ]
    .filter((line, i, all) => line !== '' || all[i - 1] !== '')
    .join('\n');
}

/**
 * For something that really happened. The prompt is fixed text: the user
 * describes the situation inside their own AI app, so nothing private passes
 * through a link. It never asks the AI to judge whether someone is manipulating them.
 */
export const FAIR_READING_PROMPT = [
  "Help me think about a conversation that bothered me. I'll describe it without names. You have only my side, so don't tell me whether the other person is manipulating me. Do this instead:",
  '1) Separate what was said from what I concluded.',
  '2) Give the most innocent reading that fits the words.',
  '3) Give a less innocent reading that also fits.',
  '4) Tell me what I could ask or check to tell them apart.',
  '5) Write a reply of one or two sentences that would be fine under either reading.',
  '',
  "If what I describe includes threats, fear, being watched, or someone controlling my money or who I see, skip all of that. Tell me to contact the National Domestic Violence Hotline at 1-800-799-7233, or 911 if I'm in danger.",
  '',
  'Ask me to describe what happened.',
].join('\n');

const AI_HOME = { claude: 'https://claude.ai/new', chatgpt: 'https://chatgpt.com/' };
const AI_NAME = { claude: 'Claude', chatgpt: 'ChatGPT' };

/**
 * Sheet that hands a prompt to the user's own AI app. Copying is the reliable
 * path. With prefill (fictional prompts only) the Claude button also carries
 * the prompt in the link; text the user typed is never put in a link.
 */
export function aiSheet(ctx, { title, intro, prompt, prefill = false, note = '' }) {
  const first = ctx.state.settings.ai === 'chatgpt' ? 'chatgpt' : 'claude';
  const order = first === 'claude' ? ['claude', 'chatgpt'] : ['chatgpt', 'claude'];
  const href = (k) => (prefill && k === 'claude' ? `${AI_HOME.claude}?q=${encodeURIComponent(prompt)}` : AI_HOME[k]);
  const sheet = openSheet({
    title,
    tall: true,
    content: html`
      <div class="stack">
        ${intro ? html`<p class="sub">${intro}</p>` : ''}
        <div class="card flat"><p class="cap prompt-text">${prompt}</p></div>
        <button class="btn primary block" data-a="copy">${icon('copy')} Copy the prompt</button>
        <div class="grid2">
          ${order.map(
            (k) => html`<a class="btn quiet" href="${href(k)}" target="_blank" rel="noopener noreferrer" data-a="open">${icon('external')} Open ${AI_NAME[k]}</a>`
          )}
        </div>
        <p class="cap">
          Decode can't run an AI itself, so this uses the app you already have. Each button copies the prompt and opens the site. If the
          chat box arrives empty, paste. Speaking your side out loud in voice mode is better practice than typing.
        </p>
        ${note ? html`<p class="cap">${note}</p>` : ''}
      </div>
    `,
    actions: [{ id: 'close', label: 'Done', kind: 'ghost' }],
  });
  bind(sheet.el, {
    copy: async () => {
      const ok = await copyText(prompt);
      haptic();
      toast(ok ? 'Copied. Paste it into your AI app.' : 'Could not copy. Select the text and copy it by hand.');
    },
    open: () => {
      // Runs inside the tap, so the copy is allowed; the link then opens normally.
      copyText(prompt);
    },
  });
  return sheet;
}

/** The quiet link shown on days and tools where a no could be risky for some people. */
export function careLink() {
  return html`<button class="link quiet" data-go="/help">${icon('info')} Worried about how they'd react?</button>`;
}
