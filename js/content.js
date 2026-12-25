// Loads the training content (static JSON) and builds the lookups the screens use.

import { ARENA_IDS, SHARED_ARENA } from './engine.js';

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

/**
 * Drill items of one program day: the arena's own, with the everyday bank
 * mixed in so the same skill is met in more than one setting.
 */
export function itemsForDay(arena, shared, n) {
  const day = Number(n);
  const mine = (arena?.items || []).filter((i) => i.day === day).map((item) => ({ item, src: 0 }));
  const theirs = (shared?.items || []).filter((i) => i.day === day).map((item) => ({ item, src: 1 }));
  return [...mine, ...theirs].sort((a, b) => slot(a.item) - slot(b.item) || a.src - b.src).map((x) => x.item);
}
