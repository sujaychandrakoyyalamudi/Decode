// All of the user's data lives in one JSON document in localStorage on this
// device. Nothing is sent anywhere.

import { dayKey, isDayKey } from './dates.js';
import { ARENA_IDS } from './engine.js';

export const STATE_KEY = 'decode.state.v1';
export const BACKUP_KEY = 'decode.state.backup';
export const SCHEMA = 1;

export function freshState(now = Date.now()) {
  return {
    v: SCHEMA,
    createdAt: now,
    profile: {
      onboarded: false,
      name: '',
      arena: 'mix', // 'mix' or an arena id
      why: '', // the user's own words: what this training is for
      minutes: 20,
      reminder: '08:00',
    },
    settings: {
      theme: 'auto', // auto | dark | light
      textSize: 'm', // s | m | l
      haptics: true,
      ai: 'claude', // claude | chatgpt
      timers: true, // countdowns on spoken drills in the gym
      record: false, // record spoken takes with the microphone (kept in memory only)
    },
    days: {}, // n -> { startedOn, doneOn, arena, recall: [ids], away, step, sub, ms, drilled, assess, assessDone, plan }
    missions: {}, // n -> { status, if, then, level, fear, odds, plannedOn, doneOn, happened, note }
    srs: {}, // cardId -> { box, due, reps, lapses, last }
    cards: [], // the user's own recall cards: { id, q, a, on }
    items: {}, // drill item id -> { n, ok, last, lastOk }
    tactics: {}, // tactic id -> { n, ok, last, lastOk, lastItem }
    activity: {}, // dayKey -> { sets, min, spot, spot1, reply: {ok,n}, say: {n,sum}, recall: {n,good} }
    assessments: [], // { day, on, radar, confidence, spoken, then }
    log: [], // journal entries, oldest first: { id, at, on, type, text, ... }
    lines: { fav: [], own: [] }, // favorite line ids, and lines the user wrote
    prebriefs: [], // saved conversation plans
    seen: {}, // one-off hints already shown
    lastExport: null, // day key of the last backup file
  };
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isKey = isDayKey;
const whole = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

/** Copies a map, keeping only the entries that keep() returns. */
function cleanMap(input, keep) {
  const out = {};
  if (!isObj(input)) return out;
  for (const [k, v] of Object.entries(input)) {
    if (UNSAFE.has(k)) continue;
    const kept = keep(k, v);
    if (kept !== undefined) out[k] = kept;
  }
  return out;
}

const cleanList = (input, ok) => (Array.isArray(input) ? input.filter(ok) : []);

/**
 * Bring any earlier, partial or hand-edited document up to the current shape
 * without losing data. A backup file is whatever the user picked, so entries
 * that the app could not read are dropped here instead of crashing a screen
 * later.
 */
export function migrate(input) {
  const base = freshState(Number.isFinite(input?.createdAt) ? input.createdAt : Date.now());
  if (!isObj(input)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(input)) if (!UNSAFE.has(k)) out[k] = v;
  out.v = SCHEMA;
  out.createdAt = base.createdAt;
  const today = dayKey();

  const p = { ...base.profile, ...(isObj(input.profile) ? input.profile : {}) };
  p.onboarded = p.onboarded === true;
  p.name = typeof p.name === 'string' ? p.name.slice(0, 60) : '';
  p.why = typeof p.why === 'string' ? p.why.slice(0, 600) : '';
  if (p.arena !== 'mix' && !ARENA_IDS.includes(p.arena)) p.arena = base.profile.arena;
  p.minutes = whole(p.minutes, 5, 120, base.profile.minutes);
  if (typeof p.reminder !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.reminder)) p.reminder = base.profile.reminder;
  out.profile = p;

  const st = { ...base.settings, ...(isObj(input.settings) ? input.settings : {}) };
  if (!['auto', 'dark', 'light'].includes(st.theme)) st.theme = base.settings.theme;
  if (!['s', 'm', 'l'].includes(st.textSize)) st.textSize = base.settings.textSize;
  if (!['claude', 'chatgpt'].includes(st.ai)) st.ai = base.settings.ai;
  for (const k of ['haptics', 'timers', 'record']) st[k] = typeof st[k] === 'boolean' ? st[k] : base.settings[k];
  out.settings = st;

  const dayNumber = (k) => /^\d{1,3}$/.test(k) && Number(k) >= 1;
  out.days = cleanMap(input.days, (k, v) => {
    if (!dayNumber(k) || !isObj(v)) return undefined;
    const d = { ...v };
    for (const f of ['startedOn', 'doneOn', 'plannedOn']) if (d[f] != null && !isKey(d[f])) delete d[f];
    if (d.doneOn && !d.startedOn) d.startedOn = d.doneOn;
    d.recall = cleanList(d.recall, (x) => typeof x === 'string');
    for (const f of ['step', 'sub', 'ms', 'away']) d[f] = whole(d[f], 0, 1e9, 0);
    if (d.arena != null && !ARENA_IDS.includes(d.arena)) delete d.arena;
    if (d.assess != null) {
      if (!isObj(d.assess)) delete d.assess;
      else {
        d.assess = { ...d.assess };
        if (!Array.isArray(d.assess.radar)) d.assess.radar = [];
        for (const f of ['confidence', 'then', 'spoken']) if (!isObj(d.assess[f])) d.assess[f] = {};
      }
    }
    // A mission plan that was being written when the session was left.
    if (d.plan != null) {
      if (!isObj(d.plan)) delete d.plan;
      else {
        const p = d.plan;
        // A field that isn't text is dropped, so the screen falls back to the day's own wording.
        const plan = {};
        for (const f of ['if', 'then', 'fear']) if (typeof p[f] === 'string') plan[f] = p[f];
        plan.odds = Number.isFinite(p.odds) ? whole(p.odds, 0, 10, 0) : null;
        plan.level = ['easier', 'base', 'harder'].includes(p.level) ? p.level : null;
        d.plan = plan;
      }
    }
    return d;
  });
  out.missions = cleanMap(input.missions, (k, v) => {
    if (!dayNumber(k) || !isObj(v)) return undefined;
    const m = { ...v };
    if (!['planned', 'done', 'none', 'dropped'].includes(m.status)) m.status = 'none';
    for (const f of ['plannedOn', 'doneOn']) if (m[f] != null && !isKey(m[f])) delete m[f];
    for (const f of ['if', 'then', 'fear', 'note']) if (m[f] != null && typeof m[f] !== 'string') m[f] = String(m[f]);
    return m;
  });
  out.srs = cleanMap(input.srs, (k, v) => {
    if (!isObj(v)) return undefined;
    return {
      ...v,
      box: whole(v.box, 0, 6, 0),
      due: isKey(v.due) ? v.due : today,
      reps: whole(v.reps, 0, 1e6, 0),
      lapses: whole(v.lapses, 0, 1e6, 0),
      last: isKey(v.last) ? v.last : null,
    };
  });
  const tally = (k, v) => (isObj(v) ? { ...v, n: whole(v.n, 0, 1e6, 0), ok: whole(v.ok, 0, 1e6, 0) } : undefined);
  out.items = cleanMap(input.items, tally);
  out.tactics = cleanMap(input.tactics, tally);
  out.activity = cleanMap(input.activity, (k, v) => (isKey(k) && isObj(v) ? v : undefined));
  out.seen = cleanMap(input.seen, (k, v) => (v ? v : undefined));

  out.assessments = cleanList(input.assessments, (a) => isObj(a) && Number.isFinite(a.day) && isKey(a.on));
  out.log = cleanList(input.log, (e) => isObj(e) && isKey(e.on) && typeof e.type === 'string');
  // A plan or a journal entry is the user's own writing, so one without a usable date is kept and dated today.
  out.prebriefs = cleanList(input.prebriefs, (x) => isObj(x) && typeof x.id === 'string').map((x) => (isKey(x.on) ? x : { ...x, on: today }));
  out.cards = cleanList(input.cards, (c) => isObj(c) && typeof c.id === 'string' && typeof c.q === 'string' && typeof c.a === 'string');
  const lines = isObj(input.lines) ? input.lines : {};
  out.lines = {
    fav: cleanList(lines.fav, (x) => typeof x === 'string'),
    own: cleanList(lines.own, (l) => isObj(l) && typeof l.id === 'string' && typeof l.text === 'string'),
  };
  out.lastExport = isKey(input.lastExport) ? input.lastExport : null;
  return out;
}

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

function safeStorage() {
  try {
    const s = globalThis.localStorage;
    const probe = '__decode_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export function createStore(storage) {
  const persistent = storage || safeStorage();
  const store = persistent || memoryStorage();
  const listeners = new Set();
  let state;
  let lastError = null;

  /** Set when the main document was unreadable and the daily copy was used instead. */
  let recoveredFrom = null;

  function load() {
    const text = store.getItem(STATE_KEY);
    if (!text) return freshState();
    try {
      return migrate(JSON.parse(text));
    } catch (err) {
      // Keep the unreadable document so it can be recovered by hand.
      try {
        store.setItem(`${STATE_KEY}.corrupt.${Date.now()}`, text);
      } catch {
        /* nothing more can be done */
      }
      lastError = err;
      try {
        const copy = JSON.parse(store.getItem(BACKUP_KEY) || 'null');
        if (copy?.state?.profile) {
          recoveredFrom = copy.on || 'an earlier day';
          return migrate(copy.state);
        }
      } catch {
        /* the copy is unreadable too */
      }
      return freshState();
    }
  }

  function save() {
    try {
      store.setItem(STATE_KEY, JSON.stringify(state));
      lastError = null;
      return true;
    } catch (err) {
      lastError = err;
      return false;
    }
  }

  state = load();

  return {
    /** False when the browser refused storage and data will not survive a restart. */
    persistent: !!persistent,
    get state() {
      return state;
    },
    get lastError() {
      return lastError;
    },
    /** The date of the daily copy that was restored at startup, or null. */
    get recoveredFrom() {
      return recoveredFrom;
    },
    /** Reads the document again, after another tab or window has saved. */
    reload() {
      state = load();
      for (const l of listeners) l(state, true);
    },
    /** Change the state inside fn, then save and notify. */
    update(fn) {
      fn(state);
      const ok = save();
      for (const l of listeners) l(state, ok);
      return ok;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /**
     * Copies the current document aside, at most once per training day. An
     * empty or unsaved document never replaces a copy that holds real data.
     */
    snapshot(today) {
      if (lastError || !state.profile.onboarded) return false;
      try {
        const prev = JSON.parse(store.getItem(BACKUP_KEY) || 'null');
        if (prev && prev.on === today) return false;
        store.setItem(BACKUP_KEY, JSON.stringify({ on: today, state }));
        return true;
      } catch {
        return false;
      }
    },
    readSnapshot() {
      try {
        return JSON.parse(store.getItem(BACKUP_KEY) || 'null');
      } catch {
        return null;
      }
    },
    exportText() {
      return JSON.stringify({ app: 'decode', exportedAt: new Date().toISOString(), state }, null, 2);
    },
    /** Replaces everything with a previously exported document. Throws if it is not one. */
    importText(text) {
      let doc;
      try {
        doc = JSON.parse(text);
      } catch {
        throw new Error('That file is not a Decode backup.');
      }
      const incoming = doc && doc.app === 'decode' && doc.state ? doc.state : null;
      if (!incoming || typeof incoming !== 'object' || !incoming.profile) {
        throw new Error('That is not a Decode backup.');
      }
      state = migrate(incoming);
      const ok = save();
      for (const l of listeners) l(state, ok);
      return ok;
    },
    reset() {
      state = freshState();
      try {
        store.removeItem(BACKUP_KEY);
      } catch {
        /* the copy stays; nothing else can be done */
      }
      const ok = save();
      for (const l of listeners) l(state, ok);
      return ok;
    },
  };
}

let seq = 0;
/** A short id that is unique on this device. */
export function uid(prefix = 'x') {
  seq = (seq + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, '0')}`;
}
