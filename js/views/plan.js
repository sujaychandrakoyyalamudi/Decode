// The 28-day overview and a single day's page.

import { html, inline, prose, bind, subHead, lessonCard, emptyState } from '../ui.js';
import { icon } from '../icons.js';
import * as E from '../engine.js';
import { shortDay } from '../dates.js';
import { missionLogSheet } from '../shared.js';

const HAPPENED_WORD = { no: 'did not happen', partly: 'partly happened', yes: 'happened' };

export function plan(ctx) {
  const { state, content, today } = ctx;
  const st = E.programStatus(state, today);
  const body = html`
    <div class="scroll">
      ${subHead({ title: 'The 28 days', back: '/today' })}
      <p class="sub" style="margin:0 2px 18px">
        Four weeks, one skill a day. Each day opens when the one before it is done. Finished days can be reread and run again.
      </p>
      ${content.weeks.map((w) => {
        const days = content.days.filter((d) => d.week === w.n);
        const done = days.filter((d) => E.isDayDone(state, d.n)).length;
        return html`
          <section class="section w${w.n}" style="margin-top:22px">
            <div class="week-head">
              <div>
                <div class="eyebrow accent">Week ${w.n} · ${w.tag || ''}</div>
                <h2 class="h-m">${w.name}</h2>
              </div>
              <span class="cap num">${done}/${days.length}</span>
            </div>
            ${w.blurb ? html`<p class="sub" style="margin:0 2px 12px">${w.blurb}</p>` : ''}
            <div class="list">
              ${days.map((d) => {
                const isDone = E.isDayDone(state, d.n);
                const isNow = st.day === d.n;
                const open = E.isDayOpen(state, d.n);
                return html`
                  <button class="day-row ${isDone ? 'done' : ''} ${isNow ? 'now' : ''} ${!open ? 'locked' : ''}" data-go="/day/${d.n}">
                    <span class="day-badge">${isDone ? icon('check') : d.n}</span>
                    <span class="grow">
                      <span class="li-title">${d.title}</span><br />
                      <span class="li-sub">${d.skill}</span>
                    </span>
                    <span class="li-end">${!open ? icon('lock') : icon('chevR')}</span>
                  </button>
                `;
              })}
            </div>
          </section>
        `;
      })}
    </div>
  `;
  return { body };
}

export function dayDetail(ctx) {
  const { state, content, today } = ctx;
  const n = Number(ctx.params[0]);
  const day = content.day(n);
  if (!day) return { redirect: '/plan' };
  const wk = content.week(day.week);
  const open = E.isDayOpen(state, n);
  const done = E.isDayDone(state, n);
  const rec = state.days[n];
  const mission = state.missions[n];
  const st = E.programStatus(state, today);
  const waits = !done && st.day === n && st.restToday;

  let main;
  if (!open) {
    main = emptyState('lock', `Day ${n} is not open yet`, `Finish day ${n - 1} first. The order matters: each day builds on the one before.`);
  } else if (!done) {
    main = html`
      <div class="card hero">
        <div class="eyebrow accent">${rec?.startedOn ? 'In progress' : 'Up next'}</div>
        <p class="hero-goal" style="margin-top:6px">${inline(day.goal)}</p>
        <button class="btn primary block" data-go="/session/${n}">${rec?.startedOn ? 'Continue' : waits ? 'Start early' : 'Start'} ${icon('arrowR')}</button>
        ${waits ? html`<p class="cap center mt-s">You already did a session today. One day at a time sticks better.</p>` : ''}
      </div>
    `;
  } else {
    main = html`
      <div class="chips">
        <span class="chip acc">${icon('check')} Done ${rec?.doneOn ? shortDay(rec.doneOn) : ''}</span>
        ${day.care ? html`<button class="chip" data-go="/help">${icon('heart')} Help</button>` : ''}
      </div>

      ${(day.lesson || []).map((c) => html`<div class="card mt-m">${lessonCard(c)}</div>`)}

      ${day.carry ? html`<div class="card tint mt-m"><div class="eyebrow accent">The line to keep</div><p class="carry mt-s">“${day.carry}”</p></div>` : ''}

      ${day.card
        ? html`
            <div class="section">
              <div class="section-head"><h2 class="h-s">Recall card · ${day.card.skill}</h2></div>
              <div class="list">
                ${day.card.prompts.map(
                  (c) => html`
                    <div class="entry">
                      <div class="h-s" style="font-weight:600">${inline(c.q)}</div>
                      <div class="sub mt-s">${prose(c.a)}</div>
                    </div>
                  `
                )}
              </div>
              <p class="cap mt-s">One of these comes up at each review, at growing gaps, so you recall the skill and not one question.</p>
            </div>
          `
        : ''}

      ${day.mission
        ? html`
            <div class="section">
              <div class="section-head"><h2 class="h-s">Mission</h2></div>
              <div class="card">
                <div class="h-s">${day.mission.title}</div>
                <p class="sub mt-s">${inline(day.mission.do)}</p>
                ${mission?.status === 'done'
                  ? html`
                      <div class="chips mt-m">
                        <span class="chip acc">${icon('check')} Done</span>
                        ${mission.happened ? html`<span class="chip">Feared outcome: ${HAPPENED_WORD[mission.happened] || mission.happened}</span>` : ''}
                      </div>
                      ${mission.note ? html`<p class="sub mt-s">“${mission.note}”</p>` : ''}
                    `
                  : mission?.status === 'planned'
                    ? html`<button class="btn accent small mt-m" data-a="did">${icon('check')} I did it</button>`
                    : html`<p class="cap mt-m">${
                          mission?.status === 'none' ? "It didn't come up. You can still do it and log it." : mission?.status === 'dropped' ? 'Let go. You can still do it and log it.' : 'Not planned.'
                        }</p>
                        <button class="btn quiet small mt-s" data-a="did">Log it as done</button>`}
              </div>
            </div>
          `
        : ''}

      <button class="btn quiet block mt-l" data-go="/session/${n}">${icon('refresh')} Run this day again</button>
    `;
  }

  const body = html`
    <div class="scroll w${day.week}">
      ${subHead({ title: `Day ${n}`, back: '/plan' })}
      <div class="eyebrow accent" style="margin:0 2px">Week ${day.week} · ${wk ? wk.name : ''}</div>
      <h1 class="h-xl" style="margin:6px 2px 4px">${day.title}</h1>
      <p class="sub" style="margin:0 2px 18px">${day.skill}</p>
      ${main}
    </div>
  `;

  return {
    body,
    mount(root) {
      return bind(root, {
        did: () => missionLogSheet(ctx, n, () => ctx.refresh()),
      });
    },
  };
}
