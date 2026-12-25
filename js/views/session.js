// A program day, and the five-minute set for days with no time.

import { html, inline, toast, plural } from '../ui.js';
import { icon } from '../icons.js';
import * as E from '../engine.js';
import { dayKey } from '../dates.js';
import { itemsForDay } from '../content.js';
import { runPlayer, tallyStats } from '../player.js';
import { repSheet } from '../shared.js';

/** What happened to the given drill items the last time each was answered. */
export function tallyFor(state, items) {
  const t = { said: 0, pressure: 0, caught: 0, fair: 0, flagged: 0, asked: 0 };
  for (const it of items) {
    const rec = state.items[it.id];
    if (!rec) continue;
    t.said += 1;
    if (it.type !== 'spot' || it.own) continue;
    const out = rec.out;
    if (it.verdict === 'pressure') {
      t.pressure += 1;
      if (out === 'hit') t.caught += 1;
    } else if (it.verdict === 'fair') {
      t.fair += 1;
      if (out === 'fa') t.flagged += 1;
    }
    if (out === 'askP' || out === 'askF' || out === 'ambOk') t.asked += 1;
  }
  return t;
}

export function tallyRows(t) {
  const rows = [];
  if (t.said) rows.push({ value: t.said, label: t.said === 1 ? 'Reply said out loud' : 'Replies said out loud' });
  if (t.pressure) rows.push({ value: t.caught, of: t.pressure, label: 'Pressure caught' });
  if (t.fair) rows.push({ value: t.flagged, of: t.fair, label: 'Wrongly flagged' });
  return rows;
}

function attendance(state, today) {
  const n = E.sessionDays(state, today, 14);
  return html`<p class="cap center mt-m">${plural(n, 'session day')} in the last 14. Missed days are part of any real month.</p>`;
}

// -------------------------------------------------------------- program day

export function session(ctx, data) {
  if (!data || data.redirect) return { redirect: data?.redirect || '/today' };
  const { n, day, arena, shared, guest } = data;
  const { store, content, today } = ctx;
  const week = content.week(day.week);
  const items = itemsForDay(arena, shared, n, guest);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const replay = !!store.state.days[n]?.doneOn;

  let steps;
  let start = { step: 0, sub: 0, ms: 0 };
  let away = 0;
  if (replay) {
    // A finished day can be run again as practice; the program does not move.
    const guard = E.suspicionGuard(store.state, today);
    steps = E.buildSteps({ day: { ...day, assess: null, mission: null }, items }).filter((s) => s.kind !== 'checkin' && !(guard && s.kind === 'spot'));
  } else {
    store.update((s) => E.startDay(s, n, today, s.profile.arena));
    const rec = store.state.days[n];
    away = rec.away || 0;
    steps = E.buildSteps({ day, items, recallIds: rec.recall || [], openMission: E.openMission(store.state, n, today) });
    start = { step: Math.min(rec.step || 0, steps.length - 1), sub: rec.sub || 0, ms: rec.ms || 0 };
    // Never resume on the wrap screen of an unfinished day.
    if (steps[start.step].kind === 'wrap' && !rec.doneOn) start = { step: Math.max(0, steps.length - 2), sub: 0, ms: rec.ms || 0 };
  }

  const exitTo = n === E.TOTAL_DAYS && !replay ? '/progress' : '/today';

  return {
    body: '',
    mount(root) {
      return runPlayer(root, {
        ctx,
        steps,
        start,
        itemById,
        day,
        arena,
        away,
        // No countdown the first time a skill is met. Replays use the gym setting.
        timed: replay && store.state.settings.timers !== false,
        weekClass: `w${day.week}`,
        rubricFor: () => day.rubric,
        onProgress: (step, sub, ms) => {
          if (replay) return;
          store.update((s) => {
            const r = s.days[n];
            if (!r || r.doneOn) return;
            r.step = step;
            r.sub = sub;
            r.ms = ms;
          });
        },
        onDrill: () => {
          if (replay || store.state.days[n]?.drilled) return;
          store.update((s) => {
            s.days[n].drilled = true;
          });
        },
        onDone: (ms) => {
          store.update((s) => {
            const on = dayKey();
            if (!replay) E.completeDay(s, n, on, [content.cardOfDay(n)]);
            E.finishSet(s, on, ms / 60000);
          });
          ctx.settle(exitTo);
        },
        wrap: () => {
          const s = store.state;
          const rows = tallyRows(tallyFor(s, items));
          const mission = s.missions[n];
          const last = n === E.TOTAL_DAYS && !replay;
          return {
            label: last ? 'See what changed' : 'Finish',
            on: { rep: () => repSheet(ctx) },
            body: html`
              <div class="done-mark">${icon('check')}</div>
              <h2 class="h-l center">${replay ? `Day ${n} replayed` : last ? 'All 28 days done' : `Day ${n} done`}</h2>
              <p class="sub center mt-s">${week ? `${week.name} · ` : ''}${day.skill || ''}</p>
              ${rows.length ? html`<div class="mt-l">${tallyStats(rows)}</div>` : ''}
              ${day.carry
                ? html`<div class="card tint mt-m"><div class="eyebrow accent">The line to keep</div><p class="carry mt-s">“${day.carry}”</p></div>`
                : ''}
              ${!replay && mission?.status === 'planned'
                ? html`
                    <div class="card mt-m">
                      <div class="eyebrow">Your mission</div>
                      <div class="h-s mt-s">${day.mission.title}</div>
                      ${mission.then ? html`<p class="sub mt-s">${E.planSentence(mission)}</p>` : ''}
                      <p class="cap mt-s">The session was the warm-up. This part, with a real person, is the training. Tell the app how it went from the Today tab.</p>
                    </div>
                  `
                : ''}
              <button class="btn quiet block mt-m" data-a="rep">${icon('plus')} Count something you did today</button>
              ${last
                ? html`<p class="sub center mt-l">${inline('The program ends here. The practice moves into your real conversations: **Before a conversation**, **After a conversation**, and five minutes a day to keep the lines ready.')}</p>`
                : !replay
                  ? html`<p class="cap center mt-l">Day ${n + 1} opens tomorrow. Spacing the days is what makes it stick.</p>`
                  : ''}
              ${attendance(s, today)}
            `,
          };
        },
        onExit: () => {
          if (!replay && !store.state.days[n]?.doneOn) toast('Saved. Pick up where you left off.');
          ctx.replace('/today');
        },
        onFinish: () => ctx.replace(exitTo),
      });
    },
  };
}

session.load = async (ctx) => {
  const n = Number(ctx.params[0]);
  const day = ctx.content.day(n);
  const s = ctx.state;
  if (!day || !E.isDayOpen(s, n)) return { redirect: '/today' };
  const arenaId = E.arenaForDay(s.days[n]?.arena || s.profile.arena, n);
  const [arena, shared] = await Promise.all([ctx.content.arena(arenaId), ctx.content.shared()]);
  // One scene a day is borrowed from another arena. The day still runs without it.
  const guest = await ctx.content.guestFor(arenaId, n).catch(() => null);
  return { n, day, arena, shared, guest };
};

// ----------------------------------------------------------- five-minute set

export function quick(ctx, data) {
  if (!data || data.redirect) return { redirect: data?.redirect || '/today' };
  const { store, content, today } = ctx;
  const { arena, pool } = data;
  const itemById = new Map(pool.map((i) => [i.id, i]));
  const of = (type) => pool.filter((i) => i.type === type);
  // While the over-suspicion guard is on, the scenes give way to a second spoken reply.
  const guard = E.suspicionGuard(store.state, today);
  const says = E.pickItems(of('say'), store.state, guard ? 2 : 1, today);
  const spots = guard ? [] : E.pickItems(of('spot'), store.state, 2, today);
  const recall = E.dueRecall(store.state, today, 4);
  const steps = [];
  if (recall.length) steps.push({ kind: 'recall', ids: recall });
  if (says.length) steps.push({ kind: 'say', ids: says.map((i) => i.id) });
  if (spots.length) steps.push({ kind: 'spot', ids: spots.map((i) => i.id) });
  if (!steps.length) {
    toast('Nothing to practice yet. Drills arrive with day 2.');
    return { redirect: '/today' };
  }
  steps.push({ kind: 'wrap' });
  const used = [...says, ...spots];

  return {
    body: '',
    mount(root) {
      return runPlayer(root, {
        ctx,
        steps,
        itemById,
        arena,
        timed: store.state.settings.timers !== false,
        weekClass: 'w1',
        rubricFor: (item) => content.day(item.day)?.rubric,
        onDone: (ms) => {
          store.update((s) => E.finishSet(s, dayKey(), ms / 60000));
          ctx.settle('/today');
        },
        wrap: () => {
          const s = store.state;
          const rows = tallyRows(tallyFor(s, used));
          return {
            label: 'Done',
            on: { rep: () => repSheet(ctx) },
            body: html`
              <div class="done-mark">${icon('check')}</div>
              <h2 class="h-l center">Five minutes done</h2>
              <p class="sub center mt-s">A short day keeps the lines ready. That is all it has to do.</p>
              ${rows.length ? html`<div class="mt-l">${tallyStats(rows)}</div>` : ''}
              <button class="btn quiet block mt-m" data-a="rep">${icon('plus')} Count something you did today</button>
              ${recall.length ? html`<p class="cap center mt-l">${plural(recall.length, 'card')} recalled.</p>` : ''}
              ${attendance(s, today)}
            `,
          };
        },
        onExit: () => ctx.replace('/today'),
        onFinish: () => ctx.replace('/today'),
      });
    },
  };
}

quick.load = async (ctx) => {
  const s = ctx.state;
  const reached = E.reachedDay(s);
  if (!reached) return { redirect: '/today' };
  const arenaId = E.arenaForDay(s.profile.arena, reached);
  const [arena, shared] = await Promise.all([ctx.content.arena(arenaId), ctx.content.shared()]);
  const pool = [...arena.items, ...shared.items].filter((i) => i.day <= reached);
  return { arena, pool };
};
