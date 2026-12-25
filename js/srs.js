// Spaced recall with Leitner boxes.
// A card climbs one box each time it comes back clean, and the gap before it is
// shown again grows. A miss sends it back to the start.

import { addDays, diffDays } from './dates.js';

/** Days to wait before the next review, by box. Box 0 means "new or just missed". */
export const INTERVALS = [0, 1, 3, 7, 14, 30, 60];
export const MAX_BOX = INTERVALS.length - 1;

export const GRADES = ['again', 'hard', 'good'];

export function newCard(today) {
  return { box: 0, due: today, reps: 0, lapses: 0, last: null };
}

/**
 * Returns the card's next scheduling state.
 * again: had to look; back to box 1, due tomorrow
 * hard:  got there slowly; stays in its box
 * good:  came out clean; climbs a box
 */
export function grade(card, g, today) {
  const c = { ...card, reps: (card.reps || 0) + 1, last: today };
  if (!GRADES.includes(g)) throw new Error(`Unknown grade: ${g}`);
  // An extra look before the card is due earns nothing: the wait is what
  // makes the next recall count. A miss still sends it back.
  if (g !== 'again' && card.due && diffDays(card.due, today) < 0) return c;
  if (g === 'again') {
    c.box = 1;
    c.lapses = (card.lapses || 0) + 1;
  } else if (g === 'hard') {
    c.box = Math.max(1, card.box || 0);
  } else {
    c.box = Math.min(MAX_BOX, (card.box || 0) + 1);
  }
  c.due = addDays(today, INTERVALS[c.box]);
  return c;
}

export function isDue(card, today) {
  return !!card && diffDays(card.due, today) >= 0;
}

/**
 * Ids of the cards to review today, most overdue first. Among equally overdue
 * cards the weakest (lowest box) come first.
 */
export function dueIds(srs, today, limit = Infinity) {
  return Object.keys(srs)
    .filter((id) => isDue(srs[id], today))
    .sort((a, b) => {
      const oa = diffDays(srs[a].due, today);
      const ob = diffDays(srs[b].due, today);
      if (ob !== oa) return ob - oa;
      if (srs[a].box !== srs[b].box) return srs[a].box - srs[b].box;
      return a < b ? -1 : 1;
    })
    .slice(0, limit);
}

/**
 * A skill card holds several prompts for the same skill. Each review shows the
 * next one, so the skill is recalled and not the wording of one question.
 */
export function variantIndex(card, count) {
  if (!count) return 0;
  return (card?.reps || 0) % count;
}

/** How well the deck is known: share of cards in box 3 or higher. */
export function retention(srs) {
  const ids = Object.keys(srs);
  if (!ids.length) return null;
  const strong = ids.filter((id) => srs[id].box >= 3).length;
  return strong / ids.length;
}
