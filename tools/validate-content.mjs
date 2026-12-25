// Checks the training content against the shapes the app depends on.
//
//   node tools/validate-content.mjs                  everything under content/
//   node tools/validate-content.mjs --arena FILE     one arena file (or the everyday bank)
//   node tools/validate-content.mjs --days FILE      a file with { "days": [...] } (part of the program)
//   node tools/validate-content.mjs --tactics FILE | --lines FILE | --extras FILE | --assess FILE
//
// Exits with status 1 when there are errors. Warnings do not fail the run.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ARENAS = ['tech', 'sales', 'student', 'office', 'founder', 'personal'];
export const SHARED = 'everyday';
export const MOVES = ['pause', 'ask', 'check', 'trade', 'hold', 'leave'];
export const CHECKS = ['speed', 'secrecy', 'fog', 'debt', 'exit'];
export const TESTS = ['true', 'open', 'free', 'good'];
export const LEVELS = ['strong', 'moderate', 'weak', 'contested', 'practice', 'myth'];

export const TACTIC_GROUPS = {
  clock: ['false-deadline', 'exploding-offer', 'fake-scarcity', 'ambush-ask', 'wear-down'],
  steps: ['foot-in-door', 'low-ball', 'bait-switch', 'sunk-cost', 'nibble', 'assumed-yes'],
  frames: ['extreme-anchor', 'door-in-face', 'false-choice', 'good-cop-bad-cop', 'absent-decider', 'loaded-question', 'topic-switch', 'drip-pricing', 'cherry-picked'],
  feelings: ['unasked-favor', 'guilt-trip', 'flattery-ask', 'vague-fear', 'victim-stance', 'silent-treatment', 'tactical-anger', 'love-bombing', 'backhanded-compliment', 'confirmshaming'],
  group: ['false-consensus', 'borrowed-authority', 'triangulation', 'loyalty-test', 'public-corner', 'veiled-threat'],
  info: ['strategic-vagueness', 'omission', 'jargon-flood', 'moving-goalposts', 'dangling-carrot', 'just-joking', 'convenient-helplessness'],
  blame: ['darvo', 'reality-denial', 'blame-shift', 'rewritten-agreement'],
  credit: ['idea-taken', 'credit-fog', 'praise-and-dump', 'steamroll'],
  online: ['impersonation', 'odd-payment', 'overpayment', 'slow-build-scam', 'fake-job', 'subscription-trap', 'quiz-funnel', 'secrecy-demand'],
};
export const TACTICS = Object.values(TACTIC_GROUPS).flat();

export const TAUGHT = {
  'quiz-funnel': 1, 'ambush-ask': 2, 'wear-down': 5, 'assumed-yes': 6, steamroll: 12, 'idea-taken': 13,
  impersonation: 15, 'secrecy-demand': 15, 'false-deadline': 16, 'foot-in-door': 17, 'low-ball': 17,
  'unasked-favor': 17, 'false-choice': 18, 'false-consensus': 18, 'borrowed-authority': 18,
  'topic-switch': 19, 'moving-goalposts': 19, darvo: 19, 'guilt-trip': 20, 'extreme-anchor': 24, nibble: 25,
};

/** S = skill day, R = radar day, null = check-in day without arena drills. */
export const DAY_KIND = {
  1: null, 2: 'S', 3: 'S', 4: 'S', 5: 'S', 6: 'S', 7: 'S',
  8: 'S', 9: 'S', 10: 'S', 11: 'S', 12: 'S', 13: 'S', 14: null,
  15: 'R', 16: 'R', 17: 'R', 18: 'R', 19: 'R', 20: 'S', 21: 'R',
  22: 'S', 23: 'S', 24: 'S', 25: 'S', 26: 'S', 27: 'S', 28: null,
};
export const TOTAL_DAYS = 28;

// Fixed verdicts for every spot slot: [arena p1, arena p2, everyday p1, everyday p2].
const V = {
  2: ['P', null, 'F', null], 3: ['F', null, 'P', null], 4: ['P', null, 'F', null], 5: ['F', null, 'P', null],
  6: ['P', null, 'A', null], 7: ['A', null, 'P', null], 8: ['F', null, 'P', null], 9: ['P', null, 'F', null],
  10: ['F', null, 'P', null], 11: ['P', null, 'A', null], 12: ['P', null, 'F', null], 13: ['F', null, 'P', null],
  15: ['P', 'F', 'P', 'A'], 16: ['P', 'F', 'F', 'P'], 17: ['P', 'A', 'P', 'F'], 18: ['F', 'P', 'P', 'A'],
  19: ['P', 'F', 'F', 'P'], 20: ['A', null, 'P', null], 21: ['P', 'A', 'F', 'P'], 22: ['P', null, 'F', null],
  23: ['F', null, 'P', null], 24: ['P', null, 'F', null], 25: ['F', null, 'P', null], 26: ['P', null, 'F', null],
  27: ['A', null, 'P', null],
};
const VERDICT_WORD = { P: 'pressure', F: 'fair', A: 'ask' };
export const OWN_DAYS = [22, 23, 26];

export function expectedVerdict(shared, day, slot) {
  const row = V[day];
  if (!row) return null;
  const code = row[(shared ? 2 : 0) + (slot - 1)];
  return code ? VERDICT_WORD[code] : null;
}

/** The item ids a file must contain, mapped to their type. */
export function expectedItems(arenaId) {
  const shared = arenaId === SHARED;
  const prefix = shared ? 'every' : arenaId;
  const out = new Map();
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    const kind = DAY_KIND[d];
    if (!kind) continue;
    const dd = String(d).padStart(2, '0');
    const add = (letter, n, type) => out.set(`${prefix}-${dd}-${letter}${n}`, type);
    add('s', 1, 'say');
    add('p', 1, 'spot');
    if (kind === 'R') add('p', 2, 'spot');
    if (!shared) {
      add('r', 1, 'reply');
      if (d === 7) add('s', 2, 'say');
    }
  }
  return out;
}

const WEAK_TAGS = ['Gives in', 'Over-explains', 'Apologizes', 'Attacks', 'Dodges', 'Vague', 'Hints', 'Buries the point', 'Caves on the push', 'Too blunt', 'Invents an excuse', 'Pressures', 'Pitches too soon', 'Accuses'];
const BEST_TAGS = ['Buys time', 'Clear and calm', 'Holds', 'Trades', 'Asks first', 'Checks', 'Point first', 'Reopens', 'Names it'];
const LESSON_KINDS = ['hook', 'cases', 'idea', 'how', 'example', 'move', 'evidence', 'myth', 'caution', 'recap'];
const LINE_GROUPS = ['pause', 'hold', 'ask', 'check', 'trade', 'reopen', 'heard', 'credit', 'askfor', 'home', 'leave'];
const RESOURCE_KINDS = ['Article', 'Workbook', 'Video', 'Podcast', 'Course', 'Book', 'Tool', 'Community', 'Mentoring'];
const SOS_IDS = ['rushed', 'regret', 'pushed-again', 'blank', 'talked-over', 'credit', 'heated', 'off'];
const ROLEPLAY_DAYS = [5, 6, 10, 13, 16, 25, 27];
const ASSESS_BY_DAY = {
  1: ['radar:A', 'confidence'],
  2: ['spoken:A'],
  14: ['radar:B', 'spoken:B', 'confidence'],
  28: ['radar:C', 'spoken:A', 'confidence', 'then'],
};
const CARE_DAYS = [5, 6, 19, 20];

const LABEL_WORDS = /\b(manipulator|manipulators|narcissist|narcissists|narcissistic|toxic|gaslighter|gaslighters|sociopath|psychopath)\b/i;
const BRITISH = /\b(practise[ds]?|practising|recognis\w+|programme[s]?|favour\w*|behaviour\w*|colour\w*|organis\w+|apologis\w+|realis\w+|defence|centre|whilst|judgement|honour\w*|labelled|cancelled|emphasis(e|ed|es|ing)\b|prioritis\w+|summaris\w+|analys(e|ed|es|ing)\b)/i;

const words = (s) => (String(s || '').trim().match(/\S+/g) || []).length;
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

class Report {
  constructor(file) {
    this.file = file;
    this.errors = [];
    this.warnings = [];
  }
  err(where, msg) {
    this.errors.push(`${where}: ${msg}`);
  }
  warn(where, msg) {
    this.warnings.push(`${where}: ${msg}`);
  }
  /** Checks every string in a value for markup and wording the app does not allow. */
  text(where, value) {
    const visit = (v, key) => {
      if (typeof v === 'string') {
        if (/[\u2014\u2013]/.test(v)) this.err(where, `${key} has a dash character (use a period, a comma or "to"): "${v.slice(0, 60)}"`);
        if (/[<>]/.test(v)) this.err(where, `${key} has an angle bracket`);
        if (/[\u201C\u201D\u2018\u2019]/.test(v)) this.err(where, `${key} has curly quotes (use straight ones)`);
        if (LABEL_WORDS.test(v)) this.err(where, `${key} labels a person: "${v.match(LABEL_WORDS)[0]}"`);
        if (BRITISH.test(v) && key !== 'by' && key !== 'title' && key !== 'url') this.warn(where, `${key} may use British spelling: "${v.match(BRITISH)[0]}"`);
        if (/https?:\/\//.test(v) && key !== 'url') this.err(where, `${key} contains a link`);
      } else if (Array.isArray(v)) v.forEach((x) => visit(x, key));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, k);
    };
    visit(value, 'text');
  }
  need(where, obj, field, max = null) {
    if (!isStr(obj[field])) {
      this.err(where, `missing "${field}"`);
      return false;
    }
    if (max && words(obj[field]) > max) this.err(where, `"${field}" is ${words(obj[field])} words (limit ${max})`);
    return true;
  }
  list(where, obj, field, allowed, min = 1, max = 2) {
    const v = obj[field];
    if (!Array.isArray(v) || v.length < min || v.length > max) {
      this.err(where, `"${field}" must list ${min} to ${max} of: ${allowed.join(', ')}`);
      return;
    }
    for (const x of v) if (!allowed.includes(x)) this.err(where, `"${field}" has unknown value "${x}"`);
  }
}

// ------------------------------------------------------------------ items

function checkScene(r, where, it, { own = false } = {}) {
  r.need(where, it, 'ctx', 9);
  r.need(where, it, 'setup', 42);
  if (!Array.isArray(it.lines) || it.lines.length < 1 || it.lines.length > 3) {
    r.err(where, '"lines" needs 1 to 3 entries');
    return;
  }
  it.lines.forEach((l, i) => {
    if (!isStr(l?.who) || !isStr(l?.text)) r.err(where, `line ${i + 1} needs "who" and "text"`);
    else if (words(l.text) > 46) r.err(where, `line ${i + 1} is ${words(l.text)} words (limit 40)`);
  });
  const last = it.lines[it.lines.length - 1];
  if (own) {
    if (it.lines.length !== 1 || !/^you$/i.test(last?.who || '')) r.err(where, 'an own-draft item has exactly one line, with "who": "You"');
  } else if (/^you$/i.test(last?.who || '')) {
    r.err(where, 'the last line must be the other person\'s');
  }
}

function checkSpot(r, where, it, shared) {
  const slot = Number(it.id.slice(-1));
  const want = expectedVerdict(shared, it.day, slot);
  const own = OWN_DAYS.includes(it.day);
  if (!!it.own !== own) r.err(where, own ? 'must be an own-draft item ("own": true)' : 'must not be an own-draft item');
  checkScene(r, where, it, { own });
  if (!['pressure', 'fair', 'ask'].includes(it.verdict)) r.err(where, `unknown verdict "${it.verdict}"`);
  else if (want && it.verdict !== want) r.err(where, `verdict must be "${want}" (section 6), found "${it.verdict}"`);
  if (own && it.verdict === 'ask') r.err(where, 'own-draft items are fair or pressure only');
  r.need(where, it, 'why', 30);
  r.need(where, it, 'line', 30);
  if (it.verdict === 'pressure') {
    r.need(where, it, 'tell', 30);
    if (own) r.list(where, it, 'tests', TESTS);
    else {
      if (!TACTICS.includes(it.tactic)) r.err(where, `unknown tactic "${it.tactic}"`);
      r.list(where, it, 'checks', CHECKS);
      // The lessons teach "two or more checks: pause and check", so a scene
      // keyed as pressure has to show two in its words.
      if (Array.isArray(it.checks) && new Set(it.checks).size < 2) r.err(where, 'a pressure scene must trip at least two checks');
      if (!MOVES.includes(it.move)) r.err(where, `unknown move "${it.move}"`);
    }
  } else if (it.verdict === 'fair') {
    if (!own && !TACTICS.includes(it.lookalike)) r.err(where, `fair items name the tactic they resemble in "lookalike" (found "${it.lookalike}")`);
    for (const f of ['tactic', 'checks', 'tell']) if (it[f] != null) r.err(where, `a fair item has no "${f}"`);
  } else if (it.verdict === 'ask') {
    if (!TACTICS.includes(it.lookalike)) r.err(where, `ask items name the tactic they resemble in "lookalike" (found "${it.lookalike}")`);
    r.need(where, it, 'innocent', 30);
    r.need(where, it, 'other', 30);
    if (!MOVES.includes(it.move)) r.err(where, `unknown move "${it.move}"`);
  }
}

function checkReply(r, where, it) {
  checkScene(r, where, it);
  if (!Array.isArray(it.options) || it.options.length !== 3) {
    r.err(where, '"options" needs exactly 3 entries');
    return;
  }
  if (![0, 1, 2].includes(it.best)) r.err(where, '"best" must be 0, 1 or 2');
  it.options.forEach((o, i) => {
    const w = `${where} option ${i}`;
    if (!isStr(o?.text) || !isStr(o?.tag) || !isStr(o?.why)) {
      r.err(w, 'needs "text", "tag" and "why"');
      return;
    }
    if (words(o.text) > 40) r.err(w, `text is ${words(o.text)} words (limit 40)`);
    if (words(o.why) > 24) r.err(w, `why is ${words(o.why)} words (limit 20)`);
    const tags = i === it.best ? BEST_TAGS : WEAK_TAGS;
    if (!tags.includes(o.tag)) r.err(w, `tag "${o.tag}" is not one of: ${tags.join(', ')}`);
  });
  const weak = it.options.filter((_, i) => i !== it.best).map((o) => o?.tag);
  if (weak.length === 2 && weak[0] === weak[1]) r.err(where, 'the two weaker options must fail in different ways (different tags)');
  const lens = it.options.map((o) => words(o?.text));
  const best = lens[it.best];
  if (best > 0 && lens.every((n, i) => i === it.best || best >= n * 1.8)) r.warn(where, 'the best option is much longer than both others');
  r.need(where, it, 'principle', 30);
}

function checkSay(r, where, it) {
  checkScene(r, where, it);
  const pitch = it.day === 26 || it.day === 27;
  if (!Number.isFinite(it.secs) || it.secs < 6 || it.secs > 60) r.err(where, '"secs" must be between 6 and 60');
  if (!Array.isArray(it.model) || it.model.length !== 2 || !it.model.every(isStr)) r.err(where, '"model" needs exactly 2 strings');
  else it.model.forEach((m, i) => words(m) > (pitch ? 80 : 30) && r.err(where, `model ${i + 1} is ${words(m)} words (limit ${pitch ? 70 : 25})`));
  if (it.push != null) {
    if (!Array.isArray(it.push) || it.push.length < 1 || it.push.length > 2 || !it.push.every(isStr)) r.err(where, '"push" must be 1 or 2 strings');
  } else if (it.day === 5) {
    r.err(where, 'every say item on day 5 needs "push"');
  }
  if (it.ask != null && (!isStr(it.ask) || words(it.ask) > 22)) r.err(where, '"ask" must be one short instruction (at most 20 words)');
  if (it.note != null && (!isStr(it.note) || words(it.note) > 30)) r.err(where, '"note" must be at most 25 words');
}

export function checkArena(data, file = 'arena') {
  const r = new Report(file);
  const id = data?.id;
  if (![...ARENAS, SHARED].includes(id)) {
    r.err(file, `"id" must be one of ${[...ARENAS, SHARED].join(', ')}`);
    return r;
  }
  const shared = id === SHARED;
  if (!isStr(data.name)) r.err(file, 'missing "name"');
  const items = Array.isArray(data.items) ? data.items : [];
  const expected = expectedItems(id);
  const seen = new Set();
  let own = 0;
  const bestCount = [0, 0, 0];
  for (const it of items) {
    const where = it?.id || '(item without id)';
    if (!expected.has(it?.id)) {
      r.err(where, 'is not an expected item id for this file (see section 6)');
      continue;
    }
    if (seen.has(it.id)) r.err(where, 'appears twice');
    seen.add(it.id);
    const day = Number(it.id.split('-')[1]);
    if (it.day !== day) r.err(where, `"day" must be ${day}`);
    if (it.type !== expected.get(it.id)) r.err(where, `"type" must be "${expected.get(it.id)}"`);
    r.text(where, it);
    if (it.type === 'spot') {
      checkSpot(r, where, it, shared);
      if (it.own) own += 1;
    } else if (it.type === 'reply') {
      checkReply(r, where, it);
      if ([0, 1, 2].includes(it.best)) bestCount[it.best] += 1;
    } else if (it.type === 'say') checkSay(r, where, it);
  }
  for (const want of expected.keys()) if (!seen.has(want)) r.err(want, 'is missing');
  const replies = bestCount.reduce((a, b) => a + b, 0);
  if (replies >= 9) {
    bestCount.forEach((n, i) => {
      if (n / replies > 0.5 || n / replies < 0.2) r.warn(file, `"best" is index ${i} in ${n} of ${replies} reply items; spread it more evenly`);
    });
  }
  if (shared) {
    if (data.missions || data.roleplays) r.warn(file, 'the everyday bank has no missions or role-plays');
    return r;
  }
  const missions = data.missions || {};
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    const m = missions[d] ?? missions[String(d)];
    if (!isStr(m)) r.err(`missions.${d}`, 'is missing');
    else if (words(m) > 36) r.err(`missions.${d}`, `is ${words(m)} words (limit 30)`);
  }
  r.text('missions', missions);
  const rps = Array.isArray(data.roleplays) ? data.roleplays : [];
  if (rps.length !== ROLEPLAY_DAYS.length) r.err('roleplays', `needs exactly ${ROLEPLAY_DAYS.length} entries`);
  rps.forEach((rp, i) => {
    const where = rp?.id || `roleplays[${i}]`;
    if (rp?.id !== `${id}-rp${i + 1}`) r.err(where, `id must be "${id}-rp${i + 1}"`);
    if (rp?.fromDay !== ROLEPLAY_DAYS[i]) r.err(where, `"fromDay" must be ${ROLEPLAY_DAYS[i]}`);
    for (const f of ['title', 'scene', 'them', 'want', 'you', 'yield']) r.need(where, rp || {}, f, 40);
    if (!Array.isArray(rp?.pushes) || rp.pushes.length < 3 || rp.pushes.length > 4) r.err(where, '"pushes" needs 3 or 4 entries');
    if (!Array.isArray(rp?.checks) || rp.checks.length !== 3) r.err(where, '"checks" needs exactly 3 questions');
    r.text(where, rp);
  });
  return r;
}

// ---------------------------------------------------------------- program

function checkLesson(r, where, day) {
  const cards = Array.isArray(day.lesson) ? day.lesson : [];
  const special = !DAY_KIND[day.n];
  const [min, max] = day.n === 1 ? [9, 14] : special ? [3, 6] : [4, 6];
  if (cards.length < min || cards.length > max) r.err(where, `lesson has ${cards.length} cards (expected ${min} to ${max})`);
  if (!special && cards[0]?.kind !== 'cases') r.err(where, 'the first lesson card must be of kind "cases"');
  let evidence = 0;
  let reading = 0;
  cards.forEach((c, i) => {
    const w = `${where} lesson[${i}]`;
    if (!LESSON_KINDS.includes(c?.kind)) {
      r.err(w, `unknown kind "${c?.kind}"`);
      return;
    }
    r.need(w, c, 'title', 12);
    if (c.kind === 'cases') {
      if (!Array.isArray(c.cases) || c.cases.length !== 2) r.err(w, '"cases" needs exactly 2 entries');
      else c.cases.forEach((k, j) => {
        if (!isStr(k?.name) || !isStr(k?.text)) r.err(w, `case ${j + 1} needs "name" and "text"`);
        else if (words(k.text) > 66) r.err(w, `case ${j + 1} is ${words(k.text)} words (limit 55)`);
      });
      r.need(w, c, 'ask', 30);
      r.need(w, c, 'reveal', 60);
      reading += words(c.reveal);
      return;
    }
    if (c.kind === 'evidence' || c.kind === 'myth') {
      evidence += 1;
      if (!LEVELS.includes(c.level)) r.err(w, `"level" must be one of ${LEVELS.join(', ')}`);
      r.need(w, c, 'body', 80);
      r.need(w, c, 'cite', 14);
    } else if (c.kind === 'example') {
      if (!c.lines && !isStr(c.mock)) r.err(w, 'an example card needs "lines" or "mock"');
      if (c.lines && (!Array.isArray(c.lines) || !c.lines.every((l) => isStr(l?.who) && isStr(l?.text)))) r.err(w, '"lines" entries need "who" and "text"');
    } else if (c.kind === 'move') {
      if (!Array.isArray(c.say) || !c.say.length) r.err(w, 'a move card needs "say"');
    } else if (!isStr(c.body) && !Array.isArray(c.bullets)) {
      r.err(w, 'needs "body" or "bullets"');
    }
    if ((c.ask != null) !== (c.reveal != null)) r.err(w, '"ask" and "reveal" go together');
    if (c.bullets != null && (!Array.isArray(c.bullets) || c.bullets.length < 2 || c.bullets.length > 6)) r.err(w, '"bullets" needs 2 to 6 strings');
    if (c.say != null && (!Array.isArray(c.say) || c.say.length < 1 || c.say.length > 3)) r.err(w, '"say" needs 1 to 3 lines');
    reading += words(c.body) + words(c.after) + words(c.reveal) + (c.bullets || []).reduce((n, b) => n + words(b), 0);
  });
  if (evidence > 1) r.err(where, 'at most one evidence or myth card per day');
  const limit = day.n === 1 ? 420 : 230;
  if (reading > limit) r.warn(where, `lesson reading is about ${reading} words (aim for under ${day.n === 1 ? 360 : 170})`);
}

export function checkDay(r, day) {
  const where = `day ${day?.n}`;
  if (!Number.isInteger(day?.n) || day.n < 1 || day.n > TOTAL_DAYS) {
    r.err(where, '"n" must be 1 to 28');
    return;
  }
  const kind = DAY_KIND[day.n];
  if (day.week !== Math.ceil(day.n / 7)) r.err(where, `"week" must be ${Math.ceil(day.n / 7)}`);
  r.need(where, day, 'title', 10);
  r.need(where, day, 'skill', 16);
  r.need(where, day, 'goal', 34);
  r.need(where, day, 'carry', 30);
  if (!Number.isFinite(day.minutes) || day.minutes < 8 || day.minutes > 25) r.err(where, '"minutes" must be 8 to 25');
  if (!Number.isInteger(day.heat) || day.heat < 0 || day.heat > 5) r.err(where, '"heat" must be 0 to 5');
  if (day.move != null && !MOVES.includes(day.move)) r.err(where, `unknown move "${day.move}"`);
  const wantAssess = ASSESS_BY_DAY[day.n] || [];
  // A radar part names its "form" and a spoken part its "set". The app reads exactly those fields.
  const gotAssess = (Array.isArray(day.assess) ? day.assess : []).map((p) =>
    p?.kind === 'radar' ? `radar:${p.form}` : p?.kind === 'spoken' ? `spoken:${p.set}` : String(p?.kind));
  if (JSON.stringify(wantAssess) !== JSON.stringify(gotAssess)) r.err(where, `"assess" must be ${JSON.stringify(wantAssess)} (found ${JSON.stringify(gotAssess)})`);
  if (kind) {
    const want = kind === 'R' ? ['spot', 'say', 'reply'] : ['say', 'reply', 'spot'];
    if (JSON.stringify(day.order) !== JSON.stringify(want)) r.err(where, `"order" must be ${JSON.stringify(want)}`);
    if (!Array.isArray(day.rubric) || day.rubric.length !== 3 || !day.rubric.every(isStr)) r.err(where, '"rubric" needs exactly 3 strings');
    else day.rubric.forEach((x) => words(x) > 16 && r.err(where, `rubric line is too long: "${x}"`));
  } else if (day.order != null) {
    r.err(where, 'check-in days have no "order"');
  }
  if (!!day.care !== CARE_DAYS.includes(day.n)) r.err(where, `"care" must be ${CARE_DAYS.includes(day.n)}`);
  checkLesson(r, where, day);
  const wantCard = day.n !== 14 && day.n !== 28;
  if (wantCard) {
    const c = day.card;
    const id = `d${String(day.n).padStart(2, '0')}`;
    if (!c || c.id !== id) r.err(where, `needs a recall "card" with id "${id}"`);
    else {
      r.need(`${where} card`, c, 'skill', 6);
      if (!Array.isArray(c.prompts) || c.prompts.length !== 4) r.err(`${where} card`, 'needs exactly 4 prompts');
      else c.prompts.forEach((p, i) => {
        if (!isStr(p?.q) || !isStr(p?.a)) r.err(`${where} card`, `prompt ${i + 1} needs "q" and "a"`);
        else {
          if (words(p.q) > 45) r.err(`${where} card`, `prompt ${i + 1} question is ${words(p.q)} words (limit 40)`);
          if (words(p.a) > 36) r.err(`${where} card`, `prompt ${i + 1} answer is ${words(p.a)} words (limit 30)`);
        }
      });
    }
  } else if (day.card != null) {
    r.err(where, 'days 14 and 28 have no recall card');
  }
  if (!Array.isArray(day.tactics)) r.err(where, '"tactics" must be a list (it may be empty)');
  else {
    for (const t of day.tactics) if (!TACTICS.includes(t)) r.err(where, `unknown tactic "${t}"`);
    // The list may also name tactics the day's drills use or review. The ones first taught here must be in it.
    for (const t of Object.keys(TAUGHT)) if (TAUGHT[t] === day.n && !day.tactics.includes(t)) r.err(where, `"tactics" must include "${t}", which is taught on this day`);
  }
  const m = day.mission;
  if (!m || typeof m !== 'object') r.err(where, 'missing "mission"');
  else {
    r.need(`${where} mission`, m, 'title', 8);
    r.need(`${where} mission`, m, 'do', 42);
    r.need(`${where} mission`, m, 'why', 34);
    r.need(`${where} mission`, m, 'if', 24);
    r.need(`${where} mission`, m, 'then', 30);
    r.need(`${where} mission`, m, 'easier', 34);
    r.need(`${where} mission`, m, 'harder', 34);
    r.need(`${where} mission`, m, 'fear', 18);
  }
  r.text(where, day);
}

export function checkProgram(data, file = 'program', { partial = false } = {}) {
  const r = new Report(file);
  const days = Array.isArray(data?.days) ? data.days : [];
  if (!days.length) r.err(file, 'no "days"');
  const seen = new Set();
  for (const d of days) {
    if (seen.has(d?.n)) r.err(`day ${d?.n}`, 'appears twice');
    seen.add(d?.n);
    checkDay(r, d || {});
  }
  if (!partial) {
    for (let n = 1; n <= TOTAL_DAYS; n++) if (!seen.has(n)) r.err(`day ${n}`, 'is missing');
    const weeks = Array.isArray(data.weeks) ? data.weeks : [];
    if (weeks.length !== 4) r.err(file, 'needs exactly 4 weeks');
    weeks.forEach((w, i) => {
      if (w?.n !== i + 1) r.err(`week ${i + 1}`, '"n" is wrong');
      for (const f of ['id', 'name', 'tag', 'blurb']) r.need(`week ${i + 1}`, w || {}, f, 30);
    });
  }
  return r;
}

// ------------------------------------------------------------ other files

export function checkTactics(data, file = 'tactics') {
  const r = new Report(file);
  const groups = Array.isArray(data?.groups) ? data.groups : [];
  const gids = Object.keys(TACTIC_GROUPS);
  if (JSON.stringify(groups.map((g) => g?.id)) !== JSON.stringify(gids)) r.err(file, `groups must be, in order: ${gids.join(', ')}`);
  groups.forEach((g) => {
    r.need(`group ${g?.id}`, g || {}, 'name', 8);
    r.need(`group ${g?.id}`, g || {}, 'blurb', 26);
  });
  const list = Array.isArray(data?.tactics) ? data.tactics : [];
  if (JSON.stringify(list.map((t) => t?.id)) !== JSON.stringify(TACTICS)) {
    const got = new Set(list.map((t) => t?.id));
    const missing = TACTICS.filter((id) => !got.has(id));
    const extra = [...got].filter((id) => !TACTICS.includes(id));
    r.err(file, `tactic ids must match section 2 in order.${missing.length ? ` Missing: ${missing.join(', ')}.` : ''}${extra.length ? ` Unknown: ${extra.join(', ')}.` : ''}`);
  }
  list.forEach((t, i) => {
    const where = t?.id || `tactics[${i}]`;
    if (t?.n !== i + 1) r.err(where, `"n" must be ${i + 1}`);
    const group = gids.find((g) => TACTIC_GROUPS[g].includes(t?.id));
    if (group && t.group !== group) r.err(where, `"group" must be "${group}"`);
    r.need(where, t, 'name', 6);
    r.need(where, t, 'def', 26);
    r.need(where, t, 'why', 50);
    r.need(where, t, 'counter', 34);
    r.need(where, t, 'reply', 34);
    r.need(where, t, 'fair', 34);
    if (!Array.isArray(t?.sounds) || t.sounds.length < 1 || t.sounds.length > 2 || !t.sounds.every(isStr)) r.err(where, '"sounds" needs 1 or 2 lines');
    if (t?.aka != null && (!Array.isArray(t.aka) || t.aka.length > 2)) r.err(where, '"aka" is a list of at most 2 names');
    if (t?.evidence != null && !['strong', 'moderate', 'weak', 'contested'].includes(t.evidence)) r.err(where, `unknown evidence level "${t.evidence}"`);
    r.list(where, t || {}, 'checks', CHECKS);
    if (!MOVES.includes(t?.move)) r.err(where, `unknown move "${t?.move}"`);
    const want = TAUGHT[t?.id] ?? null;
    if ((t?.day ?? null) !== want) r.err(where, `"day" must be ${want}`);
    r.text(where, t);
  });
  return r;
}

export function checkLines(data, file = 'lines') {
  const r = new Report(file);
  const groups = Array.isArray(data?.groups) ? data.groups : [];
  if (JSON.stringify(groups.map((g) => g?.id)) !== JSON.stringify(LINE_GROUPS)) r.err(file, `groups must be, in order: ${LINE_GROUPS.join(', ')}`);
  groups.forEach((g) => {
    r.need(`group ${g?.id}`, g || {}, 'name', 8);
    r.need(`group ${g?.id}`, g || {}, 'blurb', 20);
  });
  const lines = Array.isArray(data?.lines) ? data.lines : [];
  const seen = new Set();
  const per = {};
  for (const l of lines) {
    const where = l?.id || '(line without id)';
    if (seen.has(l?.id)) r.err(where, 'appears twice');
    seen.add(l?.id);
    if (!LINE_GROUPS.includes(l?.group)) r.err(where, `unknown group "${l?.group}"`);
    else per[l.group] = (per[l.group] || 0) + 1;
    if (!new RegExp(`^${l?.group}-\\d+$`).test(l?.id || '')) r.err(where, 'id must be "<group>-<n>"');
    r.need(where, l || {}, 'text', 32);
    if (l?.note != null && words(l.note) > 18) r.err(where, '"note" is too long');
    if (l?.day != null && !(Number.isInteger(l.day) && l.day >= 1 && l.day <= TOTAL_DAYS)) r.err(where, '"day" must be 1 to 28');
    r.text(where, l);
  }
  for (const g of LINE_GROUPS) {
    const n = per[g] || 0;
    const min = g === 'leave' ? 3 : 5;
    if (n < min || n > 9) r.err(`group ${g}`, `has ${n} lines (expected ${min} to 9)`);
  }
  return r;
}

export function checkExtras(data, file = 'extras') {
  const r = new Report(file);
  const myths = Array.isArray(data?.myths) ? data.myths : [];
  if (myths.length < 13) r.err(file, `needs the 13 myths (found ${myths.length})`);
  myths.forEach((m, i) => {
    const where = m?.id || `myths[${i}]`;
    for (const f of ['id', 'claim', 'body']) r.need(where, m || {}, f, f === 'body' ? 80 : 16);
    if (!['myth', 'contested', 'weak'].includes(m?.verdict)) r.err(where, '"verdict" must be myth, contested or weak');
    if (m?.instead != null && words(m.instead) > 34) r.err(where, '"instead" is too long');
    r.text(where, m);
  });
  const topics = Array.isArray(data?.resources) ? data.resources : [];
  if (topics.length < 6) r.err(file, 'needs at least 6 resource topics');
  topics.forEach((t, i) => {
    const where = `resources[${i}] ${t?.topic || ''}`;
    r.need(where, t || {}, 'topic', 8);
    const items = Array.isArray(t?.items) ? t.items : [];
    if (!items.length) r.err(where, 'has no items');
    if (items.filter((x) => x?.start).length !== 1) r.err(where, 'exactly one item per topic has "start": true');
    items.forEach((x) => {
      const w = `${where} / ${x?.title || '(no title)'}`;
      r.need(w, x || {}, 'title', 16);
      r.need(w, x || {}, 'by', 12);
      if (!RESOURCE_KINDS.includes(x?.kind)) r.err(w, `"kind" must be one of ${RESOURCE_KINDS.join(', ')}`);
      if (typeof x?.free !== 'boolean') r.err(w, '"free" must be true or false');
      if (x?.url != null && !/^https:\/\/[^\s]+$/.test(x.url)) r.err(w, '"url" must be an https link');
      if (x?.kind !== 'Book' && !x?.url) r.err(w, 'needs a "url" unless it is a book');
      if (x?.note != null && words(x.note) > 30) r.err(w, '"note" is too long');
      r.text(w, { ...x, url: undefined });
    });
  });
  const sos = Array.isArray(data?.sos) ? data.sos : [];
  if (JSON.stringify(sos.map((s) => s?.id)) !== JSON.stringify(SOS_IDS)) r.err(file, `sos ids must be, in order: ${SOS_IDS.join(', ')}`);
  sos.forEach((s, i) => {
    const where = `sos ${s?.id || i}`;
    r.need(where, s || {}, 'title', 12);
    r.need(where, s || {}, 'when', 16);
    if (!Array.isArray(s?.steps) || s.steps.length !== 3) r.err(where, 'needs exactly 3 steps');
    else s.steps.forEach((x) => words(x) > 26 && r.err(where, `step is too long: "${x.slice(0, 40)}"`));
    if (!Array.isArray(s?.lines) || s.lines.length < 2 || s.lines.length > 3) r.err(where, 'needs 2 or 3 lines');
    else s.lines.forEach((x) => words(x) > 28 && r.err(where, `line is too long: "${x.slice(0, 40)}"`));
    r.text(where, s);
  });
  return r;
}

export function checkAssess(data, file = 'assess') {
  const r = new Report(file);
  const conf = Array.isArray(data?.confidence) ? data.confidence : [];
  if (conf.length !== 10) r.err(file, `"confidence" needs exactly 10 items (found ${conf.length})`);
  conf.forEach((c, i) => {
    if (c?.id !== `c${String(i + 1).padStart(2, '0')}`) r.err(`confidence[${i}]`, 'ids run c01 to c10');
    r.need(`confidence[${i}]`, c || {}, 'text', 24);
  });
  const allText = new Map();
  for (const form of ['A', 'B', 'C']) {
    const items = Array.isArray(data?.forms?.[form]) ? data.forms[form] : [];
    if (items.length !== 30) r.err(`form ${form}`, `needs exactly 30 items (found ${items.length})`);
    const cues = {};
    let run = 0;
    let prev = null;
    items.forEach((it, i) => {
      const where = it?.id || `form ${form}[${i}]`;
      if (it?.id !== `${form}${String(i + 1).padStart(2, '0')}`) r.err(where, `id must be ${form}${String(i + 1).padStart(2, '0')}`);
      if (!['fair', 'pressure'].includes(it?.key)) r.err(where, '"key" must be fair or pressure');
      r.need(where, it || {}, 'cue', 6);
      r.need(where, it || {}, 'why', 18);
      if (it?.setup != null && words(it.setup) > 24) r.err(where, '"setup" is too long');
      if (!Array.isArray(it?.lines) || it.lines.length < 1 || it.lines.length > 2 || !it.lines.every((l) => isStr(l?.who) && isStr(l?.text))) r.err(where, '"lines" needs 1 or 2 entries with "who" and "text"');
      else {
        const text = it.lines.map((l) => l.text).join(' ');
        if (words(text) > 50) r.err(where, `is ${words(text)} words (limit 45)`);
        const key = text.toLowerCase().replace(/[^a-z0-9 ]/g, '');
        if (allText.has(key)) r.err(where, `repeats the text of ${allText.get(key)}`);
        allText.set(key, where);
      }
      (cues[it?.cue] ||= []).push(it?.key);
      run = it?.key === prev ? run + 1 : 1;
      prev = it?.key;
      if (run === 4) r.err(where, 'more than 3 items in a row share a key');
      const mate = items.findIndex((o, j) => j !== i && o?.cue === it?.cue);
      if (mate >= 0 && Math.abs(mate - i) < 3) r.warn(where, 'sits too close to the other item with the same cue');
      r.text(where, it);
    });
    const names = Object.keys(cues);
    if (names.length !== 15) r.err(`form ${form}`, `needs 15 cues (found ${names.length})`);
    // Tapping the two buttons in turn must not score well, in either order.
    const alternating = items.filter((it, i) => it?.key === (i % 2 ? 'fair' : 'pressure')).length;
    if (items.length === 30 && (alternating > 21 || alternating < 9)) {
      r.err(`form ${form}`, `the keys nearly alternate (answering in turn gets ${Math.max(alternating, 30 - alternating)} of 30 right); reorder the items`);
    }
    for (const [cue, keys] of Object.entries(cues)) {
      if (keys.length !== 2 || new Set(keys).size !== 2) r.err(`form ${form}`, `cue "${cue}" needs exactly one fair and one pressure item`);
    }
  }
  const SKILLS = ['Buy time', 'Clean no', 'Hold', 'Point first', 'Credit and floor', 'Price or ask', 'Pitch'];
  for (const set of ['A', 'B', 'C']) {
    const items = Array.isArray(data?.spoken?.[set]) ? data.spoken[set] : [];
    if (items.length !== 7) r.err(`spoken ${set}`, `needs 6 prompts and a pitch (found ${items.length})`);
    items.forEach((it, i) => {
      const where = it?.id || `spoken ${set}[${i}]`;
      if (it?.id !== `s${set}${i + 1}`) r.err(where, `id must be s${set}${i + 1}`);
      if (it?.skill !== SKILLS[i]) r.err(where, `"skill" must be "${SKILLS[i]}"`);
      r.need(where, it || {}, 'setup', i === 6 ? 50 : 26);
      if (!Number.isFinite(it?.secs)) r.err(where, 'needs "secs"');
      if (i === 6) {
        if (it?.pitch !== true) r.err(where, 'the seventh prompt has "pitch": true');
      } else if (!Array.isArray(it?.lines) || !it.lines.length || !it.lines.every((l) => isStr(l?.who) && isStr(l?.text))) {
        r.err(where, 'needs "lines"');
      }
      r.text(where, it);
    });
  }
  for (const f of ['spokenChecks', 'pitchChecks']) {
    if (!Array.isArray(data?.[f]) || data[f].length !== 5 || !data[f].every(isStr)) r.err(file, `"${f}" needs exactly 5 strings`);
  }
  r.text('confidence', conf);
  return r;
}

// -------------------------------------------------------------- whole set

/** Checks that only make sense once every file is present. */
export function checkCross({ program, tactics, lines, arenas }) {
  const r = new Report('cross-file');
  const ids = new Set();
  const lineUse = new Map();
  for (const a of arenas) {
    for (const it of a.items || []) {
      if (ids.has(it.id)) r.err(it.id, 'is used in more than one file');
      ids.add(it.id);
      const key = String(it.line || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
      if (it.type === 'spot' && key) lineUse.set(key, (lineUse.get(key) || 0) + 1);
    }
  }
  for (const [text, n] of lineUse) if (n > 6) r.warn('items', `the reply "${text.slice(0, 50)}" is used ${n} times`);
  const tids = new Set((tactics?.tactics || []).map((t) => t.id));
  for (const d of program?.days || []) for (const t of d.tactics || []) if (!tids.has(t)) r.err(`day ${d.n}`, `tactic "${t}" is not in tactics.json`);
  const carried = new Set((lines?.lines || []).map((l) => l.text.trim().toLowerCase()));
  for (const d of program?.days || []) {
    if (d.n !== 26 && d.carry && !carried.has(d.carry.trim().toLowerCase())) r.warn(`day ${d.n}`, `the line to keep is not in the line bank: "${d.carry}"`);
  }
  return r;
}

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Runs one check. Content broken badly enough to throw is reported like any other error. */
function guarded(name, fn) {
  try {
    return fn();
  } catch (e) {
    const r = new Report(name);
    r.err(name, `is malformed and could not be checked (${e.message})`);
    return r;
  }
}

/** The parsed file, or undefined (with an error recorded) when it is missing or is not JSON. */
function readJSON(file, r) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    r.err(file, `is not valid JSON: ${e.message}`);
    return undefined;
  }
}

export function validateAll(dir) {
  const reports = [];
  const loaded = { arenas: [] };
  const one = (name, fn, key) => {
    const file = path.join(dir, name);
    const boot = new Report(name);
    const data = readJSON(file, boot);
    if (!isPlain(data)) {
      if (data !== undefined) boot.err(name, 'must be a JSON object');
      reports.push(boot);
      return;
    }
    reports.push(guarded(name, () => fn(data, name)));
    if (key === 'arena') loaded.arenas.push(data);
    else if (key) loaded[key] = data;
  };
  one('program.json', (d, f) => checkProgram(d, f), 'program');
  one('tactics.json', checkTactics, 'tactics');
  one('lines.json', checkLines, 'lines');
  one('extras.json', checkExtras);
  one('assess.json', checkAssess);
  for (const id of [...ARENAS, SHARED]) {
    one(path.join('arenas', `${id}.json`), (d, f) => {
      const rep = checkArena(d, f);
      if (d.id !== id) rep.err(f, `"id" must be "${id}"`);
      return rep;
    }, 'arena');
  }
  reports.push(guarded('cross-file', () => checkCross(loaded)));
  return reports;
}

function print(reports) {
  let errors = 0;
  let warnings = 0;
  for (const r of reports) {
    errors += r.errors.length;
    warnings += r.warnings.length;
    if (!r.errors.length && !r.warnings.length) {
      console.log(`ok    ${r.file}`);
      continue;
    }
    console.log(`${r.errors.length ? 'FAIL ' : 'warn '} ${r.file}`);
    for (const e of r.errors) console.log(`  error  ${e}`);
    for (const w of r.warnings) console.log(`  warn   ${w}`);
  }
  console.log(`\n${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}`);
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const modes = {
    '--arena': (d, f) => checkArena(d, f),
    '--days': (d, f) => checkProgram(d, f, { partial: true }),
    '--tactics': checkTactics,
    '--lines': checkLines,
    '--extras': checkExtras,
    '--assess': checkAssess,
  };
  let reports;
  if (modes[args[0]]) {
    const boot = new Report(args[1]);
    const data = readJSON(args[1], boot);
    if (data !== undefined && !isPlain(data)) boot.err(args[1], 'must be a JSON object');
    reports = isPlain(data) ? [guarded(path.basename(args[1]), () => modes[args[0]](data, path.basename(args[1])))] : [boot];
  } else {
    const dir = args[0] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content');
    reports = validateAll(dir);
  }
  process.exitCode = print(reports) ? 1 : 0;
}
