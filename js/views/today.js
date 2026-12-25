// The home screen: today's session, the open mission, this week's real-world
// counts and the tools for a conversation that is about to happen.

import { html, inline, bind, haptic, toast, confirmSheet, plural } from '../ui.js';
import { icon } from '../icons.js';
import * as E from '../engine.js';
import { partOfDay, weekdayShort, prettyDay, relativeDay, lastDays, diffDays, dayKey } from '../dates.js';
import { uid } from '../store.js';
import { arenaSheet, missionLogSheet, closeMission, repSheet } from '../shared.js';

function isStandalone() {
  return window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** A backup is suggested once there is something to lose and the last file is two weeks old. */
export function backupDue(state, today) {
  const worth = Object.values(state.days).filter((d) => d.doneOn).length >= 3 || state.log.length >= 5;
  if (!worth) return false;
  const since = state.lastExport || dayKey(new Date(state.createdAt));
  return diffDays(since, today) >= 14;
}

/** The newest thing the user wrote down to reopen, while it is still fresh. */
export function toReopen(state, today) {
  for (let i = state.log.length - 1; i >= 0; i--) {
    const e = state.log[i];
    if (e.type !== 'debrief' || !e.reopen || e.reopenClosed) continue;
    const age = diffDays(e.on, today);
    if (age >= 0 && age <= 7) return e;
  }
  return null;
}

export default function today(ctx) {
  const { state, content, today: t, app } = ctx;
  const st = E.programStatus(state, t);
  const recent = E.recentDays(state, t, 14);
  const sessions = recent.filter((d) => d.on).length;
  const trainedToday = recent[recent.length - 1].on;
  const open = E.openMission(state, Infinity, t);
  const due = E.dueRecall(state, t, 99).length;
  const reached = E.reachedDay(state);
  const name = state.profile.name;
  const day = st.day ? content.day(st.day) : null;
  const wk = day ? content.week(day.week) : null;
  const rec = st.day ? state.days[st.day] : null;
  const week = E.repCounts(state, lastDays(t, 7));
  const counted = E.REPS.filter((r) => r.key || week[r.id]);
  const reopen = toReopen(state, t);

  const conversationButtons = html`
    <div class="grid2">
      <button class="tile big w2" data-go="/tools/prebrief">
        <span class="li-icon">${icon('brief')}</span>
        <span><span class="tile-title">Before a conversation</span><br /><span class="tile-sub">Three minutes to prepare</span></span>
      </button>
      <button class="tile big w3" data-go="/tools/debrief">
        <span class="li-icon">${icon('pencil')}</span>
        <span><span class="tile-title">After a conversation</span><br /><span class="tile-sub">Facts first, then close it</span></span>
      </button>
    </div>
  `;

  let hero;
  if (st.phase === 'complete') {
    hero = html`
      <div class="card hero w4">
        <div class="eyebrow accent">All 28 days done</div>
        <h2 class="h-l hero-title">Now it's about real conversations</h2>
        <p class="hero-goal">The app is a preparation and debrief tool from here on, with five minutes of practice to keep the lines ready.</p>
        <div class="mt-m">${conversationButtons}</div>
        <button class="btn primary block mt-m" data-go="/quick">${trainedToday ? 'Another five minutes' : 'Five minutes of practice'} ${icon('arrowR')}</button>
        <p class="cap center mt-s">If this works, you'll need it less. That's the point.</p>
      </div>
    `;
  } else if (st.restToday) {
    const prev = content.day(st.day - 1);
    const prevMission = state.missions[prev.n]?.status;
    const restLine =
      prevMission === 'planned'
        ? 'The session is finished. The mission is the part that changes anything: do it with a real person, then tell the app how it went.'
        : prevMission === 'done'
          ? 'The session is finished and the mission is logged. That is the whole day.'
          : 'The session is finished. No mission is waiting from it. A new one comes with the next day.';
    hero = html`
      <div class="card hero w${prev.week}">
        <div class="hero-meta">
          <div class="eyebrow accent">Day ${prev.n} done</div>
          <span class="chip acc">${icon('check')} Today</span>
        </div>
        <h2 class="h-l hero-title">${prev.title}</h2>
        <p class="hero-goal">${restLine}</p>
        <button class="btn quiet block" data-a="early">Start day ${st.day} early</button>
        <p class="cap center mt-s">Day ${st.day}, "${day.title}", opens tomorrow.</p>
      </div>
    `;
  } else {
    const startLabel = st.started ? 'Continue' : st.phase === 'new' ? 'Start day 1' : "Start today's session";
    const stepCount = 8;
    const at = st.started ? Math.min(stepCount - 1, (rec?.step || 0) + 1) : 0;
    hero = html`
      <div class="card hero w${day.week}">
        <div class="hero-meta">
          <div class="eyebrow accent">Day ${day.n} of ${E.TOTAL_DAYS}${wk ? ` · ${wk.name}` : ''}</div>
          <span class="chip">${icon('clock')} ${day.minutes || 15} min</span>
        </div>
        <h2 class="h-l hero-title">${day.title}</h2>
        <p class="hero-goal">${inline(day.goal)}</p>
        ${st.started ? html`<div class="step-dots" aria-hidden="true">${Array.from({ length: stepCount }, (_, i) => html`<i class="${i < at ? 'on' : ''}"></i>`)}</div>` : ''}
        <button class="btn primary block" data-go="/session/${day.n}">${startLabel} ${icon('arrowR')}</button>
      </div>
    `;
  }

  const openDay = open ? content.day(open.n) : null;
  const showInstall = !isStandalone() && !state.seen.installHint;
  const canQuick = reached > 0 && !trainedToday && st.phase !== 'complete';
  const showBackup = backupDue(state, t) && state.seen.backupNudge !== t;

  const body = html`
    <div class="scroll">
      <header class="page-head">
        <div class="page-head-text">
          <div class="eyebrow">${prettyDay(t)}</div>
          <h1 class="h-xl">Good ${partOfDay()}${name ? html`,<br />${name}` : ''}</h1>
        </div>
        <div class="page-head-right">
          <button class="icon-btn solid" data-go="/help" aria-label="Help">${icon('heart')}</button>
          <button class="icon-btn solid" data-go="/settings" aria-label="Settings">${icon('settings')}</button>
        </div>
      </header>

      ${app.update.ready
        ? html`<button class="banner" data-a="update" style="width:100%;text-align:left;margin-bottom:14px">${icon('download')}<div class="grow"><strong>Update ready.</strong> Tap to load the new version.</div></button>`
        : ''}

      ${hero}

      ${open
        ? html`
            <div class="card mt-m w${openDay?.week || 1}" id="open-mission">
              <div class="row between">
                <div class="eyebrow accent">Your mission from day ${open.n}</div>
                <span class="li-icon" style="width:30px;height:30px">${icon('target')}</span>
              </div>
              <div class="h-s mt-s">${openDay?.mission?.title || 'Your mission'}</div>
              ${open.then ? html`<p class="sub mt-s">${E.planSentence(open)}</p>` : html`<p class="sub mt-s">${inline(openDay?.mission?.do || '')}</p>`}
              <button class="btn accent small block mt-m" data-a="did" data-n="${open.n}">${icon('check')} I did it</button>
              <div class="grid2 mt-s">
                <button class="btn quiet small" data-a="none" data-n="${open.n}">It didn't come up</button>
                <button class="btn quiet small" data-a="drop" data-n="${open.n}">Let it go</button>
              </div>
            </div>
          `
        : ''}

      ${reopen
        ? html`
            <div class="card mt-m w3" id="reopen-card">
              <div class="row between">
                <div class="eyebrow accent">To reopen</div>
                <span class="cap">${relativeDay(reopen.on, t)}</span>
              </div>
              <p class="mt-s" style="line-height:1.45">${reopen.reopen}</p>
              <p class="cap mt-s">Going back on a quick yes is allowed. One sentence is enough.</p>
              <div class="grid2 mt-m">
                <button class="btn accent small" data-a="reopened" data-id="${reopen.id}">${icon('check')} I reopened it</button>
                <button class="btn quiet small" data-a="unreopen" data-id="${reopen.id}">Let it go</button>
              </div>
            </div>
          `
        : ''}

      <button class="arena-pick mt-m" data-a="arena">
        <div>
          <div class="cap">Practice arena</div>
          <div class="h-s">${E.arenaName(state.profile.arena)}</div>
        </div>
        ${icon('swap')}
      </button>

      <div class="card mt-m" id="week-card">
        <div class="row between">
          <div class="eyebrow">This week, with real people</div>
          <button class="link" data-go="/progress">All counts</button>
        </div>
        <div class="count-list mt-s">
          ${counted.map(
            (r) => html`
              <div class="count-row ${r.key ? 'key' : ''}">
                <span class="count-num">${week[r.id] || 0}</span>
                <span class="grow">${r.label}${r.key ? html`<span class="cap"> · this one should fall</span>` : ''}</span>
              </div>
            `
          )}
        </div>
        <button class="btn quiet small block mt-m" data-a="rep">${icon('plus')} Count something you did</button>
        <div class="day-strip mt-m" aria-label="${plural(sessions, 'session day')} in the last 14 days">
          ${recent.map((d) => html`<i class="${d.on ? 'on' : ''} ${d.day === t ? 'now' : ''}" title="${weekdayShort(d.day)}"></i>`)}
        </div>
        <p class="cap mt-s">${plural(sessions, 'session day')} in the last 14. There is no streak to protect. A missed day costs nothing.</p>
      </div>

      ${canQuick
        ? html`
            <button class="tile wide mt-m" data-go="/quick">
              <span class="li-icon">${icon('bolt')}</span>
              <span class="grow"><span class="tile-title">Only five minutes today?</span><br /><span class="tile-sub">Recall, one spoken reply, two scenes.</span></span>
              ${icon('chevR')}
            </button>
          `
        : ''}

      ${due > 0 && st.restToday
        ? html`
            <button class="tile wide mt-m" data-go="/gym/run/recall">
              <span class="li-icon">${icon('refresh')}</span>
              <span class="grow"><span class="tile-title">${plural(due, 'card')} due for recall</span><br /><span class="tile-sub">Two minutes, out loud.</span></span>
              ${icon('chevR')}
            </button>
          `
        : ''}

      <div class="section">
        <div class="section-head"><h2 class="h-s">For a real conversation</h2></div>
        <div class="tiles">
          <button class="tile w1" data-go="/tools/sos">
            <span class="li-icon">${icon('sos')}</span>
            <span><span class="tile-title">I need a line now</span><br /><span class="tile-sub">The five moves</span></span>
          </button>
          <button class="tile w4" data-go="/tools/check">
            <span class="li-icon">${icon('scale')}</span>
            <span><span class="tile-title">Check a request</span><br /><span class="tile-sub">Five questions</span></span>
          </button>
          ${st.phase === 'complete'
            ? ''
            : html`
                <button class="tile w2" data-go="/tools/prebrief">
                  <span class="li-icon">${icon('brief')}</span>
                  <span><span class="tile-title">Before a conversation</span><br /><span class="tile-sub">Three minutes to prepare</span></span>
                </button>
                <button class="tile w3" data-go="/tools/debrief">
                  <span class="li-icon">${icon('pencil')}</span>
                  <span><span class="tile-title">After a conversation</span><br /><span class="tile-sub">Facts first, then close it</span></span>
                </button>
              `}
        </div>
      </div>

      ${state.profile.why
        ? html`<div class="card flat mt-l"><div class="eyebrow">What this is for</div><p class="carry mt-s">${state.profile.why}</p></div>`
        : ''}

      ${showBackup
        ? html`
            <div class="banner mt-m" id="backup-nudge">
              ${icon('download')}
              <div class="grow">
                <strong>Back up your progress.</strong> Everything lives only on this phone. A file in Files or iCloud Drive protects it.
                <div class="mt-s"><button class="link" data-go="/settings">Go to backup</button></div>
              </div>
              <button class="icon-btn" data-a="hideBackup" aria-label="Not now">${icon('x')}</button>
            </div>
          `
        : ''}

      ${showInstall
        ? html`
            <div class="banner warn mt-m">
              ${icon('download')}
              <div class="grow">
                <strong>Install Decode on your Home Screen.</strong>
                ${isIOS() ? 'In Safari tap Share, then "Add to Home Screen". Do this first: the installed app keeps its own progress.' : 'Use your browser menu and choose Install or Add to Home Screen.'}
              </div>
              <button class="icon-btn" data-a="hideInstall" aria-label="Dismiss">${icon('x')}</button>
            </div>
          `
        : ''}

      <div class="mt-l center stack tight">
        <button class="link" data-go="/plan">${icon('list')} See the whole 28-day plan</button>
        <button class="link quiet" data-go="/help">${icon('heart')} Help, and when this app is the wrong tool</button>
      </div>
    </div>
  `;

  return {
    body,
    mount(root) {
      return bind(root, {
        arena: () => arenaSheet(ctx, () => ctx.refresh()),
        did: (el) => missionLogSheet(ctx, Number(el.dataset.n), () => ctx.refresh()),
        none: (el) => {
          closeMission(ctx, Number(el.dataset.n), 'none');
          toast("Noted. Some days it doesn't come up.");
          ctx.refresh();
        },
        drop: async (el) => {
          const ok = await confirmSheet({
            title: 'Let this mission go?',
            body: "No reason needed. The next one is what counts.",
            yes: 'Let it go',
            no: 'Keep it open',
          });
          if (!ok) return;
          closeMission(ctx, Number(el.dataset.n), 'dropped');
          ctx.refresh();
        },
        rep: () => repSheet(ctx, () => ctx.refresh()),
        reopened: (el) => {
          haptic();
          ctx.store.update((s) => {
            const e = s.log.find((x) => x.id === el.dataset.id);
            if (e) e.reopenClosed = 'done';
            s.log.push({ id: uid('r'), at: Date.now(), on: ctx.today, type: 'rep', tag: 'reopened', text: '' });
          });
          toast('Counted: reopened something');
          ctx.refresh();
        },
        unreopen: (el) => {
          ctx.store.update((s) => {
            const e = s.log.find((x) => x.id === el.dataset.id);
            if (e) e.reopenClosed = 'dropped';
          });
          ctx.refresh();
        },
        early: async () => {
          const ok = await confirmSheet({
            title: `Start day ${st.day} now?`,
            body: 'You can. One day at a time works better, though: the gap between sessions is part of how this sticks.',
            yes: `Start day ${st.day}`,
            no: 'Wait for tomorrow',
          });
          if (ok) ctx.go(`/session/${st.day}`);
        },
        update: () => {
          toast('Updating…');
          if (app.update.apply) app.update.apply();
        },
        hideBackup: () => {
          haptic();
          ctx.store.update((s) => {
            s.seen.backupNudge = ctx.today;
          });
          ctx.refresh();
        },
        hideInstall: () => {
          haptic();
          ctx.store.update((s) => {
            s.seen.installHint = true;
          });
          ctx.refresh();
        },
      });
    },
  };
}
