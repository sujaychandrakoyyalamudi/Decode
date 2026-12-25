// Loads the training content (static JSON) and builds the lookups the screens use.

import { ARENA_IDS, SHARED_ARENA, TOTAL_DAYS, guestOrder } from './engine.js';

const pending = new Map();

function getJSON(path) {
  if (!pending.has(path)) {
    const p = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
      return r.json();
    });
    p.catch(() => pending.delete(path));
    pending.set(path, p);
  }
  return pending.get(path);
}

const CORE = ['program', 'tactics', 'lines', 'extras', 'assess'];

/** Indexes built once from the raw files. Exported so tests can use it without fetch. */
export function indexContent({ program, tactics, lines, extras, assess }) {
  const dayByN = new Map(program.days.map((d) => [d.n, d]));
  const weekByN = new Map(program.weeks.map((w) => [w.n, w]));
  const tacticById = new Map(tactics.tactics.map((t) => [t.id, t]));
  const lineById = new Map(lines.lines.map((l) => [l.id, l]));
  const cardById = new Map();
  for (const d of program.days) {
    if (d.card) cardById.set(d.card.id, { ...d.card, day: d.n });
  }
  const arenas = new Map();
  const guestPlans = new Map();

  return {
    program,
    weeks: program.weeks,
    days: program.days,
    day: (n) => dayByN.get(Number(n)) || null,
    week: (n) => weekByN.get(Number(n)) || null,
    weekOfDay: (n) => weekByN.get(dayByN.get(Number(n))?.week) || null,

    tactics: tactics.tactics,
    tacticGroups: tactics.groups,
    tactic: (id) => tacticById.get(id) || null,

    lines: lines.lines,
    lineGroups: lines.groups,
    line: (id) => lineById.get(id) || null,
    linesIn: (group) => lines.lines.filter((l) => l.group === group),

    myths: extras.myths || [],
    resources: extras.resources || [],
    sos: extras.sos || [],
    assess,

    /**
     * A recall card: a skill with several prompts. Cards the user wrote (pass
     * state.cards) have a single prompt.
     */
    card(id, own = []) {
      const c = cardById.get(id);
      if (c) return c;
      const mine = own.find((x) => x.id === id);
      return mine ? { id: mine.id, skill: 'Your own card', prompts: [{ q: mine.q, a: mine.a }], own: true } : null;
    },
    cardOfDay: (n) => dayByN.get(Number(n))?.card?.id || null,

    _arenas: arenas,
    /** Resolves with one arena's drills (or the shared everyday bank). */
    async arena(id) {
      if (!arenas.has(id)) {
        const data = await getJSON(`content/arenas/${id}.json`);
        data.byId = new Map(data.items.map((i) => [i.id, i]));
        arenas.set(id, data);
      }
      return arenas.get(id);
    },
    shared() {
      return this.arena(SHARED_ARENA);
    },
    /** Resolves with the listed arenas (all six and the everyday bank by default). */
    async arenaSet(ids = [...ARENA_IDS, SHARED_ARENA]) {
      return Promise.all(ids.map((id) => this.arena(id)));
    },
    /** Resolves with the scene another arena lends to this arena's day, or null. */
    async guestFor(arenaId, n) {
      if (!guestPlans.has(arenaId)) {
        const all = await this.arenaSet();
        guestPlans.set(arenaId, guestPlan(Object.fromEntries(all.map((a) => [a.id, a])), arenaId));
      }
      return guestPlans.get(arenaId).get(Number(n)) || null;
    },
  };
}

let core = null;

export async function loadContent() {
  if (!core) {
    const parts = await Promise.all(CORE.map((name) => getJSON(`content/${name}.json`)));
    core = indexContent(Object.fromEntries(CORE.map((name, i) => [name, parts[i]])));
  }
  return core;
}

const slot = (item) => Number(String(item.id).slice(-1)) || 0;

/** The names of the people who speak in the given items. */
const speakers = (items) => new Set(items.flatMap((i) => (i.lines || []).map((l) => l.who)).filter((who) => who && who !== 'You'));
/** True when someone in the scene has a name the day already uses for another person. */
const clashes = (scene, taken) => [...speakers([scene])].some((who) => taken.has(who));

/** A repeatable number from a string, for choices that must be the same on every visit. */
export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A borrowed scene comes from the day itself or from this many drill days before it. */
const GUEST_REACH = 3;

/**
 * The scenes one arena could lend to another arena's day, in the order they
 * are tried. They come from that day or the few drill days before it, so
 * their tactics have been taught.
 */
function guestPool(guest, n, arenaId) {
  const scenes = (guest?.items || []).filter((i) => i.type === 'spot' && i.day <= n);
  const days = [...new Set(scenes.map((i) => i.day))].sort((a, b) => b - a).slice(0, GUEST_REACH + 1);
  return dealt(scenes.filter((i) => days.includes(i.day)), `guest:${n}:${arenaId}`);
}

/** The items in an order fixed by the seed: the same on every visit, different from seed to seed. */
function dealt(items, seed) {
  return items
    .map((item) => ({ item, at: hash(`${seed}:${item.id}`) }))
    .sort((a, b) => a.at - b.at || (a.item.id < b.item.id ? -1 : 1))
    .map((x) => x.item);
}

/**
 * The scene each drill day borrows from another arena: Map(day -> item).
 *
 * On their own, a day's fair-or-pressure scenes always hold the same number
 * of each answer in the same places, so the second answer could be read off
 * the first. One borrowed scene a day, with the scenes dealt in a changing
 * order, takes that away.
 *
 * The whole program is planned in one pass, so no scene is lent twice and the
 * plan comes out the same on every visit. The arenas take turns. One is
 * passed over only when every scene it could lend has a speaker whose name
 * the day already uses.
 */
export function guestPlan(arenas, arenaId) {
  const plan = new Map();
  const used = new Set();
  for (let n = 1; n <= TOTAL_DAYS; n++) {
    const base = itemsForDay(arenas[arenaId], arenas[SHARED_ARENA], n);
    if (!base.some((i) => i.type === 'spot')) continue;
    const taken = speakers(base);
    let pick = null;
    let spare = null;
    for (const id of guestOrder(arenaId, n)) {
      const pool = guestPool(arenas[id], n, arenaId).filter((i) => !used.has(i.id));
      spare = spare || pool[0];
      pick = pool.find((i) => !clashes(i, taken));
      if (pick) break;
    }
    pick = pick || spare;
    if (!pick) continue;
    plan.set(n, pick);
    used.add(pick.id);
  }
  return plan;
}

/**
 * Drill items of one program day: the arena's own, with the everyday bank
 * mixed in so the same skill is met in more than one setting. With a borrowed
 * scene (see guestPlan), the day's scenes are dealt in an order that differs
 * from day to day.
 */
export function itemsForDay(arena, shared, n, guest = null) {
  const day = Number(n);
  const mine = (arena?.items || []).filter((i) => i.day === day).map((item) => ({ item, src: 0 }));
  const theirs = (shared?.items || []).filter((i) => i.day === day).map((item) => ({ item, src: 1 }));
  const items = [...mine, ...theirs].sort((a, b) => slot(a.item) - slot(b.item) || a.src - b.src).map((x) => x.item);
  const spots = items.filter((i) => i.type === 'spot');
  if (!guest || !spots.length || spots.some((i) => i.id === guest.id)) return items;
  const order = dealt([...spots, guest], `deal:${day}:${arena?.id || ''}`);
  // The scenes keep their places among the other drills, and the extra one goes last.
  let k = 0;
  const out = items.map((i) => (i.type === 'spot' ? order[k++] : i));
  out.push(order[k]);
  return out;
}
