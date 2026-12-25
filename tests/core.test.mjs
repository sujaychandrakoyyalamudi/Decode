import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as D from '../js/dates.js';
import * as S from '../js/srs.js';
import * as E from '../js/engine.js';
import { createStore, freshState, migrate, STATE_KEY } from '../js/store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function mem(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    _m: m,
  };
}

const rep = (on, tag) => ({ id: `r${Math.random()}`, on, type: 'rep', tag });

// ------------------------------------------------------------------- dates

test('dayKey rolls over at 3am, not midnight', () => {
  assert.equal(D.dayKey(new Date(2026, 11, 25, 2, 59)), '2026-12-24');
  assert.equal(D.dayKey(new Date(2026, 11, 25, 3, 0)), '2026-12-25');
  assert.equal(D.dayKey(new Date(2026, 11, 25, 23, 59)), '2026-12-25');
  assert.equal(D.dayKey(new Date(2027, 0, 1, 0, 30)), '2026-12-31');
});

test('addDays and diffDays cross months, years and daylight-saving changes', () => {
  assert.equal(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(D.addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(D.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(D.diffDays('2026-12-25', '2027-01-01'), 7);
  assert.equal(D.diffDays('2027-01-01', '2026-12-25'), -7);
  // US daylight saving starts 2027-03-14 and ends 2027-11-07.
  assert.equal(D.diffDays('2027-03-13', '2027-03-15'), 2);
  assert.equal(D.diffDays('2027-11-06', '2027-11-08'), 2);
  assert.equal(D.addDays('2027-03-13', 2), '2027-03-15');
});

test('lastDays returns n keys ending at the given day', () => {
  assert.deepEqual(D.lastDays('2027-01-02', 4), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
});

test('relativeDay words', () => {
  assert.equal(D.relativeDay('2026-12-25', '2026-12-25'), 'today');
  assert.equal(D.relativeDay('2026-12-24', '2026-12-25'), 'yesterday');
  assert.equal(D.relativeDay('2026-12-22', '2026-12-25'), '3 days ago');
  assert.equal(D.relativeDay('2026-12-01', '2026-12-25'), 'Dec 1');
});

// --------------------------------------------------------------------- srs

test('a card climbs a box per clean recall and the gaps grow to 60 days', () => {
  assert.deepEqual(S.INTERVALS, [0, 1, 3, 7, 14, 30, 60]);
  let c = S.newCard('2027-01-01');
  assert.equal(c.due, '2027-01-01');
  c = S.grade(c, 'good', '2027-01-01');
  assert.deepEqual([c.box, c.due], [1, '2027-01-02']);
  c = S.grade(c, 'good', '2027-01-02');
  assert.deepEqual([c.box, c.due], [2, '2027-01-05']);
  c = S.grade(c, 'good', '2027-01-05');
  assert.deepEqual([c.box, c.due], [3, '2027-01-12']);
  assert.equal(c.reps, 3);
});

test('a miss sends the card back to box 1 and counts a lapse', () => {
  let c = { box: 4, due: '2027-01-10', reps: 5, lapses: 0, last: '2027-01-02' };
  c = S.grade(c, 'again', '2027-01-10');
  assert.deepEqual([c.box, c.due, c.lapses], [1, '2027-01-11', 1]);
});

test('a slow recall keeps the box, and never leaves a card in box 0', () => {
  let c = S.grade(S.newCard('2027-01-01'), 'hard', '2027-01-01');
  assert.deepEqual([c.box, c.due], [1, '2027-01-02']);
  c = S.grade({ ...c, box: 3 }, 'hard', '2027-01-05');
  assert.deepEqual([c.box, c.due], [3, '2027-01-12']);
});

test('the top box is a ceiling', () => {
  const c = S.grade({ box: S.MAX_BOX, due: '2027-01-01', reps: 9, lapses: 0 }, 'good', '2027-01-01');
  assert.equal(c.box, S.MAX_BOX);
  assert.equal(c.due, '2027-03-02');
});

test('dueIds returns only due cards, most overdue first, weakest first on ties', () => {
  const srs = {
    a: { box: 2, due: '2027-01-05' },
    b: { box: 1, due: '2027-01-03' },
    c: { box: 3, due: '2027-01-09' },
    d: { box: 1, due: '2027-01-05' },
  };
  assert.deepEqual(S.dueIds(srs, '2027-01-05'), ['b', 'd', 'a']);
  assert.deepEqual(S.dueIds(srs, '2027-01-05', 1), ['b']);
  assert.deepEqual(S.dueIds(srs, '2027-01-01'), []);
});

test('grade rejects an unknown grade', () => {
  assert.throws(() => S.grade(S.newCard('2027-01-01'), 'perfect', '2027-01-01'));
});

test('each review of a skill card shows the next prompt', () => {
  assert.equal(S.variantIndex({ reps: 0 }, 4), 0);
  assert.equal(S.variantIndex({ reps: 3 }, 4), 3);
  assert.equal(S.variantIndex({ reps: 4 }, 4), 0);
  assert.equal(S.variantIndex({ reps: 7 }, 1), 0);
  assert.equal(S.variantIndex(null, 4), 0);
  assert.equal(S.variantIndex({ reps: 2 }, 0), 0);
});

// ------------------------------------------------------------------ engine

test('arenaForDay keeps a fixed choice and rotates on mix', () => {
  assert.equal(E.arenaForDay('sales', 9), 'sales');
  assert.equal(E.arenaForDay('mix', 1), 'tech');
  assert.equal(E.arenaForDay('mix', 6), 'personal');
  assert.equal(E.arenaForDay('mix', 7), 'tech');
  assert.equal(E.arenaForDay('nonsense', 2), 'sales');
  assert.equal(E.arenaName('personal'), 'Home & Relationships');
});

test('the core vocabulary: five moves and an exit, five checks, four tests', () => {
  assert.deepEqual(E.MOVES.map((m) => m.id), ['pause', 'ask', 'check', 'trade', 'hold', 'leave']);
  assert.deepEqual(E.CHECKS.map((c) => c.id), ['speed', 'secrecy', 'fog', 'debt', 'exit']);
  assert.deepEqual(E.TESTS.map((t) => t.id), ['true', 'open', 'free', 'good']);
  assert.equal(E.moveName('hold'), 'Hold');
  assert.equal(E.checkName('fog'), 'Fog');
});

test('readChecks: none or one asks, two or more pauses, secrecy plus money leaves', () => {
  assert.equal(E.readChecks([]), 'ask');
  assert.equal(E.readChecks(['speed']), 'ask');
  assert.equal(E.readChecks(['speed', 'fog']), 'pause');
  assert.equal(E.readChecks(['secrecy'], { money: true }), 'leave');
  assert.equal(E.readChecks(['secrecy']), 'ask');
  assert.equal(E.readChecks(['speed', 'debt'], { money: true }), 'pause');
  assert.equal(E.readChecks(['speed', 'speed']), 'ask', 'the same check twice is still one');
});

test('programStatus walks new -> active -> complete', () => {
  const s = freshState();
  assert.deepEqual(E.programStatus(s, '2027-01-01'), { phase: 'new', day: 1, started: false, restToday: false, doneCount: 0 });
  E.startDay(s, 1, '2027-01-01', 'mix');
  assert.equal(E.programStatus(s, '2027-01-01').started, true);
  assert.equal(E.programStatus(s, '2027-01-01').phase, 'active');
  E.completeDay(s, 1, '2027-01-01');
  let st = E.programStatus(s, '2027-01-01');
  assert.deepEqual([st.day, st.restToday, st.doneCount], [2, true, 1]);
  st = E.programStatus(s, '2027-01-02');
  assert.equal(st.restToday, false);
  for (let n = 2; n <= 28; n++) E.completeDay(s, n, '2027-01-02');
  assert.deepEqual(E.programStatus(s, '2027-01-03'), { phase: 'complete', day: null, started: false, restToday: false, doneCount: 28 });
});

test('completeDay puts the day card into rotation for tomorrow and is safe to repeat', () => {
  const s = freshState();
  E.completeDay(s, 2, '2027-01-01', ['d02', null]);
  assert.deepEqual(Object.keys(s.srs), ['d02']);
  assert.equal(s.srs.d02.due, '2027-01-02');
  s.srs.d02.box = 3;
  E.completeDay(s, 2, '2027-01-05', ['d02']);
  assert.equal(s.days[2].doneOn, '2027-01-01');
  assert.equal(s.srs.d02.box, 3);
});

test('startDay fixes the arena and the recall cards, and shortens recall after a gap', () => {
  const s = freshState();
  for (let i = 0; i < 9; i++) s.srs[`c${i}`] = { box: 1, due: '2027-01-01', reps: 1, lapses: 0 };
  s.activity['2027-01-04'] = { sets: 1 };
  let rec = E.startDay(s, 2, '2027-01-05', 'mix');
  assert.equal(rec.arena, 'sales');
  assert.equal(rec.recall.length, E.RECALL_PER_SESSION);
  assert.equal(rec.away, 0);
  rec.step = 3;
  s.profile.arena = 'tech';
  assert.equal(E.startDay(s, 2, '2027-01-06', 'tech').arena, 'sales', 'the arena of a started day does not change');
  assert.equal(E.startDay(s, 2, '2027-01-06', 'tech').step, 3);

  rec = E.startDay(s, 3, '2027-01-09', 'tech');
  assert.equal(rec.away, 5);
  assert.equal(rec.recall.length, E.RECALL_AFTER_GAP);
});

test('isDayOpen requires the previous day', () => {
  const s = freshState();
  assert.equal(E.isDayOpen(s, 1), true);
  assert.equal(E.isDayOpen(s, 2), false);
  E.completeDay(s, 1, '2027-01-01');
  assert.equal(E.isDayOpen(s, 2), true);
  assert.equal(E.reachedDay(s), 1);
  E.startDay(s, 2, '2027-01-02', 'mix');
  assert.equal(E.reachedDay(s), 1, 'a day that was only opened does not unlock its drills');
  E.completeDay(s, 2, '2027-01-02');
  assert.equal(E.reachedDay(s), 2);
});

test('buildSteps speaks first on skill days, judges first on radar days, and checks in before teaching', () => {
  const items = [
    { id: 'a', type: 'spot' },
    { id: 'b', type: 'reply' },
    { id: 'c', type: 'say' },
    { id: 'd', type: 'spot' },
  ];
  const kinds = (o) => E.buildSteps(o).map((s) => s.kind);
  const day = { lesson: [{}], mission: {} };
  assert.deepEqual(kinds({ day, items }), ['checkin', 'learn', 'say', 'reply', 'spot', 'mission', 'wrap']);
  assert.deepEqual(kinds({ day: { ...day, order: ['spot', 'say', 'reply'] }, items, recallIds: ['x'] }), ['checkin', 'recall', 'learn', 'spot', 'say', 'reply', 'mission', 'wrap']);
  assert.deepEqual(kinds({ day: { ...day, assess: [{ kind: 'radar', form: 'A' }] }, items: [], recallIds: ['x'] }), ['checkin', 'assess', 'recall', 'learn', 'mission', 'wrap']);
  assert.deepEqual(kinds({ day: {}, items: [] }), ['checkin', 'wrap']);
  assert.deepEqual(E.buildSteps({ day, items }).find((s) => s.kind === 'spot').ids, ['a', 'd']);
});

test('spotOutcome covers every answer to every kind of scene', () => {
  const o = (verdict, said) => E.spotOutcome({ verdict }, said);
  assert.deepEqual([o('pressure', 'pressure'), o('pressure', 'fair'), o('pressure', 'ask')], ['hit', 'miss', 'askP']);
  assert.deepEqual([o('fair', 'fair'), o('fair', 'pressure'), o('fair', 'ask')], ['cr', 'fa', 'askF']);
  assert.deepEqual([o('ask', 'ask'), o('ask', 'pressure'), o('ask', 'fair')], ['ambOk', 'ambNo', 'ambNo']);
});

test('recordSpot keeps first answers apart and follows the tactic, not the item', () => {
  const s = freshState();
  const p = { id: 'p1', verdict: 'pressure', tactic: 'false-deadline' };
  const f = { id: 'f1', verdict: 'fair', lookalike: 'false-deadline' };
  let r = E.recordSpot(s, '2027-01-01', p, 'fair');
  assert.deepEqual(r, { outcome: 'miss', right: false, first: true });
  assert.equal(s.tactics['false-deadline'].lastOk, false);
  assert.equal(s.tactics['false-deadline'].lastItem, 'p1');
  r = E.recordSpot(s, '2027-01-02', p, 'pressure');
  assert.deepEqual(r, { outcome: 'hit', right: true, first: false });
  E.recordSpot(s, '2027-01-02', f, 'pressure');
  const total = E.sumActivity(s);
  assert.deepEqual([total.spot.hit, total.spot.miss, total.spot.fa], [1, 1, 1]);
  assert.deepEqual([total.spot1.hit, total.spot1.miss, total.spot1.fa], [0, 1, 1], 'a second try is practice, not measurement');
  assert.equal(s.items.p1.out, 'hit');
  assert.equal(s.items.f1.out, 'fa');
});

test("judging your own draft stays out of the catch and wrong-flag numbers", () => {
  const s = freshState();
  E.recordSpot(s, '2027-01-01', { id: 'own1', verdict: 'fair', own: true }, 'pressure');
  const total = E.sumActivity(s);
  assert.equal(total.spot.fa, 0);
  assert.equal(total.spot1.fa, 0);
  assert.equal(s.items.own1.out, 'fa');
  assert.equal(s.items.own1.lastOk, false);
});

test('radar reports catches and wrong flags apart, so suspicion cannot pass as skill', () => {
  const all = E.radar({ hit: 15, miss: 0, fa: 15, cr: 0, askP: 0, askF: 0, ambOk: 0, ambNo: 0 });
  assert.equal(all.caughtRate, 1);
  assert.equal(all.flagRate, 1);
  const good = E.radar({ hit: 12, miss: 2, fa: 1, cr: 12, askP: 1, askF: 2, ambOk: 3, ambNo: 1 });
  assert.deepEqual([good.pressure, good.fair, good.unclear, good.n], [15, 15, 4, 34]);
  assert.deepEqual([good.caught, good.flagged, good.asked], [12, 1, 6]);
  assert.equal(good.caughtRate, 12 / 15);
  assert.equal(good.flagRate, 1 / 15);
  const none = E.radar({ hit: 0, miss: 0, fa: 0, cr: 0, askP: 0, askF: 0, ambOk: 0, ambNo: 0 });
  assert.equal(none.caughtRate, null);
  assert.equal(none.flagRate, null);
  assert.equal(E.radar({}.x || { hit: 1, miss: 0, fa: 0, cr: 0, askP: 0, askF: 0, ambOk: 0, ambNo: 0 }).score, undefined, 'there is no single score');
});

test('recordReply counts a blank as a miss; recordSay clamps the self-check share', () => {
  const s = freshState();
  const item = { id: 'r1', best: 1 };
  assert.equal(E.recordReply(s, '2027-01-01', item, 1), true);
  assert.equal(E.recordReply(s, '2027-01-01', item, 0), false);
  assert.equal(E.recordReply(s, '2027-01-01', item, -1), false);
  assert.deepEqual(s.activity['2027-01-01'].reply, { ok: 1, n: 3 });
  assert.equal(E.recordSay(s, '2027-01-01', { id: 's1' }, 2), 1);
  assert.equal(E.recordSay(s, '2027-01-01', { id: 's1' }, -1), 0);
  assert.equal(E.recordSay(s, '2027-01-01', { id: 's2' }, 2 / 3), 2 / 3);
  assert.equal(s.items.s2.lastOk, true);
  assert.equal(s.items.s1.lastOk, false);
  assert.equal(s.activity['2027-01-01'].say.n, 3);
});

test('recordRecall grades the card and counts it', () => {
  const s = freshState();
  s.srs.x = S.newCard('2027-01-01');
  E.recordRecall(s, '2027-01-01', 'x', 'good');
  E.recordRecall(s, '2027-01-02', 'x', 'again');
  assert.equal(s.srs.x.box, 1);
  assert.deepEqual(s.activity['2027-01-01'].recall, { n: 1, good: 1 });
  assert.deepEqual(s.activity['2027-01-02'].recall, { n: 1, good: 0 });
});

test('attendance is a plain count of session days; there is no streak', () => {
  const s = freshState();
  for (const d of ['2027-01-01', '2027-01-03', '2027-01-10']) E.finishSet(s, d, 12);
  E.recordReply(s, '2027-01-08', { id: 'r', best: 0 }, 0); // drills without a finished set do not count
  assert.equal(E.sessionDays(s, '2027-01-10', 14), 3);
  assert.equal(E.sessionDays(s, '2027-01-10', 7), 1);
  assert.deepEqual(E.recentDays(s, '2027-01-03', 3).map((d) => d.on), [true, false, true]);
  assert.equal(E.daysAway(s, '2027-01-10'), 0);
  assert.equal(E.daysAway(s, '2027-01-15'), 5);
  assert.equal(E.daysAway(freshState(), '2027-01-15'), 0);
  for (const name of ['streak', 'bestStreak', 'lastWeek']) assert.equal(E[name], undefined);
});

test('sumActivity adds everything up and counts session days', () => {
  const s = freshState();
  E.finishSet(s, '2027-01-01', 10);
  E.finishSet(s, '2027-01-01', 5.26);
  E.finishSet(s, '2027-01-02', 3);
  E.recordSay(s, '2027-01-03', { id: 'q' }, 1);
  const t = E.sumActivity(s);
  assert.equal(t.days, 2);
  assert.equal(t.sets, 3);
  assert.equal(Math.round(t.min * 10) / 10, 18.3);
  assert.equal(E.sumActivity(s, ['2027-01-02']).sets, 1);
  assert.equal(E.sumActivity(s, ['2030-01-01']).sets, 0);
});

test('missions: a prediction is written before, and the outcome after', () => {
  const s = freshState();
  const m = E.planMission(s, 3, '2027-01-03', { if: 'asked on the spot', then: 'name a time', level: 'easier', fear: 'They get annoyed', odds: 14 });
  assert.deepEqual([m.status, m.level, m.odds, m.fear], ['planned', 'easier', 10, 'They get annoyed']);
  assert.equal(E.openMission(s, 4, '2027-01-04').n, 3);
  assert.equal(E.openMission(s, 3, '2027-01-04'), null, "today's own mission is not an earlier one");
  E.logMission(s, 3, '2027-01-04', { status: 'done', happened: 'no', note: 'fine' });
  assert.deepEqual([s.missions[3].status, s.missions[3].happened, s.missions[3].doneOn], ['done', 'no', '2027-01-04']);
  assert.equal(s.missions[3].fear, 'They get annoyed', 'the prediction is not rewritten');
  assert.equal(E.openMission(s, 9, '2027-01-04'), null);
  assert.equal(E.planMission(s, 4, '2027-01-04', {}).odds, null);
});

test('the plan sentence reads cleanly whatever punctuation the plan ends with', () => {
  assert.equal(E.planSentence({ if: 'someone asks again', then: 'repeat my answer' }), 'If someone asks again, then I will repeat my answer.');
  assert.equal(E.planSentence({ if: 'a yes has grown', then: 'say, "That\'s a different deal. Let me think again."' }), 'If a yes has grown, then I will say, "That\'s a different deal. Let me think again."');
  assert.equal(E.planSentence({ if: 'I get a vague answer.', then: 'ask, "Who decides?"' }), 'If I get a vague answer, then I will ask, "Who decides?"');
  assert.equal(E.planSentence({ if: '', then: 'call them back' }), 'I will call them back.');
  assert.equal(E.planSentence({ if: 'x', then: ' ' }), '');
  assert.equal(E.planSentence(null), '');
});

test('an open mission leaves the home screen after three days, without blame', () => {
  const s = freshState();
  E.planMission(s, 5, '2027-01-05', { odds: 6 });
  assert.equal(E.openMission(s, Infinity, '2027-01-08').n, 5);
  assert.equal(E.openMission(s, Infinity, '2027-01-09'), null);
  const st = E.missionStats(s, '2027-01-09');
  assert.deepEqual([st.open, st.lapsed, st.done], [0, 1, 0]);
  assert.equal(E.missionStats(s, '2027-01-06').open, 1);
});

test('"it didn\'t come up" and "let it go" are their own outcomes', () => {
  const s = freshState();
  E.planMission(s, 2, '2027-01-02', { odds: 5, fear: 'x' });
  E.logMission(s, 2, '2027-01-03', { status: 'none', happened: 'yes' });
  E.logMission(s, 6, '2027-01-07', { status: 'dropped' });
  assert.equal(s.missions[2].happened, null, 'no outcome without an attempt');
  const st = E.missionStats(s, '2027-01-07');
  assert.deepEqual([st.none, st.dropped, st.done], [1, 1, 0]);
  assert.equal(E.predictionStats(s).n, 0);
});

test('after two missions in a row that were not done, the smaller version is offered', () => {
  const s = freshState();
  assert.equal(E.suggestedLevel(s, 2), 'base');
  E.logMission(s, 2, '2027-01-02', { status: 'done', happened: 'no' });
  E.logMission(s, 3, '2027-01-03', { status: 'none' });
  assert.equal(E.suggestedLevel(s, 4, '2027-01-04'), 'base');
  E.logMission(s, 4, '2027-01-04', { status: 'dropped' });
  assert.equal(E.suggestedLevel(s, 5, '2027-01-05'), 'easier');
  E.logMission(s, 5, '2027-01-05', { status: 'done', happened: 'partly' });
  assert.equal(E.suggestedLevel(s, 6, '2027-01-06'), 'base');
  // A mission that is still open and fresh says nothing yet.
  E.planMission(s, 6, '2027-01-06', {});
  E.planMission(s, 7, '2027-01-07', {});
  assert.equal(E.suggestedLevel(s, 8, '2027-01-08'), 'base');
  assert.equal(E.suggestedLevel(s, 8, '2027-01-20'), 'easier', 'two lapsed missions count');
});

test('the prediction log pools missions and prepared conversations', () => {
  const s = freshState();
  E.planMission(s, 2, '2027-01-02', { fear: 'a', odds: 8 });
  E.logMission(s, 2, '2027-01-03', { status: 'done', happened: 'no' });
  E.planMission(s, 3, '2027-01-03', { fear: 'b', odds: 6 });
  E.logMission(s, 3, '2027-01-04', { status: 'done', happened: 'partly' });
  E.planMission(s, 4, '2027-01-04', { fear: 'c' }); // no odds: not a prediction
  E.logMission(s, 4, '2027-01-05', { status: 'done', happened: 'yes' });
  s.log.push({ type: 'debrief', on: '2027-01-06', fear: 'd', odds: 4, happened: 'yes' });
  s.log.push({ type: 'debrief', on: '2027-01-06', happened: 'no' }); // not planned beforehand
  const log = E.predictionLog(s);
  assert.deepEqual(log.map((p) => p.source), ['mission', 'mission', 'conversation']);
  const st = E.predictionStats(s);
  assert.deepEqual([st.n, st.bad, st.partly, st.fine], [3, 1, 1, 1]);
  assert.equal(st.expected, 0.6);
});

test('repCounts counts journal entries by tag, optionally inside a window', () => {
  const s = freshState();
  s.log.push(rep('2027-01-01', 'bought-time'), rep('2027-01-02', 'bought-time'), rep('2027-01-02', 'regret'), { on: '2027-01-02', type: 'note', text: 'x' });
  assert.deepEqual(E.repCounts(s), { 'bought-time': 2, regret: 1 });
  assert.deepEqual(E.repCounts(s, ['2027-01-01']), { 'bought-time': 1 });
  assert.equal(E.repLabel('regret'), 'Quick yes I regretted');
  assert.equal(E.REPS.filter((r) => r.key).length, 1);
  assert.equal(E.REPS.find((r) => r.key).dir, 'down');
});

test('repBlocks compares four weeks with the four before, and only marks changes that beat luck', () => {
  const s = freshState();
  const today = '2027-03-01';
  const get = (id) => E.repBlocks(s, today).find((b) => b.id === id);
  for (let i = 0; i < 4; i++) s.log.push(rep(D.addDays(today, -i), 'bought-time'));
  assert.equal(get('bought-time').now, 4);
  assert.equal(get('bought-time').before, null, 'no comparison without four weeks of history');
  assert.equal(get('bought-time').change, 'same');

  // Counting that began partway through the earlier block is not a fair comparison yet.
  for (let i = 0; i < 2; i++) s.log.push(rep(D.addDays(today, -30 - i), 'bought-time'));
  assert.equal(get('bought-time').before, null, 'the earlier block must be covered from its first day');
  assert.equal(get('bought-time').change, 'same');

  // Counting since the first day of the earlier block.
  s.log.push(rep(D.addDays(today, -55), 'spoke'));
  assert.deepEqual([get('bought-time').before, get('bought-time').now, get('bought-time').change], [2, 4, 'same'], '2 then 4 is within luck');
  for (let i = 0; i < 6; i++) s.log.push(rep(D.addDays(today, -6 - i), 'bought-time'));
  assert.deepEqual([get('bought-time').now, get('bought-time').change], [10, 'up'], '2 then 10 is not');

  for (let i = 0; i < 5; i++) s.log.push(rep(D.addDays(today, -35 - i), 'regret'));
  s.log.push(rep(today, 'regret'));
  assert.deepEqual([get('regret').now, get('regret').before, get('regret').change], [1, 5, 'same'], '5 then 1 could still be luck');
  for (let i = 0; i < 4; i++) s.log.push(rep(D.addDays(today, -45 - i), 'regret'));
  assert.deepEqual([get('regret').before, get('regret').change], [9, 'down']);
  assert.deepEqual([get('asked').before, get('asked').change], [0, 'same']);
  assert.deepEqual([get('spoke').before, get('spoke').now, get('spoke').change], [1, 0, 'same']);
});

test('repBlocks rarely marks a change when nothing changed', () => {
  // Same true rate in both blocks, many simulated months: false marks stay rare.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const today = '2027-06-01';
  for (const perDay of [0.05, 0.2, 0.5]) {
    let marked = 0;
    const runs = 300;
    for (let r = 0; r < runs; r++) {
      const s = freshState();
      for (let d = 0; d < 56; d++) if (rand() < perDay) s.log.push(rep(D.addDays(today, -d), 'asked'));
      s.log.push(rep(D.addDays(today, -55), 'spoke'));
      if (E.repBlocks(s, today).find((b) => b.id === 'asked').change !== 'same') marked += 1;
    }
    assert.ok(marked / runs < 0.08, `rate ${perDay} per day: marked ${marked} of ${runs}`);
  }
});

test('pickItems starts with unseen items, moves to a new item on a missed tactic, and never repeats', () => {
  const pool = [
    { id: 'a', tactic: 't1' },
    { id: 'b', tactic: 't1' },
    { id: 'c', tactic: 't2' },
    { id: 'd', lookalike: 't3' },
  ];
  const s = freshState();
  const all = E.pickItems(pool, s, 10, '2027-01-02', () => 0.5);
  assert.equal(new Set(all.map((i) => i.id)).size, 4);

  // Tally many draws: after missing "a", item "b" (same tactic) should lead.
  E.recordSpot(s, '2027-01-01', { ...pool[0], verdict: 'pressure' }, 'fair');
  E.recordSpot(s, '2027-01-01', { ...pool[2], verdict: 'pressure' }, 'pressure');
  const first = { a: 0, b: 0, c: 0, d: 0 };
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 4000; i++) first[E.pickItems(pool, s, 1, '2027-01-02', rand)[0].id] += 1;
  assert.ok(first.b > first.a * 3, `expected b to lead a clearly: ${JSON.stringify(first)}`);
  assert.ok(first.b > first.d, JSON.stringify(first));
  assert.ok(first.d > first.c, JSON.stringify(first));

  // Items already done today are held back.
  E.recordSpot(s, '2027-01-02', { ...pool[1], verdict: 'pressure' }, 'pressure');
  const again = { a: 0, b: 0, c: 0, d: 0 };
  for (let i = 0; i < 2000; i++) again[E.pickItems(pool, s, 1, '2027-01-02', rand)[0].id] += 1;
  assert.ok(again.b < again.d / 10, JSON.stringify(again));
});

test('shuffled keeps every element and leaves the input alone', () => {
  const input = [1, 2, 3, 4, 5, 6];
  const out = E.shuffled(input, () => 0.3);
  assert.deepEqual(input, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(out.slice().sort(), input);
});

test('scoreRadar splits a check-in into catches and wrong flags, and lists what went wrong', () => {
  const items = [
    { id: 'A01', key: 'fair' },
    { id: 'A02', key: 'pressure' },
    { id: 'A03', key: 'fair' },
    { id: 'A04', key: 'pressure' },
    { id: 'A05', key: 'fair' },
  ];
  const r = E.scoreRadar(items, ['fair', 'pressure', 'pressure', 'fair', undefined]);
  assert.deepEqual([r.hit, r.miss, r.fa, r.cr], [1, 1, 1, 1]);
  assert.deepEqual([r.pressure, r.fair, r.correct, r.total], [2, 2, 2, 4]);
  assert.deepEqual(r.wrong, [
    { id: 'A03', kind: 'fa' },
    { id: 'A04', kind: 'miss' },
  ]);
});

test('a radar change under seven of thirty is treated as noise', () => {
  assert.deepEqual(E.radarChange({ correct: 18 }, { correct: 24 }), { delta: 6, real: false });
  assert.deepEqual(E.radarChange({ correct: 18 }, { correct: 25 }), { delta: 7, real: true });
  assert.deepEqual(E.radarChange({ correct: 25 }, { correct: 18 }), { delta: -7, real: true });
  assert.equal(E.RADAR_NOISE, 7);
  assert.equal(E.RADAR_POOL, 40);
});

test('scoreSpoken keeps the pitch apart from the six prompts', () => {
  const prompts = [{ id: 's1' }, { id: 's2' }, { id: 's7', pitch: true }, { id: 's3' }];
  const r = E.scoreSpoken(prompts, { s1: [true, true, false, false, true], s2: [false, false, false, false, false], s7: [true, true, true, true, false] });
  assert.deepEqual(r, { total: 3, max: 10, pitch: 4, pitchMax: 5 });
  assert.deepEqual(E.scoreSpoken(prompts, {}), { total: 0, max: 0, pitch: null, pitchMax: 0 });
  assert.equal(E.mean([4, 6, null, NaN]), 5);
  assert.equal(E.mean([]), null);
});

test('check-ins are found by day and by part', () => {
  const s = freshState();
  s.assessments.push({ day: 1, on: '2027-01-01', radar: { fa: 2 }, confidence: {} }, { day: 2, on: '2027-01-02', spoken: {} }, { day: 14, on: '2027-01-14', radar: { fa: 1 }, spoken: {}, confidence: {} });
  assert.equal(E.assessmentOf(s, 2).on, '2027-01-02');
  assert.equal(E.assessmentOf(s, 3), null);
  assert.equal(E.latestAssessment(s, 'radar').day, 14);
  assert.equal(E.latestAssessment(s, 'radar', 14).day, 1);
  assert.equal(E.latestAssessment(s, 'spoken', 14).day, 2);
  assert.equal(E.latestAssessment(s, 'then'), null);
});

test('the over-suspicion guard pauses extra radar practice for two weeks after many wrong flags', () => {
  const s = freshState();
  assert.equal(E.suspicionGuard(s, '2027-01-01'), null);
  s.assessments.push({ day: 1, on: '2027-01-01', radar: { hit: 14, miss: 1, fa: 5, cr: 10 } });
  assert.equal(E.suspicionGuard(s, '2027-01-02'), null, 'five of fifteen is the limit, not over it');
  s.assessments.push({ day: 14, on: '2027-01-14', radar: { hit: 15, miss: 0, fa: 6, cr: 9 } });
  const g = E.suspicionGuard(s, '2027-01-20');
  assert.deepEqual([g.day, g.flagged, g.fair, g.left, g.until], [14, 6, 15, 8, '2027-01-28']);
  assert.equal(E.suspicionGuard(s, '2027-01-27').left, 1);
  assert.equal(E.suspicionGuard(s, '2027-01-28'), null);
  s.assessments.push({ day: 28, on: '2027-01-28', radar: { hit: 13, miss: 2, fa: 2, cr: 13 } });
  assert.equal(E.suspicionGuard(s, '2027-01-28'), null, 'a better check-in lifts it');
});

test('weeklyTrend buckets by week, oldest first', () => {
  const s = freshState();
  E.finishSet(s, '2027-01-01', 5);
  E.finishSet(s, '2027-01-09', 5);
  E.finishSet(s, '2027-01-10', 5);
  E.recordSay(s, '2027-01-10', { id: 's' }, 1);
  E.recordReply(s, '2027-01-10', { id: 'r', best: 0 }, 0);
  s.log.push(rep('2027-01-10', 'asked'));
  const t = E.weeklyTrend(s, '2027-01-14', 3);
  assert.deepEqual(t.map((w) => w.end), ['2026-12-31', '2027-01-07', '2027-01-14']);
  assert.deepEqual(t.map((w) => w.days), [0, 1, 2]);
  assert.equal(t[2].spoken, 2);
  assert.equal(t[2].reps, 1);
  assert.equal(t[0].say, null);
});

// ------------------------------------------------------------------- store

test('a new store starts fresh and persists updates', () => {
  const storage = mem();
  const store = createStore(storage);
  assert.equal(store.state.profile.onboarded, false);
  store.update((s) => {
    s.profile.name = 'Sam';
  });
  assert.equal(JSON.parse(storage.getItem(STATE_KEY)).profile.name, 'Sam');
  assert.equal(createStore(storage).state.profile.name, 'Sam');
});

test('subscribers hear about updates and can leave', () => {
  const store = createStore(mem());
  let calls = 0;
  const off = store.subscribe(() => calls++);
  store.update(() => {});
  off();
  store.update(() => {});
  assert.equal(calls, 1);
});

test('a corrupt document is set aside, not destroyed', () => {
  const storage = mem({ [STATE_KEY]: '{not json' });
  const store = createStore(storage);
  assert.equal(store.state.profile.onboarded, false);
  const kept = [...storage._m.keys()].filter((k) => k.includes('.corrupt.'));
  assert.equal(kept.length, 1);
  assert.equal(storage.getItem(kept[0]), '{not json');
});

test('migrate fills in missing parts and keeps what is there', () => {
  const m = migrate({ profile: { name: 'A' }, days: { 1: { doneOn: '2027-01-01' } }, log: 'oops', lastExport: 5 });
  assert.equal(m.profile.name, 'A');
  assert.equal(m.profile.minutes, 20);
  assert.equal(m.settings.theme, 'auto');
  assert.equal(m.days[1].doneOn, '2027-01-01');
  assert.deepEqual(m.log, []);
  assert.deepEqual(m.tactics, {});
  assert.deepEqual(m.assessments, []);
  assert.equal(m.lastExport, null);
  assert.deepEqual(m.lines, { fav: [], own: [] });
  assert.equal(migrate(null).profile.onboarded, false);
  assert.equal(migrate({ profile: {}, lastExport: '2027-01-01' }).lastExport, '2027-01-01');
});

test('export then import restores everything; junk is refused', () => {
  const a = createStore(mem());
  a.update((s) => {
    s.profile.name = 'Sam';
    s.days[1] = { doneOn: '2027-01-01' };
    E.planMission(s, 1, '2027-01-01', { fear: 'x', odds: 3 });
  });
  const text = a.exportText();
  const b = createStore(mem());
  b.importText(text);
  assert.equal(b.state.profile.name, 'Sam');
  assert.equal(b.state.days[1].doneOn, '2027-01-01');
  assert.equal(b.state.missions[1].odds, 3);
  assert.throws(() => b.importText('{"hello":1}'), /not a Decode backup/);
  assert.throws(() => b.importText('nope'));
  assert.equal(b.state.profile.name, 'Sam', 'a failed import changes nothing');
});

test('snapshot is taken once per day', () => {
  const store = createStore(mem());
  assert.equal(store.snapshot('2027-01-01'), false, 'an empty document is not worth a copy');
  store.update((s) => (s.profile.onboarded = true));
  assert.equal(store.snapshot('2027-01-01'), true);
  assert.equal(store.snapshot('2027-01-01'), false);
  assert.equal(store.snapshot('2027-01-02'), true);
  assert.equal(store.readSnapshot().on, '2027-01-02');
});

test('a storage that throws on write reports failure without crashing', () => {
  const storage = mem();
  const store = createStore(storage);
  storage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  assert.equal(store.update((s) => (s.profile.name = 'X')), false);
  assert.ok(store.lastError);
  assert.equal(store.state.profile.name, 'X');
});

// ----------------------------------------------------------------- privacy

test('the app code makes no network calls beyond loading its own files', () => {
  const dir = path.join(ROOT, 'js');
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name.endsWith('.js')) files.push(path.join(d, e.name));
    }
  };
  walk(dir);
  assert.ok(files.length > 15);
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f);
    assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket|EventSource|gtag\(|googletagmanager|google-analytics|new Image\(/i.test(src), `${rel} must not phone home`);
    if (/\bfetch\(/.test(src)) assert.equal(rel, path.join('js', 'content.js'), `${rel} must not call fetch`);
  }
  const content = fs.readFileSync(path.join(dir, 'content.js'), 'utf8');
  assert.ok(!/fetch\(\s*['"`]https?:/.test(content), 'content is loaded from relative paths only');
  const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(page, /Content-Security-Policy/);
  assert.match(page, /default-src 'self'/);
  assert.ok(!/<script[^>]+src=["']https?:/i.test(page), 'no third-party scripts');
});

// --------------------------------------------------- hardening after review

test('an extra look at a card that is not due yet does not move it up', () => {
  let c = S.grade(S.newCard('2027-01-01'), 'good', '2027-01-01');
  assert.deepEqual([c.box, c.due], [1, '2027-01-02']);
  const again = S.grade(c, 'good', '2027-01-01');
  assert.deepEqual([again.box, again.due, again.reps], [1, '2027-01-02', 2], 'same box, same date, one more showing');
  assert.deepEqual([S.grade(c, 'hard', '2027-01-01').box, S.grade(c, 'hard', '2027-01-01').due], [1, '2027-01-02']);
  const missed = S.grade(c, 'again', '2027-01-01');
  assert.deepEqual([missed.box, missed.lapses, missed.due], [1, 1, '2027-01-02'], 'a miss still counts');
  c = S.grade(c, 'good', '2027-01-02');
  assert.deepEqual([c.box, c.due], [2, '2027-01-05'], 'on its due day it climbs as before');
});

test('a day opened and left at its first screen is planned again on a later date', () => {
  const s = freshState();
  s.srs.a = { box: 1, due: '2027-01-01', reps: 1, lapses: 0, last: null };
  E.finishSet(s, '2027-01-04', 5);
  let rec = E.startDay(s, 9, '2027-01-05', 'tech');
  assert.deepEqual([rec.startedOn, rec.away, rec.recall], ['2027-01-05', 0, ['a']]);
  s.profile.arena = 'sales';
  for (const id of ['b', 'c', 'd', 'e']) s.srs[id] = { box: 1, due: '2027-01-10', reps: 1, lapses: 0, last: null };
  rec = E.startDay(s, 9, '2027-01-21', 'sales');
  assert.equal(rec.startedOn, '2027-01-05', 'the first opening date is kept');
  assert.equal(rec.away, 17);
  assert.equal(rec.recall.length, E.RECALL_AFTER_GAP, 'a shorter recall after a gap');
  assert.equal(rec.arena, 'sales');

  // Once the session has moved on, the plan is left alone.
  rec.step = 2;
  rec.sub = 1;
  const kept = [...rec.recall];
  rec = E.startDay(s, 9, '2027-02-20', 'tech');
  assert.deepEqual([rec.step, rec.sub, rec.recall, rec.arena], [2, 1, kept, 'sales']);
  // Reopening on the same date changes nothing either.
  const t = freshState();
  E.startDay(t, 1, '2027-01-01', 'tech').sub = 3;
  assert.equal(E.startDay(t, 1, '2027-01-01', 'tech').sub, 3);
});

test('migrate drops entries the app could not read, and clamps the rest', () => {
  const hostile = JSON.parse(`{
    "profile": { "onboarded": "yes", "name": 42, "minutes": "lots", "reminder": "25:99", "arena": "" },
    "settings": { "theme": "neon", "textSize": "xxl", "haptics": "no" },
    "days": { "3": null, "x": {}, "4": { "startedOn": "soon", "recall": "all", "step": "two", "assess": [] }, "5": { "doneOn": "2027-01-05" }, "__proto__": { "polluted": true } },
    "missions": { "3": null, "4": { "status": "weird", "plannedOn": 7, "then": 12 } },
    "srs": { "a": null, "b": { "box": 99 }, "c": { "box": 2, "due": "2027-01-09", "reps": 3 } },
    "items": { "i1": null, "i2": { "n": "many", "ok": 1 } },
    "activity": { "2027-01-01": null, "yesterday": { "sets": 1 }, "2027-01-02": { "sets": 1 } },
    "assessments": [null, { "day": 1 }, { "day": 1, "on": "2027-01-01", "radar": { "correct": 20 } }],
    "log": [null, { "type": "rep" }, { "on": "2027-01-02", "type": "rep", "tag": "asked" }],
    "prebriefs": [7, { "id": "p1" }],
    "cards": [{ "id": "c1" }, { "id": "c2", "q": "Q", "a": "A" }],
    "lines": { "fav": ["hold-1", 3], "own": [null, { "id": "l1", "text": "Mine" }] },
    "lastExport": 12,
    "constructor": { "prototype": { "polluted": true } }
  }`);
  const s = migrate(hostile);
  assert.equal({}.polluted, undefined);
  assert.deepEqual([s.profile.onboarded, s.profile.name, s.profile.minutes, s.profile.reminder, s.profile.arena], [false, '', 20, '08:00', 'mix']);
  assert.equal(migrate({ profile: { arena: 'astronaut' }, days: { 2: { arena: 'astronaut' }, 3: { arena: 'sales' } } }).profile.arena, 'mix');
  assert.deepEqual(
    Object.values(migrate({ profile: { arena: 'tech' }, days: { 2: { arena: 'astronaut' }, 3: { arena: 'sales' } } }).days).map((d) => d.arena),
    [undefined, 'sales']
  );
  assert.deepEqual([s.settings.theme, s.settings.textSize, s.settings.haptics], ['auto', 'm', true]);
  assert.deepEqual(Object.keys(s.days), ['4', '5']);
  assert.deepEqual([s.days[4].startedOn, s.days[4].recall, s.days[4].step, s.days[4].assess], [undefined, [], 0, undefined]);
  assert.equal(s.days[5].startedOn, '2027-01-05');
  assert.deepEqual(Object.keys(s.missions), ['4']);
  assert.deepEqual([s.missions[4].status, s.missions[4].plannedOn, s.missions[4].then], ['none', undefined, '12']);
  assert.deepEqual(Object.keys(s.srs), ['b', 'c']);
  assert.equal(s.srs.b.box, 6);
  assert.ok(D.isDayKey(s.srs.b.due), 'a card without a date becomes due now');
  assert.deepEqual([s.srs.c.box, s.srs.c.due, s.srs.c.reps], [2, '2027-01-09', 3]);
  assert.deepEqual(s.items, { i2: { n: 0, ok: 1 } });
  assert.deepEqual(Object.keys(s.activity), ['2027-01-02']);
  assert.equal(s.assessments.length, 1);
  assert.equal(s.log.length, 1);
  assert.deepEqual(s.prebriefs, [{ id: 'p1', on: D.dayKey() }], 'an undated plan is kept and dated today');
  assert.deepEqual(s.cards.map((c) => c.id), ['c2']);
  assert.deepEqual(s.lines, { fav: ['hold-1'], own: [{ id: 'l1', text: 'Mine' }] });
  assert.equal(s.lastExport, null);

  // Every screen-level reader survives the cleaned document.
  E.programStatus(s, '2027-01-06');
  E.sumActivity(s);
  E.repBlocks(s, '2027-01-06');
  E.dueRecall(s, '2027-01-06', 99);
  E.missionStats(s);
  E.latestAssessment(s, 'radar');
  E.suspicionGuard(s, '2027-01-06');
  assert.deepEqual(migrate(null).days, {});
  assert.deepEqual(migrate([1, 2]).log, []);
});

test('a half-written mission plan survives a reload, and a broken one is cleaned', () => {
  const kept = migrate({ days: { 3: { startedOn: '2027-01-03', plan: { if: 'my boss asks', then: 'I pause', fear: 'She sighs.', odds: 6, level: 'easier' } } } });
  assert.deepEqual(kept.days[3].plan, { if: 'my boss asks', then: 'I pause', fear: 'She sighs.', odds: 6, level: 'easier' });
  const odd = migrate({ days: { 3: { plan: { if: 7, fear: ['x'], odds: 99, level: 'huge' } }, 4: { plan: 'soon' } } });
  assert.deepEqual(odd.days[3].plan, { odds: 10, level: null });
  assert.equal(odd.days[4].plan, undefined);
});

test('an unreadable document falls back to the daily copy, which is not overwritten by an empty one', () => {
  const storage = mem();
  const first = createStore(storage);
  first.update((s) => {
    s.profile.onboarded = true;
    s.profile.name = 'Sam';
  });
  assert.equal(first.snapshot('2027-01-01'), true);
  storage.setItem(STATE_KEY, '{ not json');
  const second = createStore(storage);
  assert.equal(second.recoveredFrom, '2027-01-01');
  assert.equal(second.state.profile.name, 'Sam');
  assert.equal(second.snapshot('2027-01-02'), false, 'no new copy until the recovered data has been saved');
  second.update(() => {});
  assert.equal(JSON.parse(storage.getItem(STATE_KEY)).profile.name, 'Sam');
  assert.equal(second.snapshot('2027-01-02'), true);

  // With no copy to fall back on, the app starts empty and keeps the broken text aside.
  const bare = mem({ [STATE_KEY]: '{ not json' });
  const third = createStore(bare);
  assert.equal(third.recoveredFrom, null);
  assert.equal(third.state.profile.onboarded, false);
  assert.ok([...bare._m.keys()].some((k) => k.startsWith(`${STATE_KEY}.corrupt.`)));
  assert.equal(third.snapshot('2027-01-02'), false);
});

test('erasing everything also removes the daily copy', () => {
  const storage = mem();
  const store = createStore(storage);
  store.update((s) => {
    s.profile.onboarded = true;
    s.log.push({ id: 'n1', on: '2027-01-01', type: 'note', text: 'private' });
  });
  store.snapshot('2027-01-01');
  assert.ok(store.readSnapshot());
  store.reset();
  assert.equal(store.readSnapshot(), null);
  assert.ok(!JSON.stringify([...storage._m.values()]).includes('private'));
});

test('reload picks up what another tab saved', () => {
  const storage = mem();
  const a = createStore(storage);
  const b = createStore(storage);
  a.update((s) => (s.profile.name = 'From A'));
  let told = 0;
  b.subscribe(() => (told += 1));
  b.reload();
  assert.equal(b.state.profile.name, 'From A');
  assert.equal(told, 1);
});

test('importText rejects a file that is not JSON with a plain message', () => {
  const store = createStore(mem());
  assert.throws(() => store.importText('<html>'), /not a Decode backup/);
});
