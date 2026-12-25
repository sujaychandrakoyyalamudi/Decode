// Checks on the content files and on the code that turns them into sessions.
// The same checks run on a synthetic fixture, so a failure says whether the
// content or the code is at fault.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as E from '../js/engine.js';
import { indexContent, itemsForDay, guestPlan } from '../js/content.js';
import { assessPages } from '../js/player.js';
import { freshState } from '../js/store.js';
import { backupDue, toReopen } from '../js/views/today.js';
import { reminderICS } from '../js/views/settings.js';
import { roleplayPrompt, FAIR_READING_PROMPT } from '../js/shared.js';
import { validateAll, ARENAS, SHARED, DAY_KIND, OWN_DAYS } from '../tools/validate-content.mjs';
import { writeFixture } from '../tools/make-fixture.mjs';
import { render as renderAssets } from '../tools/build-sw.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REAL = path.join(ROOT, 'content');
const FIXTURE = fs.mkdtempSync(path.join(os.tmpdir(), 'decode-fixture-'));
writeFixture(FIXTURE);
process.on('exit', () => fs.rmSync(FIXTURE, { recursive: true, force: true }));

const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
function load(dir) {
  const content = indexContent({
    program: read(dir, 'program.json'),
    tactics: read(dir, 'tactics.json'),
    lines: read(dir, 'lines.json'),
    extras: read(dir, 'extras.json'),
    assess: read(dir, 'assess.json'),
  });
  const arenas = Object.fromEntries([...ARENAS, SHARED].map((id) => [id, read(dir, path.join('arenas', `${id}.json`))]));
  return { content, arenas };
}

for (const [label, dir] of [
  ['the fixture', FIXTURE],
  ['the real content', REAL],
]) {
  test(`${label} passes the content validator without errors`, () => {
    const reports = validateAll(dir);
    const errors = reports.flatMap((r) => r.errors.map((e) => `${r.file}: ${e}`));
    assert.deepEqual(errors, []);
  });

  test(`${label}: every day builds a complete session in every arena`, () => {
    const { content, arenas } = load(dir);
    assert.equal(content.days.length, E.TOTAL_DAYS);
    assert.deepEqual(content.weeks.map((w) => w.id), ['hold', 'say', 'see', 'ask']);
    for (const id of ARENAS) {
      for (let n = 1; n <= E.TOTAL_DAYS; n++) {
        const day = content.day(n);
        const items = itemsForDay(arenas[id], arenas[SHARED], n);
        const kinds = E.buildSteps({ day, items, recallIds: ['x'], openMission: null }).map((s) => s.kind);
        const where = `${id} day ${n}`;
        assert.equal(kinds[0], 'checkin', where);
        assert.equal(kinds.at(-1), 'wrap', where);
        assert.ok(kinds.includes('learn') && kinds.includes('mission'), `${where} has a lesson and a mission`);
        assert.equal(kinds.includes('assess'), [1, 2, 14, 28].includes(n), `${where} check-in`);
        const drills = kinds.filter((k) => k === 'say' || k === 'reply' || k === 'spot');
        if (!DAY_KIND[n]) assert.deepEqual(drills, [], `${where} is a check-in day with no drills`);
        else assert.deepEqual(drills, DAY_KIND[n] === 'R' ? ['spot', 'say', 'reply'] : ['say', 'reply', 'spot'], `${where} drill order`);
        // Every item a session shows can be drawn: the fields each screen reads are there.
        for (const it of items) {
          assert.ok(it.lines?.length || it.setup, `${it.id} has a scene`);
          if (it.type === 'spot') {
            assert.ok(it.line, `${it.id} has a line to say`);
            if (it.tactic) assert.ok(content.tactic(it.tactic), `${it.id} names a known tactic`);
            if (it.lookalike) assert.ok(content.tactic(it.lookalike), `${it.id} names a known look-alike`);
            assert.equal(!!it.own, OWN_DAYS.includes(n), `${it.id} own-draft flag`);
          }
        }
        assert.ok(arenas[id].missions[n] || arenas[id].missions[String(n)], `${where} has its own mission line`);
      }
    }
  });

  test(`${label}: each drill day borrows one scene, and its answers cannot be read off their order`, () => {
    const { content, arenas } = load(dir);
    const names = (items) => new Set(items.flatMap((i) => i.lines.map((l) => l.who)).filter((who) => who !== 'You'));
    const right = { 'the opposite of the last answer shown': 0, 'whichever answer has come up less': 0 };
    let later = 0;
    const lenders = new Set();
    for (const id of ARENAS) {
      const plan = guestPlan(arenas, id);
      const again = guestPlan(arenas, id);
      assert.deepEqual([...again].map(([n, it]) => [n, it.id]), [...plan].map(([n, it]) => [n, it.id]), `${id}: the plan is the same every time`);
      const seen = new Set();
      for (let n = 1; n <= E.TOTAL_DAYS; n++) {
        const where = `${id} day ${n}`;
        const plain = itemsForDay(arenas[id], arenas[SHARED], n);
        const guest = plan.get(n) || null;
        if (!DAY_KIND[n]) {
          assert.equal(guest, null, `${where} is a check-in day and borrows nothing`);
          continue;
        }
        assert.ok(guest, `${where} borrows a scene`);
        assert.equal(guest.type, 'spot', where);
        const lender = guest.id.split('-')[0];
        assert.ok(lender !== id && ARENAS.includes(lender), `${where} borrows from another arena, not from ${lender}`);
        assert.ok(guest.day <= n && guest.day >= n - 5, `${where} borrows a scene whose tactic has been taught (day ${guest.day})`);
        assert.ok(!seen.has(guest.id), `${where} does not borrow ${guest.id} a second time`);
        seen.add(guest.id);
        lenders.add(lender);
        if (dir === REAL) {
          const taken = names(plain);
          assert.ok(![...names([guest])].some((who) => taken.has(who)), `${where}: ${guest.id} reuses a name from the day's own scenes`);
        }
        // Nothing else about the day changes, and it is the same on every visit.
        const items = itemsForDay(arenas[id], arenas[SHARED], n, guest);
        assert.deepEqual(itemsForDay(arenas[id], arenas[SHARED], n, guest).map((i) => i.id), items.map((i) => i.id), `${where} is dealt the same way twice`);
        assert.deepEqual(items.map((i) => i.id).sort(), [...plain.map((i) => i.id), guest.id].sort(), where);
        assert.deepEqual(items.filter((i) => i.type !== 'spot'), plain.filter((i) => i.type !== 'spot'), `${where} keeps its other drills in order`);
        const kinds = (list) => E.buildSteps({ day: content.day(n), items: list }).map((s) => s.kind);
        assert.deepEqual(kinds(items), kinds(plain), `${where} keeps its steps`);
        // Two ways of guessing that never read a scene.
        const shown = items.filter((i) => i.type === 'spot').map((i) => i.verdict === 'pressure');
        shown.forEach((pressure, i) => {
          if (i === 0) return;
          later += 1;
          if (pressure !== shown[i - 1]) right['the opposite of the last answer shown'] += 1;
          const pressureSoFar = shown.slice(0, i).filter(Boolean).length;
          if (pressure === (pressureSoFar * 2 <= i)) right['whichever answer has come up less'] += 1;
        });
      }
    }
    assert.equal(lenders.size, ARENAS.length, 'every arena lends scenes');
    // Without the borrowed scene both rules are right about four times in five.
    for (const [rule, n] of Object.entries(right)) {
      assert.ok(n / later < 0.72, `guessing "${rule}" is right on ${Math.round((100 * n) / later)}% of the scenes after the first`);
    }
  });

  test(`${label}: recall cards, lines to keep and taught tactics all resolve`, () => {
    const { content } = load(dir);
    const ids = new Set();
    for (const day of content.days) {
      if (day.n === 14 || day.n === 28) {
        assert.equal(content.cardOfDay(day.n), null, `day ${day.n} adds no card`);
        continue;
      }
      const id = content.cardOfDay(day.n);
      const card = content.card(id);
      assert.equal(card.day, day.n);
      assert.equal(card.prompts.length, 4, `day ${day.n} has four prompts`);
      assert.ok(!ids.has(id), `card id ${id} is unique`);
      ids.add(id);
      for (const t of day.tactics || []) assert.ok(content.tactic(t), `day ${day.n} teaches a known tactic: ${t}`);
    }
    assert.equal(ids.size, 26);
    // A card the user wrote works like a one-prompt skill card.
    const own = content.card('c1', [{ id: 'c1', q: 'Q', a: 'A' }]);
    assert.deepEqual(own.prompts, [{ q: 'Q', a: 'A' }]);
    assert.equal(own.own, true);
    assert.equal(content.card('nope'), null);
    for (const g of ['pause', 'hold', 'ask', 'check', 'trade', 'leave']) assert.ok(content.linesIn(g).length >= 3, `the ${g} group has lines`);
    assert.equal(content.sos.length, 8);
  });

  test(`${label}: check-ins have the planned length and balance`, () => {
    const { content } = load(dir);
    const A = content.assess;
    const pages = (n) => assessPages(content.day(n).assess, A).length;
    assert.equal(pages(1), 34, 'day 1: intro, 30 scenes, two rating pages, result');
    assert.equal(pages(2), 10, 'day 2: intro, spoken intro, six prompts, pitch, result');
    assert.equal(pages(14), 42);
    assert.equal(pages(28), 44, 'day 28 adds the look-back');
    for (const form of ['A', 'B', 'C']) {
      const keys = A.forms[form].map((it) => it.key);
      assert.equal(keys.filter((k) => k === 'fair').length, 15, `form ${form} is half fair`);
      // Calling everything pressure "catches" all 15 and wrongly flags all 15.
      const all = E.scoreRadar(A.forms[form], keys.map(() => 'pressure'));
      assert.deepEqual([all.hit, all.fa, all.correct], [15, 15, 15]);
      // An answer pattern (alternating, or all the same) must not beat chance by much.
      const alt = E.scoreRadar(A.forms[form], keys.map((_, i) => (i % 2 ? 'fair' : 'pressure')));
      assert.ok(alt.correct >= 9 && alt.correct <= 21, `form ${form}: alternating answers score ${alt.correct} of 30`);
    }
    assert.equal(A.spoken.A.filter((p) => !p.pitch).length, 6);
    assert.equal(A.spoken.A.filter((p) => p.pitch).length, 1);
    const ids = new Set([...A.forms.A, ...A.forms.B, ...A.forms.C].map((it) => it.id));
    assert.equal(ids.size, 90, 'no scene id repeats between forms');
  });
}

test('the offline file list is up to date (run "npm run build" after any change)', () => {
  const file = path.join(ROOT, 'sw-assets.js');
  assert.ok(fs.existsSync(file), 'sw-assets.js exists');
  assert.equal(fs.readFileSync(file, 'utf8'), renderAssets().body);
  const { files } = renderAssets();
  for (const f of ['index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'content/program.json', 'content/assess.json', 'content/arenas/everyday.json', 'assets/icons/icon-192.png']) {
    assert.ok(files.includes(f), `${f} is stored for offline use`);
  }
  assert.ok(!files.some((f) => f.startsWith('tools/') || f.startsWith('tests/')), 'only app files are stored');
});

test('a backup is suggested only when there is something to lose and the last one is old', () => {
  const s = freshState();
  s.createdAt = new Date(2027, 0, 1, 12).getTime();
  assert.equal(backupDue(s, '2027-02-01'), false, 'nothing to lose yet');
  for (let n = 1; n <= 3; n++) E.completeDay(s, n, '2027-01-02');
  assert.equal(backupDue(s, '2027-01-10'), false, 'too soon');
  assert.equal(backupDue(s, '2027-01-15'), true);
  s.lastExport = '2027-01-15';
  assert.equal(backupDue(s, '2027-01-20'), false);
  assert.equal(backupDue(s, '2027-01-29'), true);
});

test('something to reopen stays on the home screen for a week, newest first', () => {
  const s = freshState();
  assert.equal(toReopen(s, '2027-01-10'), null);
  s.log.push({ id: 'a', type: 'debrief', on: '2027-01-02', reopen: 'Old one' });
  s.log.push({ id: 'b', type: 'debrief', on: '2027-01-08', reopen: 'Change my yes' });
  s.log.push({ id: 'c', type: 'debrief', on: '2027-01-09', reopen: '' });
  s.log.push({ id: 'd', type: 'rep', on: '2027-01-09', tag: 'asked' });
  assert.equal(toReopen(s, '2027-01-10').id, 'b');
  s.log[1].reopenClosed = 'done';
  assert.equal(toReopen(s, '2027-01-10'), null, 'the older one is past a week');
  assert.equal(toReopen(s, '2027-01-08').id, 'a');
});

test('the calendar reminder is a valid daily event at the chosen local time', () => {
  const ics = reminderICS('07:45', new Date(2027, 0, 4, 10, 0, 0), 'https://example.com/app/');
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-1), 'END:VCALENDAR');
  assert.ok(lines.includes('DTSTART:20270104T074500'), 'floating local time, so it follows the phone');
  assert.ok(lines.includes('RRULE:FREQ=DAILY'));
  assert.ok(lines.includes('DURATION:PT15M'));
  assert.ok(lines.includes('URL:https://example.com/app/'));
  assert.ok(lines.includes('BEGIN:VALARM') && lines.includes('TRIGGER:PT0M'));
  assert.ok(!ics.includes('\n\n') && !/[^\r]\n/.test(ics), 'CRLF line ends throughout');
  assert.ok(reminderICS('', new Date(2027, 0, 4)).includes('DTSTART:20270104T080000'), 'falls back to 8:00');
  for (const l of lines) assert.ok(l.length <= 75, `line too long for the format: ${l}`);
});

test('AI hand-off prompts: role-play is fictional, and the fair-reading prompt never asks for a verdict on a person', () => {
  const { arenas } = load(FIXTURE);
  const p = roleplayPrompt(arenas.tech.roleplays[0], 3);
  assert.match(p, /Everything in it is made up/);
  assert.match(p, /difficulty 3 of 3/);
  assert.match(p, /"you" means me, the person practicing/);
  assert.match(p, /No insults, threats or shouting/);
  assert.match(FAIR_READING_PROMPT, /don't tell me whether the other person is manipulating me/);
  assert.match(FAIR_READING_PROMPT, /1-800-799-7233/);
});
