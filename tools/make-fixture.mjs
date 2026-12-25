// Writes a synthetic but correctly shaped content set, for testing the app
// independently of the real content. The output passes tools/validate-content.mjs.
//   node tools/make-fixture.mjs <output-dir>

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARENAS, SHARED, CHECKS, MOVES, TESTS, TACTIC_GROUPS, TACTICS, TAUGHT, DAY_KIND, TOTAL_DAYS, OWN_DAYS, expectedItems, expectedVerdict } from './validate-content.mjs';

const LINE_GROUPS = ['pause', 'hold', 'ask', 'check', 'trade', 'reopen', 'heard', 'credit', 'askfor', 'home', 'leave'];
const SOS_IDS = ['rushed', 'regret', 'pushed-again', 'blank', 'talked-over', 'credit', 'heated', 'off'];
const ROLEPLAY_DAYS = [5, 6, 10, 13, 16, 25, 27];
const ASSESS_BY_DAY = {
  1: [{ kind: 'radar', form: 'A' }, { kind: 'confidence' }],
  2: [{ kind: 'spoken', set: 'A' }],
  14: [{ kind: 'radar', form: 'B' }, { kind: 'spoken', set: 'B' }, { kind: 'confidence' }],
  28: [{ kind: 'radar', form: 'C' }, { kind: 'spoken', set: 'A' }, { kind: 'confidence' }, { kind: 'then' }],
};
const CARE_DAYS = [5, 6, 19, 20];
const SKILLS = ['Buy time', 'Clean no', 'Hold', 'Point first', 'Credit and floor', 'Price or ask', 'Pitch'];
const title = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const pick = (list, i) => list[i % list.length];
// The validator ignores digits when it looks for repeated lines, so numbers are spelled with letters.
const spell = (n) => String(n).replace(/\d/g, (d) => 'abcdefghij'[d]);

// ------------------------------------------------------------------ lines

function makeLines() {
  const groups = LINE_GROUPS.map((id) => ({ id, name: `${title(id)} lines`, blurb: `Fixture lines for the ${id} group.` }));
  const lines = [];
  for (const g of LINE_GROUPS) {
    for (let i = 1; i <= (g === 'leave' ? 4 : 6); i++) {
      lines.push({ id: `${g}-${i}`, group: g, text: `Fixture ${g} line number ${i}, said calmly.`, note: 'Fixture note on when to use it.', day: ((lines.length * 3) % TOTAL_DAYS) + 1 });
    }
  }
  return { groups, lines };
}

// ---------------------------------------------------------------- tactics

function makeTactics() {
  const gids = Object.keys(TACTIC_GROUPS);
  return {
    groups: gids.map((id) => ({ id, name: `${title(id)} group`, blurb: `Fixture blurb for the ${id} group of tactics.` })),
    tactics: TACTICS.map((id, i) => ({
      id,
      n: i + 1,
      name: title(id),
      group: gids.find((g) => TACTIC_GROUPS[g].includes(id)),
      aka: i % 4 === 0 ? ['Another fixture name'] : undefined,
      def: `Fixture definition of ${title(id).toLowerCase()} in one short sentence.`,
      sounds: [`I need your answer on this right now, fixture ${i + 1}.`],
      why: 'Fixture explanation. Time pressure cuts comparison, and waiting starts to feel like losing.',
      evidence: i % 3 === 0 ? pick(['strong', 'moderate', 'weak'], i) : undefined,
      checks: [pick(CHECKS, i)],
      move: pick(MOVES, i),
      counter: 'Ask what happens at the deadline, then decide on your own clock.',
      reply: `What happens if this waits until tomorrow? Fixture reply ${i + 1}.`,
      fair: 'A real cutoff, explained along with what happens if you miss it.',
      day: TAUGHT[id] ?? null,
    })),
  };
}

// ----------------------------------------------------------------- extras

function makeExtras() {
  return {
    myths: Array.from({ length: 13 }, (_, i) => ({
      id: `myth-${i + 1}`,
      claim: `Fixture myth claim number ${i + 1}`,
      verdict: pick(['myth', 'contested', 'weak'], i),
      body: 'Fixture body. Two or three plain sentences that say what the tests found.\n\nA second paragraph.',
      instead: 'Ask a question you can check.',
      cite: `Fixture (${2000 + i})`,
    })),
    resources: Array.from({ length: 6 }, (_, t) => ({
      topic: `Fixture topic ${t + 1}`,
      items: [
        { title: `A free workbook ${t + 1}`, by: 'A fixture clinic', kind: 'Workbook', url: 'https://example.com/workbook', free: true, start: true, note: 'Ten short modules.' },
        { title: `A fixture book ${t + 1}`, by: 'A fixture author', kind: 'Book', free: false },
        { title: `A free course ${t + 1}`, by: 'A fixture university', kind: 'Course', url: 'https://example.com/course', free: true },
      ],
    })),
    sos: SOS_IDS.map((id, i) => ({
      id,
      title: `Fixture tight spot: ${title(id).toLowerCase()}`,
      when: `Fixture description of situation ${i + 1}`,
      steps: ['**Pause.** Breathe out once.', 'Say one line and name a time.', 'If they push, **ask** one question.'],
      lines: ['Let me check and get back to you by three.', `Fixture SOS line for ${id}.`],
      after: 'Fixture note on what to do afterward.',
    })),
  };
}

// ----------------------------------------------------------------- assess

/**
 * The order of a check-in form: 15 cues, each once fair and once pressure, in
 * an order that no simple answer pattern can exploit. Seeded, so every run of
 * the generator gives the same files.
 */
function formOrder(seed) {
  let x = seed;
  const rand = () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
  const shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const cueIds = Array.from({ length: 15 }, (_, i) => i);
  for (;;) {
    const order = shuffle([...cueIds.map((c) => ({ c, key: 'fair' })), ...cueIds.map((c) => ({ c, key: 'pressure' }))]);
    const keys = order.map((o) => o.key);
    const longRun = keys.some((k, i) => i >= 3 && k === keys[i - 1] && k === keys[i - 2] && k === keys[i - 3]);
    const alternating = keys.filter((k, i) => k === (i % 2 ? 'fair' : 'pressure')).length;
    const close = order.some((o, i) => order.some((p, j) => j !== i && p.c === o.c && Math.abs(j - i) < 3));
    if (!longRun && !close && alternating >= 12 && alternating <= 18) return order;
  }
}

function makeAssess() {
  const cues = Array.from({ length: 15 }, (_, i) => `Fixture cue ${i + 1}`);
  const forms = {};
  ['A', 'B', 'C'].forEach((form, f) => {
    forms[form] = formOrder(41 + f * 97).map(({ c, key }, i) => ({
      id: `${form}${String(i + 1).padStart(2, '0')}`,
      cue: cues[c],
      setup: i % 3 === 0 ? 'A fixture setting in a few words.' : '',
      lines: [{ who: 'Manager', text: `Fixture ${key} request, form ${form}, number ${i + 1}. I need it by four.` }],
      key,
      why: key === 'fair' ? 'A real cutoff, and the fallback is explained.' : 'The rush has no reason behind it.',
    }));
  });
  const spoken = {};
  for (const set of ['A', 'B', 'C']) {
    spoken[set] = SKILLS.map((skill, i) =>
      i === 6
        ? { id: `s${set}${i + 1}`, skill, pitch: true, secs: 60, setup: 'Give a one-minute pitch of one real idea you want someone to say yes to. Use the same idea every time.' }
        : {
            id: `s${set}${i + 1}`,
            skill,
            setup: 'A coworker, as you are leaving.',
            lines: [{ who: 'Coworker', text: `Fixture spoken prompt ${set}${i + 1}. Can you take the call tomorrow? I need to know now.` }],
            secs: i === 3 ? 20 : 15,
          }
    );
  }
  return {
    confidence: Array.from({ length: 10 }, (_, i) => ({ id: `c${String(i + 1).padStart(2, '0')}`, text: `Fixture situation ${i + 1} that you rate from 0 to 10.` })),
    forms,
    spoken,
    spokenChecks: ['I started within five seconds', 'My answer was in the first sentence', 'One true reason, or none', 'No more than one apology', 'I stopped, or ended with a clear next step'],
    pitchChecks: ['My point was in the first sentence', 'I gave a reason that matters to the listener', 'I answered the main objection', 'I made a clear ask', 'I finished inside 60 seconds'],
  };
}

// ---------------------------------------------------------------- program

function makeLesson(n) {
  const kind = DAY_KIND[n];
  const cases = {
    kind: 'cases',
    title: `Two fixture cases for day ${n}`,
    cases: [
      { name: 'Case A', text: 'A coworker asks for an answer before you leave. You say yes at once and regret it on the way home.' },
      { name: 'Case B', text: 'A coworker asks for an answer before you leave. You say you will check and answer by ten tomorrow.' },
    ],
    ask: 'What is the difference between the two?',
    reveal: 'In the second case the answer moved to a time the person chose. Nothing else changed.',
  };
  const idea = { kind: 'idea', title: `The fixture idea of day ${n}`, body: 'Fixture idea body. **One point**, said plainly.\n\nA second short paragraph.' };
  const how = { kind: 'how', title: 'How it works', bullets: ['First fixture step.', 'Second fixture step.', 'Third fixture step.'] };
  const example = { kind: 'example', title: 'What it looks like', lines: [{ who: 'Coworker', text: 'Can you take this today?' }, { who: 'You', text: 'Let me check and get back to you by three.' }] };
  const mock = { kind: 'example', title: 'A fixture screen', mock: 'Only 3 spots left.\n\nYour plan is ready. Offer ends in 09:59.', ask: 'What is this screen doing?', reveal: 'It adds a clock that has nothing to do with you.' };
  const move = { kind: 'move', title: 'Your move', say: ['Let me check and get back to you by three.', 'I will answer tomorrow by ten.'], after: 'Name a time, then stop talking.' };
  const evidence = { kind: 'evidence', title: 'How strong is this?', level: pick(['strong', 'moderate', 'weak', 'practice'], n), body: 'Fixture evidence note in two sentences. It says what was tested and how sure anyone can be.', cite: `Fixture and Sample (${2000 + n})` };
  const recap = { kind: 'recap', title: 'In short', bullets: ['One fixture point.', 'A second fixture point.'] };
  if (n === 1) return [idea, how, mock, { ...mock, title: 'A second fixture screen' }, { ...mock, title: 'A third fixture screen' }, example, evidence, move, recap];
  if (!kind) return [idea, how, recap];
  return [cases, idea, example, move, evidence];
}

function makeProgram(lines) {
  const weeks = [
    { n: 1, id: 'hold', name: 'Hold', tag: 'Your ground', blurb: 'Buy time, say no, keep your answer.' },
    { n: 2, id: 'say', name: 'Say', tag: 'Be heard', blurb: 'Point first, speak early, make work visible.' },
    { n: 3, id: 'see', name: 'See', tag: 'Fair or pressure', blurb: 'Check the request, not the person.' },
    { n: 4, id: 'ask', name: 'Ask', tag: 'Honest influence', blurb: 'Ask, trade and know your numbers.' },
  ];
  const taughtOn = (n) => Object.keys(TAUGHT).filter((id) => TAUGHT[id] === n);
  const days = [];
  for (let n = 1; n <= TOTAL_DAYS; n++) {
    const kind = DAY_KIND[n];
    const day = {
      n,
      week: Math.ceil(n / 7),
      title: `Fixture day ${n}`,
      skill: `The fixture skill of day ${n}`,
      goal: `Fixture goal for day ${n}: do **one small thing** with a real person.`,
      carry: pick(lines.lines, n - 1).text,
      minutes: n === 1 ? 20 : 15,
      heat: n % 6,
      move: pick(MOVES, n),
      tactics: taughtOn(n),
      lesson: makeLesson(n),
      mission: {
        title: `Fixture mission ${n}`,
        do: `Do the fixture thing of day ${n} once, with one real person.`,
        why: 'Doing it once with a real person is where anything changes.',
        if: 'someone asks me for an answer on the spot',
        then: 'say that I will check and answer by a time I name',
        easier: 'Do it with a friend who knows you are practicing.',
        harder: 'Do it in a meeting with more than three people.',
        fear: 'They are annoyed and say so.',
      },
    };
    if (ASSESS_BY_DAY[n]) day.assess = ASSESS_BY_DAY[n];
    if (kind) {
      day.order = kind === 'R' ? ['spot', 'say', 'reply'] : ['say', 'reply', 'spot'];
      day.rubric = ['I named a time', 'I gave one reason or none', 'I stopped talking'];
    }
    if (CARE_DAYS.includes(n)) day.care = true;
    if (n !== 14 && n !== 28) {
      day.card = {
        id: `d${String(n).padStart(2, '0')}`,
        skill: `Skill ${n}`,
        prompts: Array.from({ length: 4 }, (_, i) => ({ q: `Fixture recall question ${i + 1} for day ${n}. What do you say?`, a: `Fixture answer ${i + 1} for day ${n}.` })),
      };
    }
    days.push(day);
  }
  return { version: 2, weeks, days };
}

// ----------------------------------------------------------------- arenas

function makeArena(id) {
  const shared = id === SHARED;
  const items = [];
  let replyIndex = 0;
  let k = 0;
  for (const [itemId, type] of expectedItems(id)) {
    const day = Number(itemId.split('-')[1]);
    const slot = Number(itemId.slice(-1));
    const base = { id: itemId, day, type, ctx: `Fixture ${id} setting`, setup: `Fixture setup for ${itemId}. Someone wants something from you.` };
    const them = [{ who: 'Coworker', text: `Fixture request for ${itemId}. Can you do this today?` }];
    k += 1;
    if (type === 'say') {
      const item = { ...base, lines: them, secs: day === 26 || day === 27 ? 45 : 12, model: ['Let me check and get back to you by three.', 'I will answer tomorrow by ten.'] };
      if (day === 5 || k % 4 === 0) item.push = ['It will only take a minute.', 'Everyone else already said yes.'];
      if (day === 3) item.ask = 'Say in one sentence what they want.';
      items.push(item);
    } else if (type === 'reply') {
      const best = replyIndex % 3;
      replyIndex += 1;
      const weak = [
        { text: 'Okay, sure, I guess I can.', tag: 'Gives in', why: 'A yes given to end the moment.' },
        { text: 'I am so sorry, it is just that I have a lot on and it is complicated.', tag: 'Over-explains', why: 'Every extra reason is something to argue with.' },
      ];
      const good = { text: 'Let me check and get back to you by three.', tag: 'Buys time', why: 'It names a time and stops.' };
      const options = [...weak];
      options.splice(best, 0, good);
      items.push({ ...base, lines: them, options, best, principle: 'Move the answer to a time you choose.' });
    } else {
      const verdict = expectedVerdict(shared, day, slot);
      const own = OWN_DAYS.includes(day);
      const item = { ...base, lines: own ? [{ who: 'You', text: `Fixture draft for ${itemId} that you are about to send.` }] : them, verdict, why: `Fixture reason why ${itemId} is ${verdict}.`, line: `What happens if this waits until ${spell(k)} ${id} tomorrow?` };
      if (own) item.own = true;
      if (verdict === 'pressure') {
        item.tell = 'The rush has no reason behind it.';
        if (own) item.tests = [pick(TESTS, k)];
        else {
          item.tactic = pick(TACTICS, k);
          item.checks = [pick(CHECKS, k), pick(CHECKS, k + 1)];
          item.move = pick(MOVES, k);
        }
      } else if (verdict === 'fair') {
        if (!own) item.lookalike = pick(TACTICS, k);
      } else {
        item.lookalike = pick(TACTICS, k);
        item.innocent = 'There is a real cutoff that they did not mention.';
        item.other = 'The date was made up so you would not check.';
        item.move = 'ask';
      }
      items.push(item);
    }
  }
  const data = { id, name: shared ? 'Everyday' : `Fixture ${title(id)}`, items };
  if (shared) return data;
  data.missions = Object.fromEntries(Array.from({ length: TOTAL_DAYS }, (_, i) => [i + 1, `Fixture ${id} version of the day ${i + 1} mission.`]));
  data.roleplays = ROLEPLAY_DAYS.map((fromDay, i) => ({
    id: `${id}-rp${i + 1}`,
    fromDay,
    title: `Fixture role-play ${i + 1}`,
    scene: 'A fixture scene at the end of a long day.',
    them: 'a coworker who wants a quick yes',
    want: 'wants you to take their shift on Friday',
    you: 'You want to say no without a long excuse.',
    pushes: ['it will only take a minute', 'everyone else said yes', 'you owe me one'],
    yield: 'you repeat your answer calmly twice',
    checks: ['Did I name a time?', 'Did I give one reason or none?', 'Did I stop talking?'],
  }));
  return data;
}

// ------------------------------------------------------------------- write

export function makeFixture() {
  const lines = makeLines();
  return {
    'program.json': makeProgram(lines),
    'tactics.json': makeTactics(),
    'lines.json': lines,
    'extras.json': makeExtras(),
    'assess.json': makeAssess(),
    ...Object.fromEntries([...ARENAS, SHARED].map((id) => [`arenas/${id}.json`, makeArena(id)])),
  };
}

export function writeFixture(out) {
  fs.mkdirSync(path.join(out, 'arenas'), { recursive: true });
  const files = makeFixture();
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(out, name), JSON.stringify(data, null, 2));
  return Object.keys(files);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) {
    console.error('usage: node tools/make-fixture.mjs <output-dir>');
    process.exit(1);
  }
  const names = writeFixture(out);
  console.log(`Fixture content written to ${out} (${names.length} files)`);
}
