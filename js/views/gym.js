// Free practice: drill sets drawn from the days already covered, plus the
// hand-off to the user's own AI app for a live role-play.

import { html, bind, pageHead, subHead, emptyState, plural, toast, $$ } from '../ui.js';
import { icon } from '../icons.js';
import * as E from '../engine.js';
import { dayKey } from '../dates.js';
import { runPlayer, tallyStats } from '../player.js';
import { arenaSheet, aiSheet, roleplayPrompt, AI_LEVELS } from '../shared.js';
import { tallyFor, tallyRows } from './session.js';

async function loadPool(ctx) {
  const s = ctx.state;
  const reached = E.reachedDay(s);
  const ids = E.ARENA_IDS.includes(s.profile.arena) ? [s.profile.arena] : E.ARENA_IDS;
  const [arenas, shared] = await Promise.all([ctx.content.arenaSet(ids), ctx.content.shared()]);
  const pool = [...arenas, shared].flatMap((a) => a.items.filter((i) => i.day <= reached));
  return { reached, arenas, pool };
}

const MODES = {
  mixed: { title: 'Mixed set', sub: 'One reply out loud, one to compare, two scenes', icon: 'bolt' },
  say: { title: 'Say it', sub: 'Four replies out loud, on the clock', icon: 'mic' },
  reply: { title: 'Say it, then compare', sub: 'Four moments. Answer first, then see three versions', icon: 'message' },
  spot: { title: 'Fair or pressure', sub: 'Six scenes, about half of them fair', icon: 'scale' },
  again: { title: 'Second tries', sub: 'What you missed, met again in new scenes', icon: 'target' },
  recall: { title: 'Recall', sub: 'Cards that are due today', icon: 'refresh' },
};

/** Items worth a second try: ones missed last time, and other items on a tactic that was missed. */
function secondTries(pool, state) {
  return pool.filter((i) => {
    if (state.items[i.id]?.lastOk === false) return true;
    const t = state.tactics?.[i.tactic || i.lookalike];
    return !!t && t.lastOk === false && t.lastItem !== i.id;
  });
}

function buildSteps(mode, pool, state, today) {
  // While the over-suspicion guard is on, no extra fair-or-pressure scenes are served.
  const guard = !!E.suspicionGuard(state, today);
  if (guard) pool = pool.filter((i) => i.type !== 'spot');
  const of = (type, list = pool) => list.filter((i) => i.type === type);
  const pick = (list, n) => E.pickItems(list, state, n, today).map((i) => i.id);
  const steps = [];
  if (mode === 'mixed') {
    const due = E.dueRecall(state, today, 3);
    if (due.length) steps.push({ kind: 'recall', ids: due });
    const say = pick(of('say'), guard ? 2 : 1);
    const reply = pick(of('reply'), guard ? 2 : 1);
    const spot = pick(of('spot'), 2);
    if (say.length) steps.push({ kind: 'say', ids: say });
    if (reply.length) steps.push({ kind: 'reply', ids: reply });
    if (spot.length) steps.push({ kind: 'spot', ids: spot });
  } else if (mode === 'spot' || mode === 'reply' || mode === 'say') {
    const ids = pick(of(mode), mode === 'spot' ? 6 : 4);
    if (ids.length) steps.push({ kind: mode, ids });
  } else if (mode === 'again') {
    const again = secondTries(pool, state);
    for (const type of ['say', 'reply', 'spot']) {
      const ids = pick(of(type, again), 3);
      if (ids.length) steps.push({ kind: type, ids });
    }
  } else if (mode === 'recall') {
    let ids = E.dueRecall(state, today, 12);
    if (!ids.length) {
      // Nothing is due: offer the weakest known cards as an extra pass.
      ids = Object.keys(state.srs)
        .sort((a, b) => state.srs[a].box - state.srs[b].box)
        .slice(0, 6);
    }
    if (ids.length) steps.push({ kind: 'recall', ids });
  }
  return steps;
}

// ------------------------------------------------------------------ gym home

export function gym(ctx, data) {
  const { state, today } = ctx;
  const { reached, pool } = data;
  const due = E.dueRecall(state, today, 99).length;
  const guard = E.suspicionGuard(state, today);
  const again = secondTries(guard ? pool.filter((i) => i.type !== 'spot') : pool, state).length;
  const counts = { spot: 0, reply: 0, say: 0 };
  for (const i of pool) if (counts[i.type] != null) counts[i.type] += 1;

  const row = (mode, extra, disabled = false) => html`
    <button class="li" data-go="/gym/run/${mode}" ${disabled ? 'disabled' : ''} style="${disabled ? 'opacity:.45' : ''}">
      <span class="li-icon">${icon(MODES[mode].icon)}</span>
      <span class="grow"><span class="li-title">${MODES[mode].title}</span><br /><span class="li-sub">${MODES[mode].sub}</span></span>
      <span class="li-end">${extra}${icon('chevR')}</span>
    </button>
  `;

  const body = html`
    <div class="scroll">
      ${pageHead({ eyebrow: 'Free practice', title: 'Gym' })}
      <button class="arena-pick" data-a="arena">
        <div>
          <div class="cap">Practice arena</div>
          <div class="h-s">${E.arenaName(state.profile.arena)}</div>
        </div>
        ${icon('swap')}
      </button>

      ${reached === 0
        ? html`
            <div class="card mt-m">
              ${emptyState('lock', 'The gym opens after day 2', 'It draws on the days you have covered, so there is nothing to practice yet.')}
              <button class="btn primary block" data-go="/today">Go to today</button>
            </div>
          `
        : !pool.length
          ? html`<div class="card mt-m">${emptyState('lock', 'Nothing to practice yet', 'Drills arrive with day 2. Recall is open below once you have a card.')}</div>`
          : html`
              <button class="card hero tap mt-m w3" data-go="/gym/run/mixed">
                <div class="eyebrow accent">Recommended · about 6 minutes</div>
                <div class="h-l hero-title">Mixed set</div>
                <p class="hero-goal">Speak first, then compare, then two scenes. Drawn from days 1 to ${reached}, with more of what you missed.</p>
                <span class="btn primary block" style="margin-top:16px">Start ${icon('arrowR')}</span>
              </button>

              <div class="section">
                <div class="section-head"><h2 class="h-s">One kind at a time</h2></div>
                <div class="list w1">
                  ${row('say', html`<span class="num">${counts.say}</span>`, !counts.say)}
                  ${row('reply', html`<span class="num">${counts.reply}</span>`, !counts.reply)}
                  ${row('spot', html`<span class="num">${guard ? 'paused' : counts.spot}</span>`, !counts.spot || !!guard)}
                </div>
                <p class="cap mt-s" id="spot-note">
                  ${guard
                    ? `Fair-or-pressure practice is paused for ${plural(guard.left, 'more day')}. At your last check-in you flagged ${guard.flagged} of ${guard.fair} fair requests, and more of this drill would feed that habit.`
                    : 'Fair-or-pressure scenes are kept to a small share on purpose. Too much of it trains suspicion.'}
                </p>
              </div>
            `}

      ${reached > 0
        ? html`
            <div class="section">
              <div class="section-head"><h2 class="h-s">Make it stick</h2></div>
              <div class="list w2">
                ${row('recall', html`<span class="num">${due ? `${due} due` : ''}</span>`, !Object.keys(state.srs).length)}
                ${row('again', html`<span class="num">${again || ''}</span>`, !again)}
              </div>
            </div>
          `
        : ''}

      <div class="section">
        <div class="section-head"><h2 class="h-s">With a voice and a partner</h2></div>
        <div class="list w4">
          <button class="li" data-go="/gym/roleplay">
            <span class="li-icon">${icon('spark')}</span>
            <span class="grow"><span class="li-title">Live role-play</span><br /><span class="li-sub">A back-and-forth with your own AI app. Optional</span></span>
            <span class="li-end">${icon('chevR')}</span>
          </button>
          <button class="li" data-go="/tools/voice">
            <span class="li-icon">${icon('mic')}</span>
            <span class="grow"><span class="li-title">Voice lab</span><br /><span class="li-sub">Record one line and listen back</span></span>
            <span class="li-end">${icon('chevR')}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  return {
    body,
    mount(root) {
      return bind(root, { arena: () => arenaSheet(ctx, () => ctx.refresh()) });
    },
  };
}
gym.load = loadPool;

// ------------------------------------------------------------------- runner

export function gymRun(ctx, data) {
  const { store, content, today } = ctx;
  const mode = ctx.params[0];
  if (!MODES[mode] || !data.reached) return { redirect: '/gym' };
  const steps = buildSteps(mode, data.pool, store.state, today);
  if (!steps.length) {
    toast('Nothing to practice there yet');
    return { redirect: '/gym' };
  }
  steps.push({ kind: 'wrap' });
  const itemById = new Map(data.pool.map((i) => [i.id, i]));
  const used = steps.flatMap((s) => (s.kind === 'spot' || s.kind === 'reply' || s.kind === 'say' ? s.ids : [])).map((id) => itemById.get(id));
  const recallCount = steps.filter((s) => s.kind === 'recall').reduce((n, s) => n + s.ids.length, 0);

  return {
    body: '',
    mount(root) {
      return runPlayer(root, {
        ctx,
        steps,
        itemById,
        timed: store.state.settings.timers !== false,
        weekClass: 'w3',
        rubricFor: (item) => content.day(item.day)?.rubric,
        onDone: (ms) => {
          store.update((s) => E.finishSet(s, dayKey(), ms / 60000));
          ctx.settle('/gym');
        },
        wrap: () => {
          const rows = tallyRows(tallyFor(store.state, used));
          if (recallCount) rows.push({ value: recallCount, label: recallCount === 1 ? 'Card recalled' : 'Cards recalled' });
          return {
            label: 'Done',
            body: html`
              <div class="done-mark">${icon('check')}</div>
              <h2 class="h-l center">${MODES[mode].title} done</h2>
              <p class="sub center mt-s">Practice here makes the real moment feel familiar. The real moment is what counts.</p>
              ${rows.length ? html`<div class="mt-l">${tallyStats(rows)}</div>` : ''}
              <p class="cap center mt-l">${plural(E.sessionDays(store.state, today, 14), 'session day')} in the last 14.</p>
            `,
          };
        },
        onExit: () => ctx.replace('/gym'),
        onFinish: () => ctx.replace('/gym'),
      });
    },
  };
}
gymRun.load = loadPool;

// ---------------------------------------------------------------- role-play

export function roleplay(ctx, data) {
  const { state } = ctx;
  const { reached, arenas } = data;
  let level = 2;
  const body = html`
    <div class="scroll w4">
      ${subHead({ title: 'Live role-play', back: '/gym' })}
      <div class="card tint">
        <div class="h-s">Practice with a partner who pushes back</div>
        <p class="sub mt-s">
          Decode can't run an AI itself, because that would cost money. It writes the scene and hands it to the AI app you already use. The AI plays the other person, pushes
          the way people do, then tells you what it heard.
        </p>
        <p class="cap mt-s">Every scene here is made up. This step is optional. No day depends on it.</p>
      </div>
      <div class="mt-m">
        <div class="label">How hard should they push?</div>
        <div class="seg mt-s" id="rp-level" role="group">
          ${AI_LEVELS.map((l) => html`<button class="${l.id === level ? 'on' : ''}" data-a="level" data-v="${l.id}">${l.label}</button>`)}
        </div>
      </div>
      ${arenas.map(
        (a) => html`
          <div class="section">
            <div class="section-head"><h2 class="h-s">${a.name}</h2></div>
            ${(a.roleplays || []).length
              ? html`
                  <div class="list">
                    ${a.roleplays.map(
                      (rp) => html`
                        <button class="li" data-a="open" data-arena="${a.id}" data-id="${rp.id}">
                          <span class="grow"><span class="li-title">${rp.title}</span><br /><span class="li-sub">${rp.them}</span></span>
                          <span class="li-end">${rp.fromDay > reached ? html`<span class="chip">Day ${rp.fromDay}+</span>` : ''}${icon('chevR')}</span>
                        </button>
                      `
                    )}
                  </div>
                `
              : html`<p class="sub">No scenes here yet.</p>`}
          </div>
        `
      )}
      ${state.profile.arena !== 'mix' ? html`<p class="cap center mt-l">Showing ${E.arenaName(state.profile.arena)}. Switch arena in the Gym to see the others.</p>` : ''}
      <p class="cap center mt-m">Afterward, note two things only: did I hold it, and which line would I redo?</p>
    </div>
  `;
  return {
    body,
    mount(root) {
      return bind(root, {
        level: (el) => {
          level = Number(el.dataset.v);
          $$('#rp-level button', root).forEach((b) => b.classList.toggle('on', b === el));
        },
        open: (el) => {
          const arena = arenas.find((a) => a.id === el.dataset.arena);
          const rp = arena?.roleplays?.find((r) => r.id === el.dataset.id);
          if (!rp) return;
          aiSheet(ctx, {
            title: rp.title,
            intro: rp.you,
            prompt: roleplayPrompt(rp, level),
            prefill: true,
            note: 'An AI partner is practice, not evidence. It tends to take your side, so never ask it whether a real person is manipulating you.',
          });
        },
      });
    },
  };
}
roleplay.load = loadPool;
