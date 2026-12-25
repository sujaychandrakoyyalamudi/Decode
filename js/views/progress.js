// Progress: what happened with real people first, check-ins second, in-app practice last.

import { html, bind, pageHead, subHead, ring, plural, emptyState, openSheet, toast, haptic, confirmSheet, $, beyond, olderButton, showOlder } from '../ui.js';
import { icon } from '../icons.js';
import * as E from '../engine.js';
import { relativeDay, shortDay } from '../dates.js';
import { repSheet, missionLogSheet } from '../shared.js';
import { uid } from '../store.js';

function trendBars(points) {
  const max = Math.max(...points.map((p) => p.value || 0), 1);
  return html`
    <div class="bars">
      ${points.map(
        (p) => html`
          <div class="bar ${p.value ? '' : 'zero'}">
            <b>${p.value || ''}</b>
            <i style="height:${p.value ? Math.max(4, (p.value / max) * 62) : 3}px"></i>
            <span>${p.label}</span>
          </div>
        `
      )}
    </div>
  `;
}

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const HAPPENED_WORD = { no: "didn't happen", partly: 'partly happened', yes: 'happened' };
const meanOf = (o) => E.mean(Object.values(o || {}));
const one = (x) => (x == null ? '–' : x.toFixed(1));

function countsCard(state, today) {
  const blocks = E.repBlocks(state, today);
  const key = blocks.find((b) => b.key);
  const rest = blocks.filter((b) => !b.key);
  const compared = key.before != null;
  const mark = (b) => {
    if (b.change === 'same') return '';
    const good = (b.change === 'up') === (b.dir === 'up');
    return html`<span class="chip ${good ? 'acc' : 'ev-weak'}">${b.change === 'up' ? 'more' : 'fewer'}</span>`;
  };
  return html`
    <div class="card w4" id="counts-card">
      <div class="row between top">
        <div>
          <div class="eyebrow accent">The key number</div>
          <div class="h-s mt-s">${key.label} ${mark(key)}</div>
          <div class="cap mt-s">Last four weeks${compared ? ` · ${key.before} in the four before` : ''}. This one should fall.</div>
        </div>
        <div class="stat-num">${key.now}</div>
      </div>
      <div class="count-table mt-m">
        <div class="count-head"><span class="grow"></span><span>Last 4 wks</span>${compared ? html`<span>4 before</span>` : ''}</div>
        ${rest.map(
          (b) => html`
            <div class="count-line">
              <span class="grow">${b.label} ${mark(b)}</span>
              <span class="num">${b.now}</span>
              ${compared ? html`<span class="num dim">${b.before}</span>` : ''}
            </div>
          `
        )}
      </div>
      <p class="cap mt-m">
        Counts swing by luck from week to week. So the only comparison here is four weeks against the four before, and a change is marked only when it is at least half again.
        ${compared ? '' : 'The comparison starts once you have four weeks behind you.'}
      </p>
      <button class="btn quiet small block mt-m" data-a="rep">${icon('plus')} Count something you did</button>
    </div>
  `;
}

function predictionCard(state) {
  const ps = E.predictionStats(state);
  const log = E.predictionLog(state).slice(-4).reverse();
  if (!ps.n) {
    return html`
      <div class="card" id="prediction-card">
        <div class="h-s">What you expected, and what happened</div>
        <p class="sub mt-s">
          Before each mission you write what "badly" would look like and how likely it is. Afterward you say whether it happened. The comparison builds up here.
        </p>
      </div>
    `;
  }
  const expected = Math.round(ps.expected * 10);
  return html`
    <div class="card" id="prediction-card">
      <div class="h-s">What you expected, and what happened</div>
      <p class="mt-s" style="font-size:1.04rem;line-height:1.45">
        You've made <strong>${plural(ps.n, 'prediction')}</strong>. On average you gave the bad outcome <strong>${expected} in 10</strong>. It happened
        <strong>${ps.bad === 0 ? 'zero times' : times(ps.bad)}</strong>${ps.partly ? `, and partly ${times(ps.partly)}` : ''}.
      </p>
      ${ps.n < 8 ? html`<p class="cap mt-s">Fewer than eight predictions is only a start. Keep writing them down before you act.</p>` : ''}
      <div class="count-table mt-m">
        ${log.map(
          (p) => html`
            <div class="count-line">
              <span class="grow">${p.fear || (p.source === 'mission' ? `Day ${p.n} mission` : 'A conversation')}</span>
              <span class="cap">${p.odds} in 10 · ${HAPPENED_WORD[p.happened]}</span>
            </div>
          `
        )}
      </div>
      <p class="cap mt-m">The aim is to act while nervous. Nerves are allowed to stay.</p>
    </div>
  `;
}

function checkinCard(state, today) {
  const list = state.assessments;
  if (!list.length) {
    return html`<div class="card">
      ${emptyState('scale', 'No check-in yet', 'Day 1 opens with the first one, before any teaching, so later ones have something honest to compare with.')}
    </div>`;
  }
  const withRadar = list.filter((a) => a.radar);
  const firstRadar = withRadar[0];
  const lastRadar = withRadar[withRadar.length - 1];
  const ch = withRadar.length > 1 ? E.radarChange(firstRadar.radar, lastRadar.radar) : null;
  const withConf = list.filter((a) => a.confidence);
  const lookBack = [...list].reverse().find((a) => a.then);
  const guard = E.suspicionGuard(state, today);
  const spoken = list.filter((a) => a.spoken);
  const lastSet = spoken.length ? spoken[spoken.length - 1].spoken.set : null;
  const sameSet = spoken.filter((a) => a.spoken.set === lastSet);
  const dipped = withConf.length > 1 && meanOf(withConf[withConf.length - 1].confidence) < meanOf(withConf[0].confidence);

  return html`
    <div class="card w3" id="checkin-card">
      ${withRadar.length
        ? html`
            <div class="h-s">Fair or pressure, 30 scenes</div>
            <div class="count-table mt-s">
              <div class="count-head"><span class="grow"></span><span>Caught</span><span>Wrongly flagged</span></div>
              ${withRadar.map(
                (a) => html`
                  <div class="count-line">
                    <span class="grow">Day ${a.day}</span>
                    <span class="num">${a.radar.hit}/${a.radar.hit + a.radar.miss}</span>
                    <span class="num">${a.radar.fa}/${a.radar.fa + a.radar.cr}</span>
                  </div>
                `
              )}
            </div>
            <p class="cap mt-s">
              ${ch
                ? ch.real
                  ? `From day ${firstRadar.day} to day ${lastRadar.day}: ${Math.abs(ch.delta)} ${ch.delta > 0 ? 'more' : 'fewer'} right out of 30, which is more than luck usually produces.`
                  : `From day ${firstRadar.day} to day ${lastRadar.day} the change is ${Math.abs(ch.delta)} out of 30. Anything under ${E.RADAR_NOISE} can happen by luck, so read it as no clear change.`
                : 'Two numbers on purpose. Calling everything pressure would catch all 15 and wrongly flag all 15.'}
            </p>
            ${guard
              ? html`<div class="banner warn mt-m" id="guard-note">${icon('alert')}<div>
                  On day ${guard.day} you flagged ${guard.flagged} of ${guard.fair} fair requests. Extra fair-or-pressure practice is paused for
                  ${plural(guard.left, 'more day')}, because more of it would feed that habit. When unsure, asking one question is the better move.
                </div></div>`
              : ''}
          `
        : ''}

      ${spoken.length
        ? html`
            <div class="h-s ${withRadar.length ? 'mt-l' : ''}">Out loud, six prompts and a pitch</div>
            <div class="count-table mt-s">
              <div class="count-head"><span class="grow"></span><span>Self-checks</span><span>Pitch</span></div>
              ${spoken.map(
                (a) => html`
                  <div class="count-line">
                    <span class="grow">Day ${a.day} <span class="cap">set ${a.spoken.set}</span></span>
                    <span class="num">${a.spoken.total}/${a.spoken.max}</span>
                    <span class="num">${a.spoken.pitch != null ? `${a.spoken.pitch}/${a.spoken.pitchMax}` : '–'}</span>
                  </div>
                `
              )}
            </div>
            <p class="cap mt-s">
              ${sameSet.length > 1 ? `Days ${sameSet.map((a) => a.day).join(' and ')} used the same prompts, so those compare directly. ` : ''}You scored these yourself. A
              friend's ear is a better judge than yours.
            </p>
          `
        : ''}

      ${withConf.length
        ? html`
            <div class="h-s ${withRadar.length || spoken.length ? 'mt-l' : ''}">How sure you are, ten situations</div>
            <div class="count-table mt-s">
              ${withConf.map((a) => html`<div class="count-line"><span class="grow">Day ${a.day}</span><span class="num">${one(meanOf(a.confidence))} / 10</span></div>`)}
              ${lookBack
                ? html`<div class="count-line"><span class="grow">Day 1, looking back from day ${lookBack.day}</span><span class="num">${one(meanOf(lookBack.then))} / 10</span></div>`
                : ''}
            </div>
            <p class="cap mt-s">
              ${dipped ? 'A dip often means you now see what the task involves. ' : ''}These are your own ratings. They can rise without anything changing, so read them next to the
              counts above.
            </p>
          `
        : ''}
    </div>
  `;
}

function practiceCard(state, today) {
  const total = E.sumActivity(state);
  const first = E.radar(total.spot1);
  const pooled = first.pressure + first.fair;
  const trend = E.weeklyTrend(state, today, 6);
  const cards = Object.keys(state.srs).length;
  const due = E.dueRecall(state, today, 999).length;
  return html`
    <div class="card" id="practice-card">
      <div class="stat-grid">
        <div class="stat"><div class="stat-num">${total.say.n + total.reply.n}</div><div class="stat-label">Replies said out loud</div></div>
        <div class="stat"><div class="stat-num">${cards}</div><div class="stat-label">Recall cards${due ? ` · ${due} due` : ''}</div></div>
      </div>
      <div class="h-s mt-l">First answers, fair or pressure</div>
      ${pooled >= E.RADAR_POOL
        ? html`
            <div class="count-table mt-s">
              <div class="count-line"><span class="grow">Pressure caught</span><span class="num">${first.caught} of ${first.pressure}</span></div>
              <div class="count-line"><span class="grow">Fair asks wrongly flagged</span><span class="num">${first.flagged} of ${first.fair}</span></div>
              ${first.unclear
                ? html`<div class="count-line"><span class="grow">Asked first when it was unclear</span><span class="num">${total.spot1.ambOk} of ${first.unclear}</span></div>`
                : ''}
            </div>
            <p class="cap mt-s">Only the first time you met each scene counts. Second tries are practice, not measurement.</p>
          `
        : html`<p class="cap mt-s">${pooled} first answers so far. The split appears at ${E.RADAR_POOL}, because smaller samples swing too much to read.</p>`}
      <div class="h-s mt-l">Session days per week</div>
      <div class="mt-m">${trendBars(trend.map((w, i) => ({ value: w.days, label: i === trend.length - 1 ? 'this wk' : shortDay(w.end) })))}</div>
      <p class="cap mt-s">Shown so you can see your rhythm. It is not a score, and there is no streak.</p>
    </div>
  `;
}

export function progress(ctx) {
  const { state, content, today } = ctx;
  const st = E.programStatus(state, today);
  const ms = E.missionStats(state, today);
  const sessions = E.sessionDays(state, today, 14);
  const gone = ms.dropped + ms.lapsed;

  const body = html`
    <div class="scroll">
      ${pageHead({ eyebrow: 'The honest numbers', title: 'Progress' })}

      <div class="card">
        <div class="row">
          ${ring(st.doneCount / E.TOTAL_DAYS, { size: 72, stroke: 7, label: `${st.doneCount}` })}
          <div class="grow">
            <div class="h-m">${st.phase === 'complete' ? 'All 28 days done' : `${plural(st.doneCount, 'day')} of ${E.TOTAL_DAYS} done`}</div>
            <div class="sub">${plural(sessions, 'session day')} in the last 14</div>
          </div>
        </div>
        <div class="grid28 mt-m" aria-label="The 28 days">
          ${content.days.map((d) => {
            const done = E.isDayDone(state, d.n);
            return html`<button class="cell w${d.week} ${done ? 'done' : ''} ${st.day === d.n ? 'now' : ''}" data-go="/day/${d.n}" aria-label="Day ${d.n}${done ? ', done' : ''}">${d.n}</button>`;
          })}
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">With real people</h2><span class="cap">the numbers that matter</span></div>
        ${countsCard(state, today)}
        <div class="mt-m">${predictionCard(state)}</div>
        <button class="card tap mt-m w2" data-go="/progress/missions">
          <div class="row between">
            <div>
              <div class="h-s">Missions</div>
              <div class="sub mt-s">${ms.done} done${ms.open ? ` · ${ms.open} open` : ''}${ms.none ? ` · ${ms.none} didn't come up` : ''}${gone ? ` · ${gone} let go` : ''}</div>
            </div>
            ${icon('chevR')}
          </div>
        </button>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Check-ins</h2><span class="cap">days 1, 2, 14 and 28</span></div>
        ${checkinCard(state, today)}
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Practice in the app</h2><span class="cap">the least important</span></div>
        ${practiceCard(state, today)}
      </div>

      <div class="section">
        <div class="list">
          <button class="li" data-go="/progress/journal">
            <span class="li-icon">${icon('pencil')}</span>
            <span class="grow"><span class="li-title">Journal</span><br /><span class="li-sub">${plural(state.log.length, 'entry', 'entries')}: counts, conversations, work log, notes</span></span>
            <span class="li-end">${icon('chevR')}</span>
          </button>
          <button class="li" data-go="/settings">
            <span class="li-icon">${icon('download')}</span>
            <span class="grow"><span class="li-title">Back up your data</span><br /><span class="li-sub">Everything lives on this phone only</span></span>
            <span class="li-end">${icon('chevR')}</span>
          </button>
        </div>
      </div>
      <p class="cap center mt-l" style="padding:0 12px">
        Left out on purpose: streaks, points, minutes, badges and any single score. None of them would change what you do next.
      </p>
    </div>
  `;

  return {
    body,
    mount(root) {
      return bind(root, { rep: () => repSheet(ctx, () => ctx.refresh()) });
    },
  };
}

// ------------------------------------------------------------------ journal

const TYPE = {
  rep: { label: 'Count', cls: 'ev-strong' },
  debrief: { label: 'Conversation', cls: 'ev-moderate' },
  credit: { label: 'Work log', cls: 'ev-practice' },
  note: { label: 'Note', cls: '' },
};

function entryText(e) {
  if (e.type === 'rep') return `${E.repLabel(e.tag)}${e.text ? `: ${e.text}` : ''}`;
  if (e.type === 'credit') return `${e.text}${e.impact ? ` (${e.impact})` : ''}`;
  if (e.type === 'debrief') {
    return [e.title, e.what, e.again ? `Again: ${e.again}` : '', e.redo ? `Next time: “${e.redo}”` : '', e.reopen ? `To reopen: ${e.reopen}` : ''].filter(Boolean).join('\n');
  }
  return e.text || '';
}

const JOURNAL_ROWS = 100;

export function journal(ctx) {
  const { state, store, today } = ctx;
  const entries = state.log.slice().reverse();
  const body = html`
    <div class="scroll">
      ${subHead({ title: 'Journal', back: '/progress', right: html`<button class="icon-btn" data-a="add" aria-label="Add a note">${icon('plus')}</button>` })}
      ${entries.length
        ? html`
            <div class="list">
              ${entries.map(
                (e, i) => html`
                  <div class="entry"${beyond(i, JOURNAL_ROWS)}>
                    <div class="entry-meta">
                      <span class="chip ${TYPE[e.type]?.cls || ''}">${TYPE[e.type]?.label || 'Entry'}</span>
                      <span class="row" style="gap:2px">
                        <span class="cap">${relativeDay(e.on, today)}</span>
                        <button class="icon-btn" style="width:34px;height:34px" data-a="del" data-id="${e.id}" aria-label="Delete entry">${icon('trash')}</button>
                      </span>
                    </div>
                    <div class="entry-text">${entryText(e)}</div>
                  </div>
                `
              )}
            </div>
            ${olderButton(entries.length, JOURNAL_ROWS)}
          `
        : emptyState('pencil', 'Your journal is empty', 'Counts, conversations and work-log entries collect here. Add a free note with the plus button.')}
      <p class="cap center mt-l" style="padding:0 12px">Use initials for people. The journal is part of your backup file.</p>
    </div>
  `;
  return {
    body,
    mount(root) {
      return bind(root, {
        older: (el) => showOlder(root, el, JOURNAL_ROWS),
        add: () => {
          const sheet = openSheet({
            title: 'Add a note',
            content: html`
              <label class="field">
                <span>Something you noticed today</span>
                <textarea class="input" id="note-text" rows="4" placeholder="Someone who was straight with me. A question that helped. Something I'd do differently."></textarea>
              </label>
            `,
            actions: [
              { id: 'save', label: 'Save note', kind: 'primary' },
              { id: 'cancel', label: 'Cancel', kind: 'ghost' },
            ],
            onAction: (id, el) => {
              if (id !== 'save') return true;
              const text = $('#note-text', el).value.trim();
              if (!text) {
                toast('Write something first');
                return false;
              }
              store.update((s) => {
                s.log.push({ id: uid('n'), at: Date.now(), on: today, type: 'note', text });
              });
              ctx.refresh();
              return true;
            },
          });
          setTimeout(() => $('#note-text', sheet.el)?.focus(), 350);
        },
        del: async (el) => {
          const ok = await confirmSheet({ title: 'Delete this entry?', yes: 'Delete', danger: true });
          if (!ok) return;
          haptic();
          store.update((s) => {
            const entry = s.log.find((x) => x.id === el.dataset.id);
            s.log = s.log.filter((x) => x.id !== el.dataset.id);
            // A conversation entry can own a recall card; remove that too.
            if (entry?.card) {
              s.cards = s.cards.filter((c) => c.id !== entry.card);
              delete s.srs[entry.card];
            }
          });
          ctx.refresh();
        },
      });
    },
  };
}

// ----------------------------------------------------------------- missions

const STATUS = {
  done: { label: 'Done', cls: 'ev-strong' },
  planned: { label: 'Open', cls: 'ev-moderate' },
  none: { label: "Didn't come up", cls: 'ev-practice' },
  dropped: { label: 'Let go', cls: 'ev-practice' },
};

export function missions(ctx) {
  const { state, content, today } = ctx;
  const rows = Object.entries(state.missions)
    .map(([n, m]) => ({ n: Number(n), ...m }))
    .sort((a, b) => b.n - a.n);
  const stats = E.missionStats(state, today);
  const body = html`
    <div class="scroll w2">
      ${subHead({ title: 'Missions', back: '/progress' })}
      <div class="stat-grid three">
        <div class="stat"><div class="stat-num">${stats.done}</div><div class="stat-label">Done</div></div>
        <div class="stat"><div class="stat-num">${stats.none}</div><div class="stat-label">Didn't come up</div></div>
        <div class="stat"><div class="stat-num">${stats.dropped + stats.lapsed}</div><div class="stat-label">Let go</div></div>
      </div>
      <p class="cap mt-m" style="padding:0 2px">
        A mission is one small thing with a real person. Compare what you feared with what happened. Whether you felt calm is not the measure.
      </p>
      <div class="section">
        ${rows.length
          ? html`
              <div class="list">
                ${rows.map((m) => {
                  const d = content.day(m.n);
                  // A plan older than a few days is no longer asked about, so it is shown as let go.
                  const s = m.status === 'planned' && E.missionExpired(m, today) ? STATUS.dropped : STATUS[m.status] || STATUS.planned;
                  return html`
                    <div class="entry">
                      <div class="entry-meta">
                        <span class="cap">Day ${m.n}</span>
                        <span class="chip ${s.cls}">${s.label}</span>
                      </div>
                      <div class="h-s" style="font-weight:600">${d?.mission?.title || 'Mission'}</div>
                      ${m.then ? html`<p class="sub mt-s">${E.planSentence(m)}</p>` : ''}
                      ${m.fear
                        ? html`<p class="cap mt-s">Feared: ${m.fear}${Number.isFinite(m.odds) ? ` (${m.odds} in 10)` : ''}${m.happened ? `. It ${HAPPENED_WORD[m.happened]}.` : ''}</p>`
                        : ''}
                      ${m.note ? html`<p class="entry-text mt-s">“${m.note}”</p>` : ''}
                      ${m.status !== 'done' ? html`<button class="btn quiet small mt-s" data-a="did" data-n="${m.n}">${icon('check')} I did it</button>` : ''}
                    </div>
                  `;
                })}
              </div>
            `
          : emptyState('target', 'No missions yet', 'Each day ends with one small thing to do with a real person. They collect here.')}
      </div>
    </div>
  `;
  return {
    body,
    mount(root) {
      return bind(root, { did: (el) => missionLogSheet(ctx, Number(el.dataset.n), () => ctx.refresh()) });
    },
  };
}
