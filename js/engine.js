// Training logic: where the user is in the program, what a session contains,
// how results are recorded and what the numbers on the Progress screen mean.
// Pure functions over the state document, so everything here is unit-tested.

import { addDays, diffDays, lastDays } from './dates.js';
import { newCard, grade as srsGrade, dueIds } from './srs.js';

export const TOTAL_DAYS = 28;

export const ARENAS = [
  { id: 'tech', name: 'Tech & Engineering', short: 'Tech', blurb: 'Stand-ups, code review, on-call, estimates, 1:1s' },
  { id: 'sales', name: 'Sales & Clients', short: 'Sales', blurb: 'Prospects, renewals, discounts, quota, client calls' },
  { id: 'student', name: 'Student & Job Hunt', short: 'Student', blurb: 'Group projects, professors, recruiters, offers' },
  { id: 'office', name: 'Office & Operations', short: 'Office', blurb: 'Meetings, cross-team requests, vendors, reviews' },
  { id: 'founder', name: 'Founder & Business', short: 'Founder', blurb: 'First customers, pricing, partners, suppliers' },
  { id: 'personal', name: 'Home & Relationships', short: 'Home', blurb: 'Partner, family, friends, roommates, shared money' },
];

export const ARENA_IDS = ARENAS.map((a) => a.id);

/** The bank of everyday scenes that is mixed into every arena's sessions. */
export const SHARED_ARENA = 'everyday';

export function arenaName(id) {
  if (id === 'mix') return 'Mix of all';
  if (id === SHARED_ARENA) return 'Everyday';
  return ARENAS.find((a) => a.id === id)?.name || id;
}

/** The arena a given program day uses. "mix" walks through all six in turn. */
export function arenaForDay(choice, n) {
  if (ARENA_IDS.includes(choice)) return choice;
  return ARENA_IDS[(((n - 1) % ARENA_IDS.length) + ARENA_IDS.length) % ARENA_IDS.length];
}

/**
 * The other arenas, in the order a day tries them when it borrows a scene.
 * The order turns with the day, so each arena lends about equally often.
 */
export function guestOrder(arenaId, n) {
  const others = ARENA_IDS.filter((a) => a !== arenaId);
  const from = (((Number(n) + Math.max(0, ARENA_IDS.indexOf(arenaId))) % others.length) + others.length) % others.length;
  return [...others.slice(from), ...others.slice(0, from)];
}

// --------------------------------------------------------------- vocabulary

/** Five moves that work without knowing which tactic is in play, plus one exit. */
export const MOVES = [
  { id: 'pause', name: 'Pause', does: 'Moves the answer to a time you choose.', line: 'Let me check and get back to you by Thursday.' },
  { id: 'ask', name: 'Ask', does: 'Makes the hidden part visible.', line: 'What happens if we decide next week?' },
  { id: 'check', name: 'Check', does: 'Goes to a source you trust, or puts it in writing.', line: "I'll confirm that with her and reply today." },
  { id: 'trade', name: 'Trade', does: 'Turns a yes into an exchange.', line: 'I can do that if the report moves to Friday.' },
  { id: 'hold', name: 'Hold', does: 'States your answer, and says it again without new reasons.', line: "I hear you, and it's still no." },
  { id: 'leave', name: 'Leave', does: 'Hang up, walk away, close the tab. The right answer to scams, threats and anyone who frightens you.', line: "I'm going to stop here." },
];

/** Five checks, run on the request and never on the person. */
export const CHECKS = [
  { id: 'speed', name: 'Speed', q: 'Am I being hurried?' },
  { id: 'secrecy', name: 'Secrecy', q: 'Am I being told not to check, or not to tell someone?' },
  { id: 'fog', name: 'Fog', q: 'Is the ask, the cost or the evidence unclear?' },
  { id: 'debt', name: 'Debt', q: "Am I being made to feel that I owe something, or that I'm the one at fault?" },
  { id: 'exit', name: 'Exit', q: 'What happens if I say no, or later?' },
];

/** Four tests for the user's own asks. */
export const TESTS = [
  { id: 'true', name: 'True', q: 'Is everything I say true, including what I leave out?' },
  { id: 'open', name: 'Open', q: 'Would it still work if they knew exactly what I was doing?' },
  { id: 'free', name: 'Free', q: 'Can they say no without paying for it?' },
  { id: 'good', name: 'Good', q: 'Would they still be glad in a month?' },
];

const nameIn = (list) => (id) => list.find((x) => x.id === id)?.name || id;
export const moveName = nameIn(MOVES);
export const checkName = nameIn(CHECKS);
export const testName = nameIn(TESTS);

/**
 * What the five checks add up to. A rule of thumb made for this app, not a
 * tested finding, and the screens say so.
 */
export function readChecks(tripped = [], { money = false } = {}) {
  const set = new Set(tripped);
  if (set.has('secrecy') && money) return 'leave';
  if (set.size >= 2) return 'pause';
  return 'ask';
}

// ------------------------------------------------------------------ program

/**
 * Where the user stands in the 28 days.
 * phase: new | active | complete
 * day: the next day to work on (null when complete)
 * started: that day has been opened but not finished
 * restToday: a day was already completed today, so the next one opens tomorrow
 */
export function programStatus(state, today, total = TOTAL_DAYS) {
  let n = 1;
  while (n <= total && state.days[n]?.doneOn) n++;
  const doneCount = n - 1;
  if (n > total) {
    return { phase: 'complete', day: null, started: false, restToday: false, doneCount: total };
  }
  const started = !!state.days[n]?.startedOn;
  const prev = state.days[n - 1];
  const restToday = !started && !!prev && prev.doneOn === today;
  return {
    phase: doneCount === 0 && !started ? 'new' : 'active',
    day: n,
    started,
    restToday,
    doneCount,
  };
}

export function isDayDone(state, n) {
  return !!state.days[n]?.doneOn;
}

/** A day can be opened when it is day 1 or the day before it is finished. */
export function isDayOpen(state, n) {
  return n === 1 || isDayDone(state, n - 1);
}

/**
 * The highest day the user has finished. Free practice draws only on finished
 * days, so a drill never arrives before the lesson that prepares it.
 */
export function reachedDay(state, total = TOTAL_DAYS) {
  let n = 0;
  for (let d = 1; d <= total; d++) {
    if (state.days[d]?.doneOn) n = d;
  }
  return n;
}

export const RECALL_PER_SESSION = 6;
/** After this many days away, the next session opens with a shorter recall. */
export const RETURN_GAP = 4;
export const RECALL_AFTER_GAP = 3;

export function startDay(state, n, today, arenaChoice) {
  const rec = (state.days[n] ||= {});
  const fresh = !rec.startedOn;
  // Opened on an earlier date and left at the first screen: plan it again, so
  // the recall list and the welcome back match the day it is really done on.
  const stale = !fresh && !rec.doneOn && !rec.step && (rec.plannedOn || rec.startedOn) !== today;
  if (fresh || stale) {
    const away = daysAway(state, today);
    const back = away >= RETURN_GAP;
    if (fresh) {
      rec.startedOn = today;
      rec.ms = 0;
    }
    rec.plannedOn = today;
    rec.arena = arenaForDay(arenaChoice, n);
    rec.recall = dueIds(state.srs, today, back ? RECALL_AFTER_GAP : RECALL_PER_SESSION);
    rec.away = back ? away : 0;
    rec.step = 0;
    rec.sub = 0;
  }
  return rec;
}

/**
 * Marks day n finished and puts its recall card into rotation, first due
 * tomorrow. Safe to call twice.
 */
export function completeDay(state, n, today, cardIds = []) {
  const rec = (state.days[n] ||= { startedOn: today });
  if (!rec.doneOn) rec.doneOn = today;
  for (const id of cardIds) {
    if (id && !state.srs[id]) state.srs[id] = { ...newCard(today), due: addDays(today, 1) };
  }
  return rec;
}

// ------------------------------------------------------------------ session

/** Speak first, then compare, then judge. Radar days put judging first. */
export const DEFAULT_ORDER = ['say', 'reply', 'spot'];

/**
 * The ordered steps of a program day.
 * day: the day's content. items: the drill items for that day (arena + everyday).
 */
export function buildSteps({ day, items = [], recallIds = [], openMission = null }) {
  const steps = [{ kind: 'checkin', mission: openMission }];
  if (day.assess?.length) steps.push({ kind: 'assess', parts: day.assess });
  if (recallIds.length) steps.push({ kind: 'recall', ids: recallIds });
  if (day.lesson?.length) steps.push({ kind: 'learn' });
  for (const type of day.order || DEFAULT_ORDER) {
    const ids = items.filter((i) => i.type === type).map((i) => i.id);
    if (ids.length) steps.push({ kind: type, ids });
  }
  if (day.mission) steps.push({ kind: 'mission' });
  steps.push({ kind: 'wrap' });
  return steps;
}

// ----------------------------------------------------------------- missions

/** A planned mission stays on the Today screen for this many days, then quietly goes. */
export const MISSION_OPEN_DAYS = 3;

export const MISSION_LEVELS = [
  { id: 'easier', name: 'Smaller' },
  { id: 'base', name: 'Standard' },
  { id: 'harder', name: 'Stretch' },
];

/** True for a planned mission that is too old to still ask about. */
export function missionExpired(m, today) {
  return !!(today && m.plannedOn && diffDays(m.plannedOn, today) > MISSION_OPEN_DAYS);
}

/** The most recent planned mission from an earlier day that is still worth asking about. */
export function openMission(state, beforeDay = Infinity, today = null) {
  let best = null;
  for (const [k, m] of Object.entries(state.missions)) {
    const n = Number(k);
    if (m.status !== 'planned' || n >= beforeDay || missionExpired(m, today)) continue;
    if (!best || n > best.n) best = { n, ...m };
  }
  return best;
}

/**
 * plan: { if, then, level, fear, odds }
 * fear is the user's own description of "it goes badly"; odds is how likely
 * they think that is, 0 to 10. Both are written down before the attempt so
 * hindsight cannot rewrite them.
 */
export function planMission(state, n, today, plan) {
  const odds = Number.isFinite(plan.odds) ? Math.max(0, Math.min(10, plan.odds)) : null;
  state.missions[n] = {
    ...(state.missions[n] || {}),
    status: 'planned',
    plannedOn: today,
    if: plan.if || '',
    then: plan.then || '',
    level: plan.level || 'base',
    fear: plan.fear || '',
    odds,
  };
  return state.missions[n];
}

/**
 * "If X, then I will Y." for a planned mission, without doubling the end
 * punctuation when the plan already ends in a quoted sentence.
 */
export function planSentence(m) {
  const when = String(m?.if || '')
    .trim()
    .replace(/[\s.,;:]+$/, '');
  const what = String(m?.then || '').trim();
  if (!what) return '';
  const end = /[.!?]["'\u201d\u2019)]*$/.test(what) ? '' : '.';
  return when ? `If ${when}, then I will ${what}${end}` : `I will ${what}${end}`;
}

/**
 * status: done | none ("it didn't come up") | dropped
 * happened: no | partly | yes, whether the feared outcome happened (done only)
 */
export function logMission(state, n, today, { status = 'done', happened = null, note = '' } = {}) {
  const m = (state.missions[n] ||= { plannedOn: today, if: '', then: '', level: 'base', fear: '', odds: null });
  m.status = status;
  m.doneOn = today;
  m.happened = status === 'done' ? happened : null;
  m.note = note;
  return m;
}

/**
 * The level a new mission starts on. After two missions in a row that did not
 * get done, the smaller version is offered first.
 */
export function suggestedLevel(state, n, today = null) {
  const earlier = Object.entries(state.missions)
    .map(([k, m]) => ({ n: Number(k), ...m }))
    .filter((m) => m.n < n)
    .filter((m) => m.status !== 'planned' || missionExpired(m, today))
    .sort((a, b) => b.n - a.n)
    .slice(0, 2);
  if (earlier.length === 2 && earlier.every((m) => m.status !== 'done')) return 'easier';
  return 'base';
}

/**
 * Predictions that have an outcome: missions, and conversations planned with
 * "Before a conversation" and closed with "After a conversation".
 */
export function predictionLog(state) {
  const out = [];
  for (const [k, m] of Object.entries(state.missions)) {
    if (m.status === 'done' && Number.isFinite(m.odds) && m.happened) {
      out.push({ source: 'mission', n: Number(k), on: m.doneOn, fear: m.fear || '', odds: m.odds, happened: m.happened });
    }
  }
  for (const e of state.log) {
    if (e.type === 'debrief' && Number.isFinite(e.odds) && e.happened) {
      out.push({ source: 'conversation', on: e.on, fear: e.fear || '', odds: e.odds, happened: e.happened });
    }
  }
  return out.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
}

export function predictionStats(state) {
  const log = predictionLog(state);
  if (!log.length) return { n: 0, expected: null, bad: 0, partly: 0, fine: 0 };
  return {
    n: log.length,
    expected: log.reduce((s, p) => s + p.odds, 0) / log.length / 10,
    bad: log.filter((p) => p.happened === 'yes').length,
    partly: log.filter((p) => p.happened === 'partly').length,
    fine: log.filter((p) => p.happened === 'no').length,
  };
}

export function missionStats(state, today = null) {
  const all = Object.values(state.missions);
  const open = all.filter((m) => m.status === 'planned' && !missionExpired(m, today)).length;
  return {
    open,
    done: all.filter((m) => m.status === 'done').length,
    none: all.filter((m) => m.status === 'none').length,
    dropped: all.filter((m) => m.status === 'dropped').length,
    lapsed: all.filter((m) => m.status === 'planned' && missionExpired(m, today)).length,
  };
}

// ------------------------------------------------------------------ results

function emptySpot() {
  return { hit: 0, miss: 0, fa: 0, cr: 0, askP: 0, askF: 0, ambOk: 0, ambNo: 0 };
}

function emptyActivity() {
  return {
    sets: 0,
    min: 0,
    spot: emptySpot(),
    spot1: emptySpot(), // first time each item was seen, which is the honest number
    reply: { ok: 0, n: 0 },
    say: { n: 0, sum: 0 },
    recall: { n: 0, good: 0 },
  };
}

export function activityFor(state, day) {
  const a = (state.activity[day] ||= emptyActivity());
  // Fill in any part missing from an older document.
  const e = emptyActivity();
  for (const k of Object.keys(e)) {
    if (a[k] == null) a[k] = e[k];
    else if (typeof e[k] === 'object') a[k] = { ...e[k], ...a[k] };
  }
  return a;
}

function touch(map, id, ok, today) {
  const it = (map[id] ||= { n: 0, ok: 0, last: null, lastOk: null });
  it.n += 1;
  if (ok) it.ok += 1;
  it.last = today;
  it.lastOk = !!ok;
  return it;
}

/**
 * What an answer to a spot drill counts as.
 * item.verdict is pressure | fair | ask; said is pressure | fair | ask.
 *   hit    pressure, called pressure        miss   pressure, called fair
 *   cr     fair, called fair                fa     fair, called pressure (a wrong flag)
 *   askP   pressure, "I'd need to ask"      askF   fair, "I'd need to ask"
 *   ambOk  unclear, "I'd need to ask"       ambNo  unclear, but a verdict was given
 */
export function spotOutcome(item, said) {
  if (item.verdict === 'pressure') return said === 'pressure' ? 'hit' : said === 'ask' ? 'askP' : 'miss';
  if (item.verdict === 'fair') return said === 'fair' ? 'cr' : said === 'ask' ? 'askF' : 'fa';
  return said === 'ask' ? 'ambOk' : 'ambNo';
}

const SPOT_RIGHT = new Set(['hit', 'cr', 'ambOk']);

export function recordSpot(state, today, item, said) {
  const outcome = spotOutcome(item, said);
  const a = activityFor(state, today);
  const first = !state.items[item.id];
  // Judging your own draft is a different skill from reading someone else's
  // request, so own-draft items stay out of the catch and wrong-flag tallies.
  if (!item.own) {
    a.spot[outcome] += 1;
    if (first) a.spot1[outcome] += 1;
  }
  const right = SPOT_RIGHT.has(outcome);
  touch(state.items, item.id, right, today).out = outcome;
  const tactic = item.tactic || item.lookalike;
  if (tactic) touch(state.tactics, tactic, right, today).lastItem = item.id;
  return { outcome, right, first };
}

/** chosen is the index of the reply closest to what the user said, or -1 for "I blanked". */
export function recordReply(state, today, item, chosen) {
  const a = activityFor(state, today).reply;
  const ok = chosen === item.best;
  a.n += 1;
  if (ok) a.ok += 1;
  touch(state.items, item.id, ok, today);
  return ok;
}

/** score is the share of the self-checks the user says they hit, from 0 to 1. */
export function recordSay(state, today, item, score) {
  const a = activityFor(state, today).say;
  const s = Math.max(0, Math.min(1, Number(score) || 0));
  a.n += 1;
  a.sum += s;
  // Two of three self-checks counts as said well enough (2/3 is just under 0.67).
  touch(state.items, item.id, s >= 0.66, today);
  return s;
}

export function recordRecall(state, today, cardId, g) {
  const a = activityFor(state, today).recall;
  a.n += 1;
  if (g === 'good') a.good += 1;
  state.srs[cardId] = srsGrade(state.srs[cardId] || newCard(today), g, today);
  return state.srs[cardId];
}

/** Counts one finished practice set (a program day, a gym set or a quick set). */
export function finishSet(state, today, minutes = 0) {
  const a = activityFor(state, today);
  a.sets += 1;
  a.min += Math.max(0, Math.round(minutes * 10) / 10);
  return a;
}

// --------------------------------------------------------------- attendance
// There is no streak. A streak rewards opening the app, and punishes the one
// missed day that every real month contains.

function active(state, day) {
  return (state.activity[day]?.sets || 0) > 0;
}

/** Whether each of the last n days had a finished session, oldest first. */
export function recentDays(state, today, n = 14) {
  return lastDays(today, n).map((d) => ({ day: d, on: active(state, d) }));
}

export function sessionDays(state, today, n = 14) {
  return recentDays(state, today, n).filter((d) => d.on).length;
}

/** Days since the last finished session (0 when that was today, or when there is none yet). */
export function daysAway(state, today) {
  let last = null;
  for (const d of Object.keys(state.activity)) {
    if (active(state, d) && d <= today && (!last || d > last)) last = d;
  }
  return last ? Math.max(0, diffDays(last, today)) : 0;
}

// -------------------------------------------------------------------- stats

export function sumActivity(state, days = null) {
  const keys = days || Object.keys(state.activity);
  const t = emptyActivity();
  t.days = 0;
  for (const k of keys) {
    const a = state.activity[k];
    if (!a) continue;
    if ((a.sets || 0) > 0) t.days += 1;
    t.sets += a.sets || 0;
    t.min += a.min || 0;
    for (const part of ['spot', 'spot1', 'reply', 'say', 'recall']) {
      for (const f of Object.keys(t[part])) t[part][f] += a[part]?.[f] || 0;
    }
  }
  return t;
}

/**
 * Catches and wrong flags are always reported apart. One blended score would
 * reward calling everything pressure, which is the habit this app must not build.
 */
export function radar(spot) {
  const pressure = spot.hit + spot.miss + spot.askP;
  const fair = spot.cr + spot.fa + spot.askF;
  const unclear = spot.ambOk + spot.ambNo;
  return {
    pressure,
    fair,
    unclear,
    caught: spot.hit,
    missed: spot.miss,
    flagged: spot.fa,
    cleared: spot.cr,
    asked: spot.askP + spot.askF + spot.ambOk,
    caughtRate: pressure ? spot.hit / pressure : null,
    flagRate: fair ? spot.fa / fair : null,
    n: pressure + fair + unclear,
  };
}

/** First-time answers need this many before the pooled number means much. */
export const RADAR_POOL = 40;

export function ratio(ok, n) {
  return n ? ok / n : null;
}

/** Weekly buckets ending at today, oldest first. */
export function weeklyTrend(state, today, weeks = 6) {
  const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = addDays(today, -7 * w);
    const days = lastDays(end, 7);
    const t = sumActivity(state, days);
    out.push({
      end,
      days: t.days,
      min: t.min,
      spoken: t.say.n + t.reply.n,
      say: ratio(t.say.sum, t.say.n),
      reps: Object.values(repCounts(state, days)).reduce((s, x) => s + x, 0),
    });
  }
  return out;
}

// --------------------------------------------------------------------- reps

/**
 * The real-world behaviors worth counting. These, not anything done inside the
 * app, are the main numbers. dir says which way a count should move.
 */
export const REPS = [
  { id: 'regret', label: 'Quick yes I regretted', short: 'Regretted yes', dir: 'down', key: true },
  { id: 'bought-time', label: 'Bought time', short: 'Bought time', dir: 'up' },
  { id: 'said-no', label: 'Said no, or yes with a trade', short: 'No or trade', dir: 'up' },
  { id: 'held', label: 'Kept my answer when pushed', short: 'Held', dir: 'up' },
  { id: 'checked', label: 'Asked a checking question', short: 'Checked', dir: 'up' },
  { id: 'spoke', label: 'Spoke early', short: 'Spoke early', dir: 'up' },
  { id: 'asked', label: 'Asked for something', short: 'Asked', dir: 'up' },
  { id: 'reopened', label: 'Reopened something', short: 'Reopened', dir: 'up' },
  { id: 'credit', label: 'Stated credit, mine or someone else\'s', short: 'Credit', dir: 'up' },
  { id: 'customer', label: 'Customer or client conversation', short: 'Customer talk', dir: 'up' },
];

export function repLabel(id) {
  return REPS.find((r) => r.id === id)?.label || id;
}

/** Real-world reps logged in the journal, counted by tag for the given days. */
export function repCounts(state, days = null) {
  const set = days ? new Set(days) : null;
  const out = {};
  for (const e of state.log) {
    if (e.type !== 'rep') continue;
    if (set && !set.has(e.on)) continue;
    out[e.tag] = (out[e.tag] || 0) + 1;
  }
  return out;
}

export const BLOCK_DAYS = 28;

/**
 * The last four weeks against the four weeks before. Single weeks swing too
 * much by luck to compare, so this is the only comparison the app makes, and
 * only once counting has covered the whole earlier block.
 *
 * Counts like these vary by about the square root of their size from luck
 * alone. A change is marked only when the gap is at least twice that, which
 * luck produces in a few comparisons out of a hundred.
 */
export function repBlocks(state, today) {
  const now = repCounts(state, lastDays(today, BLOCK_DAYS));
  const before = repCounts(state, lastDays(addDays(today, -BLOCK_DAYS), BLOCK_DAYS));
  const hasBefore = state.log.some((e) => e.type === 'rep' && diffDays(e.on, today) >= 2 * BLOCK_DAYS - 1);
  return REPS.map((r) => {
    const a = before[r.id] || 0;
    const b = now[r.id] || 0;
    let change = 'same';
    if (hasBefore && Math.abs(b - a) >= 2 * Math.sqrt(a + b) && a !== b) change = b > a ? 'up' : 'down';
    return { ...r, now: b, before: hasBefore ? a : null, change };
  });
}

// ----------------------------------------------------------------- practice

/**
 * Picks n drill items for free practice. Unseen items come first. When a
 * tactic was missed last time, a different item on the same tactic is favored,
 * because repeating the same item trains memory for the item, not the skill.
 * Items already done today are held back. rand is injectable for tests.
 */
export function pickItems(pool, state, n, today, rand = Math.random) {
  const weighted = pool.map((item) => {
    const rec = state.items[item.id];
    let w;
    if (!rec) w = 3;
    else if (rec.lastOk === false) w = 1.5;
    else w = 1 / (1 + rec.ok);
    const tactic = state.tactics?.[item.tactic || item.lookalike];
    if (tactic && tactic.lastOk === false && tactic.lastItem !== item.id) w *= 2.5;
    if (rec && rec.last === today) w *= 0.05;
    return { item, w };
  });
  const out = [];
  while (out.length < n && weighted.length) {
    const total = weighted.reduce((s, x) => s + x.w, 0);
    let r = rand() * total;
    let idx = weighted.length - 1;
    for (let i = 0; i < weighted.length; i++) {
      r -= weighted[i].w;
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    out.push(weighted[idx].item);
    weighted.splice(idx, 1);
  }
  return out;
}

/** Cards to review now. */
export function dueRecall(state, today, limit = RECALL_PER_SESSION) {
  return dueIds(state.srs, today, limit);
}

/** Fisher-Yates shuffle that leaves the input untouched. */
export function shuffled(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// --------------------------------------------------------------- check-ins

/**
 * Scores a fair-or-pressure test.
 * items: [{ id, key: 'fair' | 'pressure' }], answers: ['fair' | 'pressure'] by position.
 */
export function scoreRadar(items, answers) {
  const out = { hit: 0, miss: 0, fa: 0, cr: 0, wrong: [] };
  items.forEach((it, i) => {
    const said = answers[i];
    if (said !== 'fair' && said !== 'pressure') return;
    if (it.key === 'pressure') {
      if (said === 'pressure') out.hit += 1;
      else {
        out.miss += 1;
        out.wrong.push({ id: it.id, kind: 'miss' });
      }
    } else if (said === 'fair') out.cr += 1;
    else {
      out.fa += 1;
      out.wrong.push({ id: it.id, kind: 'fa' });
    }
  });
  out.pressure = out.hit + out.miss;
  out.fair = out.fa + out.cr;
  out.correct = out.hit + out.cr;
  out.total = out.pressure + out.fair;
  return out;
}

/**
 * Two 30-item tests with no real change between them differ by six items or
 * more about one time in seven, so anything under seven is treated as no change.
 */
export const RADAR_NOISE = 7;

export function radarChange(before, after) {
  const delta = after.correct - before.correct;
  return { delta, real: Math.abs(delta) >= RADAR_NOISE };
}

export function mean(values) {
  const v = values.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

/** checks: { promptId: [true, false, ...] }. The pitch is kept apart from the six prompts. */
export function scoreSpoken(prompts, checks) {
  let total = 0;
  let max = 0;
  let pitch = null;
  let pitchMax = 0;
  for (const p of prompts) {
    const marks = checks?.[p.id];
    if (!Array.isArray(marks)) continue;
    const got = marks.filter(Boolean).length;
    if (p.pitch) {
      pitch = got;
      pitchMax = marks.length;
    } else {
      total += got;
      max += marks.length;
    }
  }
  return { total, max, pitch, pitchMax };
}

/** A check-in where more than this many of the 15 fair requests were flagged calls for a pause. */
export const FLAG_LIMIT = 5;
export const GUARD_DAYS = 14;

/**
 * Over-suspicion guard. After a check-in with too many wrong flags, extra
 * fair-or-pressure practice is held back for two weeks, because more of it
 * would train the habit that needs to fade. Returns null when the guard is off.
 */
export function suspicionGuard(state, today) {
  const last = [...state.assessments].reverse().find((a) => a.radar);
  if (!last || last.radar.fa <= FLAG_LIMIT) return null;
  const since = diffDays(last.on, today);
  if (since < 0 || since >= GUARD_DAYS) return null;
  return { day: last.day, flagged: last.radar.fa, fair: last.radar.fa + last.radar.cr, until: addDays(last.on, GUARD_DAYS), left: GUARD_DAYS - since };
}

/** The saved check-in of a program day, or the latest one that has the given part. */
export function assessmentOf(state, day) {
  return state.assessments.find((a) => a.day === day) || null;
}

export function latestAssessment(state, part = null, beforeDay = Infinity) {
  const list = state.assessments.filter((a) => a.day < beforeDay && (!part || a[part]));
  return list.length ? list[list.length - 1] : null;
}
