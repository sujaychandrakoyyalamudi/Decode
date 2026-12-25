// End-to-end check in a phone-sized browser: first run, the day-1 check-in, a
// full drill day, the tools, the midpoint and final check-ins, every screen,
// backup and restore, and offline use. Fails on any console error.
//
//   node tools/e2e.mjs [--content dir] [--shots dir] [--scale 1] [--port 4317]
//
// --content  serve another content folder (for example a synthetic fixture)
// --shots    save a screenshot of every screen into this folder

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { render as renderAssets } from './build-sw.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const contentDir = arg('content');
const shotsDir = arg('shots');
const scale = Number(arg('scale', '1'));
const PORT = Number(arg('port', '4317'));
// Served from a sub-folder, as on GitHub Pages, so a path that only works at
// the top of a site fails here.
const SUBPATH = '/Decode';
const BASE = `http://127.0.0.1:${PORT}${SUBPATH}/`;

// iPhone 16 Pro: 402 x 874 points. The insets imitate the Home Screen app,
// where the page runs under the status bar and above the home indicator.
const VIEWPORT = { width: 402, height: 874 };
const INSETS = ':root{--sat:59px !important;--sab:34px !important}';

if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

// With another content folder, the offline file list has to describe that folder.
const overrides = contentDir ? { '/sw-assets.js': renderAssets({ content: path.resolve(contentDir) }).body } : null;
const server = await startServer({ port: PORT, content: contentDir, overrides, base: SUBPATH });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: VIEWPORT,
  deviceScaleFactor: scale,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  colorScheme: 'dark',
  permissions: ['clipboard-read', 'clipboard-write'],
});
const page = await context.newPage();

const problems = [];
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
page.on('response', (r) => {
  if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`);
});
// Nothing may leave the device: every request must go to the app's own origin.
const foreign = [];
page.on('request', (r) => {
  if (!r.url().startsWith(BASE) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) foreign.push(r.url());
});

// The session player ignores taps for a moment after its controls change, so
// that a double tap cannot answer a screen nobody has read. Wait that out.
{
  const proto = Object.getPrototypeOf(page.locator('body'));
  const click = proto.click;
  proto.click = async function (...args) {
    await page.waitForFunction(() => !document.querySelector('[data-settling]'), null, { timeout: 5000 });
    return click.apply(this, args);
  };
}

let shotN = 0;
async function shot(name) {
  if (!shotsDir) return;
  await page.waitForTimeout(350);
  shotN += 1;
  await page.screenshot({ path: path.join(shotsDir, `${String(shotN).padStart(2, '0')}-${name}.png`) });
}
const tap = async (sel) => {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: 'visible', timeout: 5000 });
  await loc.click();
};
const visible = (sel) => page.locator(sel).first().isVisible();
const text = (sel) => page.locator(sel).first().innerText();
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('decode.state.v1')));
const hash = () => page.evaluate(() => location.hash);
const goto = async (route) => {
  await page.evaluate((r) => {
    location.hash = `#${r}`;
  }, route);
  await page.waitForTimeout(250);
};
const step = (msg) => console.log(`  · ${msg}`);
const install = () => page.addStyleTag({ content: INSETS });
const reload = async () => {
  await page.reload();
  await install();
  await page.waitForSelector('.screen');
};
const setDate = async (y, m, d, h = 9) => {
  await page.clock.setFixedTime(new Date(y, m - 1, d, h, 0, 0));
  await reload();
};
const sheetGone = () => page.waitForSelector('.sheet', { state: 'detached', timeout: 5000 });

/** Nothing on the screen may be wider than the phone. */
async function noSideScroll(where) {
  const wide = await page.evaluate(() => {
    const out = [];
    const w = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('#view *')) {
      if (el.closest('.scale, .chips.scroll-x, .day-strip')) continue;
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > w + 1 || r.left < -1)) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out.slice(0, 4);
  });
  assert.deepEqual(wide, [], `${where}: content runs off the side of the screen`);
}

/** Finishes days in the stored state, as if they had been done on the given dates. */
async function completeDays(from, to, firstDate) {
  await page.evaluate(
    async ({ from, to, firstDate }) => {
      const E = await import('./js/engine.js');
      const D = await import('./js/dates.js');
      window.__decode.store.update((s) => {
        for (let n = from; n <= to; n++) {
          const on = D.addDays(firstDate, n - from);
          E.startDay(s, n, on, s.profile.arena);
          const card = n === 14 || n === 28 ? null : `d${String(n).padStart(2, '0')}`;
          E.completeDay(s, n, on, [card]);
          E.finishSet(s, on, 12);
        }
      });
    },
    { from, to, firstDate }
  );
}

/**
 * Works through whatever the session player is showing until it reaches the
 * wrap screen. radar(i, key) chooses the answer to check-in scene i.
 */
/**
 * interrupt: a day number. The session is then left twice and reopened, once
 * while the feedback on a judged scene is showing and once with the mission
 * plan half filled in. Nothing may be counted twice, and nothing typed may be lost.
 */
async function playSession({ shots = false, label = 'session', radar = (i) => (i % 3 ? 'fair' : 'pressure'), interrupt = 0 } = {}) {
  const left = { judged: false, mission: false };
  const leaveAndReturn = async () => {
    await tap('[data-a="exit"]');
    await page.waitForSelector('.page-head');
    await tap(`[data-go="/session/${interrupt}"]`);
    await page.waitForSelector('.player');
    await page.waitForTimeout(200);
  };
  const seen = new Set();
  const once = async (key, name) => {
    if (!shots || seen.has(key)) return;
    seen.add(key);
    await shot(`${label}-${name || key}`);
  };
  let radarI = 0;
  let spotI = 0;
  const said = [];
  for (let guard = 0; guard < 600; guard++) {
    await page.waitForTimeout(40);
    if (await visible('.done-mark')) return { said };
    const eyebrows = await page.locator('.step-label .eyebrow').allInnerTexts().catch(() => []);
    const name = (eyebrows.join(' ') || 'start').trim();
    const key = name
      .toLowerCase()
      .replace(/\d+/g, '')
      .replace(/[^a-z]+/g, '-');
    await once(key);
    if (guard % 7 === 0) await noSideScroll(`${label} "${name}"`);

    // Order matters: the most specific control first.
    if (await visible('[data-a="begin"]')) await tap('[data-a="begin"]');
    else if (await visible('.duo [data-a="ans"]')) {
      await tap(`.duo [data-a="ans"][data-v="${radar(radarI)}"]`);
      radarI += 1;
    } else if (await visible('[data-item] [data-a="scale"]')) {
      const groups = await page.locator('[data-item]').count();
      for (let g = 0; g < groups; g++) {
        await page
          .locator('[data-item]')
          .nth(g)
          .locator('[data-a="scale"]')
          .nth(3 + ((g + radarI) % 5))
          .click();
      }
      await once(`${key}-rated`);
      await tap('[data-a="go"]');
    } else if ((await visible('.player [data-a="check"]')) && !(await visible('.player .check.on'))) {
      await page.locator('.player [data-a="check"]').nth(0).click();
      await page.locator('.player [data-a="check"]').nth(1).click();
      await once(`${key}-checked`);
    } else if (await visible('[data-a="go"]')) {
      if (await visible('#radar-result, #spoken-result, #conf-result')) await once('result', 'checkin-result');
      await tap('[data-a="go"]');
    } else if (await visible('[data-a="grade"]')) {
      await once('recall-back');
      await page.locator('[data-a="grade"]').nth(2).click();
    } else if (await visible('.bar [data-a="flip"], .player-bar [data-a="flip"]')) await tap('.player-bar [data-a="flip"]');
    else if (await visible('[data-a="show"]')) {
      await tap('[data-a="show"]');
      await once(`${key}-revealed`);
    } else if (await visible('.trio [data-a="say"]')) {
      // Rotate through the answers so every branch of the feedback is exercised.
      const options = await page.locator('.trio [data-a="say"]').count();
      await page
        .locator('.trio [data-a="say"]')
        .nth(spotI % options)
        .click();
      spotI += 1;
      await once(`${key}-judged`);
      if (interrupt && !left.judged) {
        left.judged = true;
        await page.waitForSelector('.verdict');
        const before = await state();
        await leaveAndReturn();
        const after = await state();
        const day = String(interrupt);
        assert.deepEqual([after.days[day].step, after.days[day].sub], [before.days[day].step, before.days[day].sub], 'leaving on the feedback keeps the place after the judged scene');
        assert.ok(!(await visible('.verdict')), 'the judged scene is not shown again');
      }
    } else if (await visible('.player-bar [data-a="said"]')) {
      await tap('.player-bar [data-a="said"]');
      await once(`${key}-said`);
    } else if (await visible('.opts [data-a="pick"]:not([disabled])')) {
      await page.locator('.opts [data-a="pick"]').nth(0).click();
      await once(`${key}-picked`);
    } else if (await visible('.player-bar [data-a="start"]')) await tap('.player-bar [data-a="start"]');
    else if (await visible('.player-bar [data-a="done"]')) {
      await once(`${key}-running`);
      if (await visible('#say-text')) {
        await page.locator('#say-text').fill('Let me check and get back to you by three.');
        said.push(key);
      }
      await tap('.player-bar [data-a="done"]');
    } else if (await visible('[data-a="commit"]')) {
      await page.locator('#m-fear').fill('They get annoyed and say so.');
      await tap('[data-scale="odds"] [data-v="7"]');
      await once('mission-filled');
      assert.equal(await page.locator('#m-fear').inputValue(), 'They get annoyed and say so.', 'choosing the odds keeps what was typed');
      if (interrupt && !left.mission) {
        left.mission = true;
        await leaveAndReturn();
        await page.waitForSelector('[data-a="commit"]');
        assert.equal(await page.locator('#m-fear').inputValue(), 'They get annoyed and say so.', 'the half-written plan is still there after leaving');
        assert.ok(await visible('[data-scale="odds"] [data-v="7"].on'), 'and so is the chosen number');
      }
      await tap('[data-a="commit"]');
    } else if (await visible('.player-bar [data-a="next"]')) await tap('.player-bar [data-a="next"]');
    else throw new Error(`The session player is stuck on "${name}"`);
  }
  throw new Error('The session did not finish');
}

try {
  // A fixed clock makes day arithmetic testable: 10:00 on a Monday.
  await page.clock.install({ time: new Date(2027, 0, 4, 10, 0, 0) });
  const assess = JSON.parse(fs.readFileSync(path.join(contentDir || path.join(ROOT, 'content'), 'assess.json'), 'utf8'));

  console.log('First run');
  await page.goto(BASE);
  await install();
  await page.waitForSelector('.welcome');
  assert.equal(await hash(), '#/welcome', 'a new user lands on the welcome flow');
  await shot('welcome-1');
  await tap('[data-a="next"]');
  await shot('welcome-2');
  await tap('[data-a="next"]');
  await tap('[data-a="arena"][data-id="tech"]');
  await shot('welcome-3-arena');
  await tap('[data-a="next"]');
  await tap('[data-a="why"]');
  await page.locator('#name-input').fill('Sam');
  await shot('welcome-4-why');
  await tap('[data-a="next"]');
  await shot('welcome-5-time');
  await tap('[data-a="next"]');
  await page.waitForSelector('.page-head');
  assert.equal(await hash(), '#/today');
  let s = await state();
  assert.equal(s.profile.onboarded, true);
  assert.equal(s.profile.arena, 'tech');
  assert.equal(s.profile.name, 'Sam');
  step('onboarding saved the profile');
  await shot('today-new');
  await noSideScroll('today');

  console.log('Day 1: the starting line');
  await goto('/gym');
  assert.ok(!(await visible('[data-go="/gym/run/mixed"]')), 'the gym has nothing to offer before the first drills');
  await goto('/today');
  await tap('[data-go="/session/1"]');
  await page.waitForSelector('.player');
  await playSession({ shots: true, label: 'day1' });
  await shot('day1-wrap');
  s = await state();
  assert.equal(s.days['1'].doneOn, '2027-01-04', 'day 1 is marked done');
  assert.equal(s.days['1'].arena, 'tech');
  assert.deepEqual(Object.keys(s.srs), ['d01'], 'the day card entered the recall deck');
  assert.equal(s.srs.d01.due, '2027-01-05');
  assert.equal(s.activity['2027-01-04'].sets, 1);
  assert.equal(s.missions['1'].status, 'planned');
  assert.equal(s.missions['1'].odds, 7);
  assert.equal(s.missions['1'].fear, 'They get annoyed and say so.');
  assert.equal(s.assessments.length, 1, 'the starting line was recorded once');
  const base = s.assessments[0];
  assert.equal(base.radar.total, 30);
  assert.equal(base.radar.hit + base.radar.miss, 15);
  assert.equal(base.radar.fa + base.radar.cr, 15);
  assert.equal(Object.keys(base.confidence).length, 10);
  assert.ok(base.radar.correct <= 23, 'the test answers leave room to improve');
  const spots = s.activity['2027-01-04'].spot;
  assert.equal(spots.hit + spots.miss + spots.fa + spots.cr, 0, 'a check-in is not counted as practice');
  step(`day 1 recorded: caught ${base.radar.hit}/15, wrongly flagged ${base.radar.fa}/15`);
  await tap('[data-a="finish"]');
  await page.waitForSelector('.page-head');
  await shot('today-after-day1');
  assert.ok(await visible('[data-a="early"]'), 'the next day waits until tomorrow');
  assert.ok(await visible('#open-mission [data-a="did"]'), 'the open mission is offered for logging');

  console.log('Mission log');
  await tap('#open-mission [data-a="did"]');
  await page.waitForSelector('.sheet');
  assert.match(await text('.sheet'), /They get annoyed and say so\./, 'the prediction is shown back');
  await tap('.sheet [data-seg="happened"] [data-v="no"]');
  await page.locator('#mission-note').fill('Said it. Nothing bad happened.');
  await shot('mission-log-sheet');
  await tap('.sheet [data-id="save"]');
  await sheetGone();
  s = await state();
  assert.equal(s.missions['1'].status, 'done');
  assert.equal(s.missions['1'].happened, 'no');
  assert.equal(s.missions['1'].odds, 7, 'the prediction is kept as written');
  assert.ok(!(await visible('#open-mission')), 'a logged mission leaves the home screen');
  step('mission logged against the prediction made beforehand');

  console.log('Day 2: spoken check, recall and the first drills');
  await setDate(2027, 1, 5);
  await goto('/today');
  await shot('today-day2');
  await tap('[data-go="/session/2"]');
  await page.waitForSelector('.player');
  await tap('[data-a="begin"]');
  await page.waitForTimeout(200);
  // Leave during the check-in and come back: the position must be kept.
  await tap('[data-a="go"]');
  await tap('[data-a="go"]');
  await page.waitForTimeout(150);
  await tap('[data-a="exit"]');
  await page.waitForSelector('.page-head');
  s = await state();
  assert.ok(s.days['2'].startedOn && !s.days['2'].doneOn);
  const resumeAt = [s.days['2'].step, s.days['2'].sub];
  assert.deepEqual(resumeAt, [1, 2], 'the position inside the check-in was saved');
  assert.match(await text('.hero'), /Continue/);
  await tap('[data-go="/session/2"]');
  await page.waitForSelector('.player');
  await page.waitForTimeout(200);
  s = await state();
  assert.deepEqual([s.days['2'].step, s.days['2'].sub], resumeAt, 'the session resumes where it stopped');
  const day2 = await playSession({ shots: true, label: 'day2', interrupt: 2 });
  await shot('day2-wrap');
  s = await state();
  assert.equal(s.days['2'].doneOn, '2027-01-05');
  assert.equal(s.assessments.length, 2);
  assert.equal(s.assessments[1].spoken.set, 'A');
  assert.equal(s.assessments[1].spoken.max, 30, 'six prompts, five checks each');
  assert.equal(s.assessments[1].spoken.pitchMax, 5);
  const a2 = s.activity['2027-01-05'];
  assert.equal(a2.recall.n, 1, "yesterday's card came back");
  assert.equal(s.srs.d01.reps, 1);
  assert.ok(a2.say.n >= 2 && a2.reply.n >= 1, 'spoken drills were recorded');
  const judged = a2.spot.hit + a2.spot.miss + a2.spot.fa + a2.spot.cr + a2.spot.askP + a2.spot.askF + a2.spot.ambOk + a2.spot.ambNo;
  assert.equal(judged, 3, "three scenes were judged: the day's two and a borrowed one");
  assert.deepEqual(a2.spot, a2.spot1, 'all of them were first answers');
  assert.ok(day2.said.length >= 1, 'the say drill offers a text box');
  assert.equal(s.missions['2'].status, 'planned');
  assert.ok(!s.days['2'].plan, 'the plan draft is cleared once the mission is set');
  assert.equal(s.missions['2'].fear, 'They get annoyed and say so.');
  // One scene of the day is borrowed from another arena, so the answers cannot be read off their order.
  const scenes = Object.keys(s.items).filter((id) => /-02-p\d$/.test(id));
  assert.equal(scenes.length, 3, `day 2 shows three scenes (${scenes.join(', ')})`);
  assert.ok(scenes.some((id) => !id.startsWith('tech-') && !id.startsWith('every-')), 'one of them comes from another arena');
  step('day 2 opened, left three times, resumed each time, and completed');
  // The phone may reload a page left in the background. A finished session must not start again.
  const doneActivity = JSON.stringify(a2);
  await reload();
  assert.equal(await hash(), '#/today', 'a reload on the finished screen opens Today');
  s = await state();
  assert.equal(JSON.stringify(s.activity['2027-01-05']), doneActivity, 'and nothing is counted a second time');
  step('a reload on the finished screen does not replay the day');

  console.log('Every screen');
  const routes = [
    ['/plan', 'plan'],
    ['/day/1', 'day-done'],
    ['/day/3', 'day-next'],
    ['/day/9', 'day-locked'],
    ['/gym', 'gym'],
    ['/gym/roleplay', 'roleplay'],
    ['/library', 'library'],
    ['/library/core', 'core'],
    ['/library/tactics', 'tactics'],
    ['/library/lines', 'lines'],
    ['/library/myths', 'myths'],
    ['/library/resources', 'resources'],
    ['/tools', 'tools'],
    ['/tools/sos', 'sos'],
    ['/tools/check', 'check'],
    ['/tools/prebrief', 'prebrief'],
    ['/tools/prebrief/new', 'prebrief-new'],
    ['/tools/debrief', 'debrief'],
    ['/tools/receipts', 'work-log'],
    ['/tools/breathe', 'breathe'],
    ['/tools/voice', 'voice'],
    ['/progress', 'progress'],
    ['/progress/journal', 'journal'],
    ['/progress/missions', 'missions'],
    ['/settings', 'settings'],
    ['/help', 'help'],
  ];
  for (const [route, name] of routes) {
    await goto(route);
    await page.waitForSelector('.screen');
    assert.equal(await hash(), `#${route}`, `${route} is a real route`);
    assert.ok(!(await visible('.empty .h-s:has-text("Something went wrong")')), `${route} rendered`);
    await noSideScroll(route);
    await shot(name);
  }
  const tactics = JSON.parse(fs.readFileSync(path.join(contentDir || path.join(ROOT, 'content'), 'tactics.json'), 'utf8')).tactics;
  const extras = JSON.parse(fs.readFileSync(path.join(contentDir || path.join(ROOT, 'content'), 'extras.json'), 'utf8'));
  for (const t of tactics) {
    await goto(`/library/tactic/${t.id}`);
    assert.match(await text('.screen'), new RegExp(t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `tactic ${t.id} rendered`);
  }
  await noSideScroll('tactic detail');
  await shot('tactic-detail');
  for (const c of extras.sos) {
    await goto(`/tools/sos/${c.id}`);
    assert.equal(await hash(), `#/tools/sos/${c.id}`);
    await noSideScroll(`sos ${c.id}`);
  }
  await shot('sos-detail');
  for (let n = 1; n <= 28; n++) {
    await goto(`/day/${n}`);
    assert.match(await text('.screen'), new RegExp(`Day ${n}\\b`), `day ${n} detail rendered`);
  }
  await goto('/library/tactics');
  await page.locator('#q').fill(tactics[3].name.slice(0, 6));
  await page.waitForTimeout(150);
  assert.ok((await page.locator('#results [data-go]').count()) >= 1, 'tactic search finds something');
  await goto('/nonsense/route');
  assert.ok(await visible('.page-head'), 'an unknown address falls back to Today');
  step(`${routes.length} screens, ${tactics.length} tactics, ${extras.sos.length} tight-spot cards and 28 day pages rendered`);

  console.log('Tools write real data');
  await goto('/tools/check');
  assert.match(await text('#reading'), /ask/i);
  await tap('[data-a="trip"][data-id="speed"]');
  await tap('[data-a="trip"][data-id="fog"]');
  await page.waitForTimeout(100);
  assert.match(await text('#reading'), /pause/i, 'two checks tripped means pause and check');
  await tap('[data-a="trip"][data-id="secrecy"]');
  await tap('[data-a="money"]');
  await page.waitForTimeout(100);
  assert.match(await text('#reading'), /leave|walk away|stop/i, 'secrecy plus money means leave');
  await shot('check-leave');
  await tap('[data-a="ai"]');
  await page.waitForSelector('.sheet');
  const fairHref = await page.locator('.sheet a[data-a="open"]').first().getAttribute('href');
  assert.ok(!fairHref.includes('?q='), 'a prompt about a real situation is never put in a link');
  await shot('check-ai-sheet');
  await tap('.sheet [data-id="close"]');
  await sheetGone();

  await goto('/tools/prebrief/new');
  await page.locator('[data-f="title"]').fill('Friday handover with M.');
  await page.locator('[data-f="goal"]').fill('Not take the weekend shift.');
  await page.locator('[data-f="open"]').fill("I can't take Friday. I can cover Monday morning.");
  await page.locator('[data-f="fear"]').fill('M. sighs and says I am not a team player.');
  await tap('[data-scale="odds"] [data-v="8"]');
  await tap('[data-a="test"]');
  await tap('[data-a="rehearse"]');
  await page.waitForSelector('.sheet');
  const rehearseHref = await page.locator('.sheet a[data-a="open"]').first().getAttribute('href');
  assert.ok(!rehearseHref.includes('?q='), 'text the user typed is never put in a link');
  await tap('.sheet [data-id="close"]');
  await sheetGone();
  await tap('[data-a="save"]');
  await page.waitForSelector('.sheet');
  await shot('prebrief-saved');
  await tap('.sheet [data-id="ok"]');
  await sheetGone();
  s = await state();
  assert.equal(s.prebriefs.length, 1);
  assert.equal(s.prebriefs[0].odds, 8);
  const planId = s.prebriefs[0].id;

  await goto(`/tools/debrief/${planId}`);
  assert.match(await text('#plan-card'), /8 out of 10/);
  await page.locator('#db-what').fill('M. asked me to take Friday. I said no and offered Monday.');
  await tap('[data-seg="happened"] [data-v="partly"]');
  await page.locator('#db-again').fill('I offered a trade instead of an excuse.');
  await page.locator('#db-redo').fill("I can't take Friday. Monday morning works.");
  await page.locator('#db-reopen').fill('Tell M. the Monday offer still stands.');
  await shot('debrief-filled');
  await tap('[data-a="save"]');
  await page.waitForTimeout(400);
  s = await state();
  const deb = s.log.filter((e) => e.type === 'debrief');
  assert.equal(deb.length, 1);
  assert.equal(deb[0].plan, planId);
  assert.equal(deb[0].odds, 8, 'the prediction travels with the write-up');
  assert.equal(deb[0].happened, 'partly');
  assert.equal(s.cards.length, 1, 'the sentence to redo became a recall card');
  assert.equal(s.srs[s.cards[0].id].due, '2027-01-06', 'and it is due tomorrow');

  await goto('/tools/receipts');
  await page.locator('#rc-text').fill('Fixed the checkout timeouts');
  await page.locator('#rc-impact').fill('Errors from 4% to 0.3%');
  await tap('[data-a="seen"][data-id="manager"]');
  await tap('[data-a="save"]');
  await page.waitForTimeout(300);

  await goto('/today');
  assert.ok(await visible('#reopen-card'), 'something to reopen is kept on the home screen');
  await shot('today-reopen');
  await tap('#reopen-card [data-a="reopened"]');
  await page.waitForTimeout(300);
  await tap('#week-card [data-a="rep"]');
  await page.waitForSelector('.sheet');
  await tap('.sheet [data-a="tag"][data-id="said-no"]');
  await shot('rep-sheet');
  await tap('.sheet [data-id="save"]');
  await sheetGone();
  s = await state();
  assert.equal(s.log.filter((e) => e.type === 'credit')[0].seen, 'manager');
  assert.deepEqual(s.log.filter((e) => e.type === 'rep').map((e) => e.tag).sort(), ['reopened', 'said-no']);
  assert.ok(!(await visible('#reopen-card')), 'a reopened conversation is closed');
  await goto('/progress');
  assert.match(await text('#prediction-card'), /2/, 'both predictions with an outcome are counted');
  await shot('progress-with-data');
  step('check, plan, write-up, work log and counts saved');

  console.log('Gym');
  await goto('/gym');
  await tap('[data-go="/gym/run/mixed"]');
  await page.waitForSelector('.player');
  await playSession({ label: 'gym' });
  await shot('gym-wrap');
  await tap('[data-a="finish"]');
  await page.waitForSelector('.page-head');
  s = await state();
  assert.equal(s.activity['2027-01-05'].sets, 2, 'the gym set counted');
  await goto('/gym/run/recall');
  await page.waitForSelector('.player');
  await playSession({ label: 'gym-recall' });
  await tap('[data-a="finish"]');
  await goto('/gym/roleplay');
  await tap('[data-a="open"]');
  await page.waitForSelector('.sheet');
  const rpHref = await page.locator('.sheet a[data-a="open"]').first().getAttribute('href');
  assert.ok(rpHref.startsWith('https://claude.ai/new?q='), 'a made-up role-play can be handed over in the link');
  await shot('roleplay-sheet');
  await tap('.sheet [data-a="copy"]');
  await page.waitForTimeout(200);
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /role-play/, 'the prompt was copied');
  await tap('.sheet [data-id="close"]');
  await sheetGone();
  step('a mixed set, a recall set and the role-play hand-off work');

  console.log('Back after a gap: the midpoint check-in');
  await completeDays(3, 13, '2027-01-06');
  await setDate(2027, 1, 21);
  await goto('/today');
  assert.ok(!(await visible('#open-mission')), 'a mission left open for more than three days is gone');
  assert.ok(await visible('#backup-nudge'), 'a backup is suggested after two weeks of data');
  await shot('today-day14');
  await tap('[data-go="/session/14"]');
  await page.waitForSelector('.player');
  assert.match(await text('.player'), /been away 5 days/, 'coming back after a gap is met without blame');
  await shot('day14-back');
  // Call everything pressure: every scene is "caught", and every fair ask is wrongly flagged.
  await playSession({ shots: true, label: 'day14', radar: () => 'pressure' });
  s = await state();
  assert.equal(s.days['14'].away, 5);
  assert.equal(s.days['14'].recall.length, 3, 'recall is shortened after a gap');
  const mid = s.assessments.find((a) => a.day === 14);
  assert.deepEqual([mid.radar.hit, mid.radar.fa], [15, 15]);
  assert.equal(mid.spoken.set, 'B');
  assert.ok(!s.srs.d14, 'a check-in day adds no recall card');
  await tap('[data-a="finish"]');
  await page.waitForSelector('.page-head');
  await goto('/progress');
  assert.ok(await visible('#guard-note'), 'the over-suspicion guard is explained');
  await shot('progress-guard');
  await goto('/gym');
  assert.match(await text('#spot-note'), /paused/);
  assert.ok(await page.locator('[data-go="/gym/run/spot"]').isDisabled(), 'extra fair-or-pressure practice is paused');
  await shot('gym-guard');
  await goto('/gym/run/spot');
  await page.waitForTimeout(300);
  assert.equal(await hash(), '#/gym', 'the paused drill cannot be opened by address either');
  step('gap handled, midpoint recorded, over-suspicion guard on');

  console.log('The final check-in');
  await completeDays(15, 27, '2027-01-22');
  await setDate(2027, 2, 4);
  await goto('/today');
  await tap('[data-go="/session/28"]');
  await page.waitForSelector('.player');
  const keysC = assess.forms.C.map((it) => it.key);
  await playSession({ shots: true, label: 'day28', radar: (i) => keysC[i] });
  await shot('day28-wrap');
  s = await state();
  const fin = s.assessments.find((a) => a.day === 28);
  assert.deepEqual([fin.radar.hit, fin.radar.fa, fin.radar.correct], [15, 0, 30]);
  assert.equal(fin.spoken.set, 'A', 'the final spoken check repeats the day 2 prompts');
  assert.equal(Object.keys(fin.then).length, 10, 'the look-back at day 1 was recorded');
  await tap('[data-a="finish"]');
  await page.waitForSelector('.page-head');
  assert.equal(await hash(), '#/progress', 'the last day ends on the progress screen');
  assert.ok(!(await visible('#guard-note')), 'a better check-in lifts the guard');
  assert.match(await text('#checkin-card'), /more than luck/i, 'a large change is called real');
  await shot('progress-complete');
  await goto('/today');
  assert.match(await text('.hero'), /All 28 days done/i);
  await noSideScroll('today complete');
  await shot('today-complete');
  await tap('[data-go="/quick"]');
  await page.waitForSelector('.player');
  await playSession({ label: 'quick' });
  await tap('[data-a="finish"]');
  await page.waitForSelector('.page-head');
  await goto('/session/5');
  await page.waitForSelector('.player');
  await playSession({ label: 'replay' });
  s = await state();
  assert.equal(s.days['5'].doneOn, '2027-01-08', 'replaying a day does not move the program');
  await tap('[data-a="finish"]');
  step('final check-in compared with day 1; quick set and replay work after the program');

  console.log('Arena switch, backup and restore');
  await goto('/gym');
  await tap('[data-a="arena"]');
  await tap('.sheet [data-a="pick"][data-id="sales"]');
  await sheetGone();
  s = await state();
  assert.equal(s.profile.arena, 'sales');
  const backup = await page.evaluate(() => window.__decode.store.exportText());
  assert.ok(JSON.parse(backup).state.days['2'].doneOn);
  await page.evaluate(() => window.__decode.store.reset());
  await reload();
  await page.waitForSelector('.welcome');
  await page.evaluate((t) => window.__decode.store.importText(t), backup);
  await reload();
  await page.waitForSelector('.page-head');
  s = await state();
  assert.equal(s.days['28'].doneOn, '2027-02-04', 'the backup restores progress');
  assert.equal(s.assessments.length, 4);
  assert.equal(s.profile.arena, 'sales');
  step('arena switched; export, erase and restore round-trip');

  console.log('Light theme and large text');
  await goto('/settings');
  await tap('[data-a="set"][data-k="theme"][data-v="light"]');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await shot('settings-light');
  for (const [route, name] of [['/today', 'today'], ['/progress', 'progress'], ['/library/core', 'core'], ['/tools', 'tools'], ['/help', 'help']]) {
    await goto(route);
    await shot(`${name}-light`);
  }
  await goto('/settings');
  await tap('[data-a="set"][data-k="textSize"][data-v="l"]');
  await page.waitForTimeout(200);
  for (const route of ['/today', '/progress', '/tools/check', '/library/tactics', '/gym', '/plan']) {
    await goto(route);
    await noSideScroll(`${route} with large text`);
  }
  await goto('/today');
  await shot('today-large-text');

  console.log('Offline');
  const hasWorker = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))]);
    return !!reg;
  });
  assert.ok(hasWorker, 'the offline worker installed');
  await reload();
  await context.setOffline(true);
  await reload();
  await page.waitForSelector('.page-head');
  for (const route of ['/library/tactics', '/gym', '/progress', '/tools/sos', '/help']) {
    await goto(route);
    assert.ok(!(await visible('.empty .h-s:has-text("Something went wrong")')), `${route} works offline`);
  }
  await goto('/quick');
  await page.waitForSelector('.player');
  assert.ok(await visible('.player-bar .btn, .trio .btn'), 'a practice set starts offline');
  await context.setOffline(false);
  step('the whole app works with the network off');

  assert.deepEqual(foreign, [], 'no request left the app');
  assert.deepEqual(problems, [], 'no console errors, failed requests or page errors');
  console.log(`\nAll end-to-end checks passed${shotsDir ? ` (${shotN} screenshots in ${shotsDir})` : ''}.`);
} catch (err) {
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'zz-failure.png') }).catch(() => {});
  console.error('\nFAILED:', err.message);
  if (problems.length) console.error(problems.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
