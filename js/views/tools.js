// Tools for real conversations: right now, before and after.

import { html, inline, bind, setHTML, $, $$, pageHead, subHead, copyText, toast, haptic, confirmSheet, openSheet, plural, beyond, olderButton, showOlder } from '../ui.js';
import { icon } from '../icons.js';
import { uid } from '../store.js';
import { newCard } from '../srs.js';
import * as E from '../engine.js';
import { addDays, relativeDay, shortDay, lastDays, diffDays } from '../dates.js';
import { repSheet, aiSheet, scale11, segChoice, wireScales, HAPPENED, FAIR_READING_PROMPT, careLink } from '../shared.js';

const copyAct = async (el) => {
  const ok = await copyText(el.dataset.text);
  haptic();
  toast(ok ? 'Copied' : 'Could not copy');
};

const toggleCheck = (el) => {
  haptic();
  const on = !el.classList.contains('on');
  el.classList.toggle('on', on);
  el.setAttribute('aria-pressed', on ? 'true' : 'false');
  return on;
};

const sayLines = (lines) => html`
  <div class="say-list" style="margin-top:0">
    ${lines.map((l) => html`<button class="say-line" style="text-align:left" data-a="copy" data-text="${l}">“${l}”</button>`)}
  </div>
`;

// --------------------------------------------------------------------- home

export function tools(ctx) {
  const row = (path, ic, title, sub) => html`
    <button class="li" data-go="${path}">
      <span class="li-icon">${icon(ic)}</span>
      <span class="grow"><span class="li-title">${title}</span><br /><span class="li-sub">${sub}</span></span>
      <span class="li-end">${icon('chevR')}</span>
    </button>
  `;
  const body = html`
    <div class="scroll">
      ${pageHead({ eyebrow: 'For real conversations', title: 'Tools' })}

      <div class="section-head"><h2 class="h-s">Right now</h2></div>
      <div class="list w1">
        ${row('/tools/sos', 'sos', 'I need a line now', 'The five moves, and words for eight tight spots')}
        ${row('/tools/check', 'scale', 'Check a request', 'Five questions about the request, never the person')}
        ${row('/tools/breathe', 'wind', 'One-minute reset', 'Six slow breaths before you answer')}
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Around a conversation</h2></div>
        <div class="list w2">
          ${row('/tools/prebrief', 'brief', 'Before a conversation', 'What you want, your first sentence, your limit. Three minutes')}
          ${row('/tools/debrief', 'pencil', 'After a conversation', 'Facts first, one line to redo, then close it')}
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Keep the record</h2></div>
        <div class="list w3">
          <button class="li" data-a="rep">
            <span class="li-icon">${icon('plus')}</span>
            <span class="grow"><span class="li-title">Count something you did</span><br /><span class="li-sub">With a real person. These are the numbers that matter</span></span>
            <span class="li-end">${icon('chevR')}</span>
          </button>
          ${row('/tools/receipts', 'receipt', 'Work log', 'What you did and who knows, ready for review time')}
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Voice</h2></div>
        <div class="list w4">${row('/tools/voice', 'mic', 'Voice lab', 'Record one line, guess first, then listen')}</div>
      </div>

      <div class="mt-l center"><button class="link quiet" data-go="/help">${icon('heart')} Help, and when this app is the wrong tool</button></div>
    </div>
  `;
  return {
    body,
    mount(root) {
      return bind(root, { rep: () => repSheet(ctx) });
    },
  };
}

// ---------------------------------------------------------------------- SOS

export function sos(ctx) {
  const five = E.MOVES.filter((m) => m.id !== 'leave');
  const leave = E.MOVES.find((m) => m.id === 'leave');
  const body = html`
    <div class="scroll w1">
      ${subHead({ title: 'I need a line now', back: '/tools' })}
      <div class="card">
        <div class="eyebrow accent">The five moves</div>
        <div class="move-list mt-s">
          ${five.map(
            (m) => html`
              <button class="move-row" data-a="copy" data-text="${m.line}">
                <span class="move-name">${m.name}</span>
                <span class="move-line">“${m.line}”</span>
              </button>
            `
          )}
        </div>
        <p class="cap mt-m"><strong>${leave.name}.</strong> ${leave.does}</p>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">What is happening?</h2></div>
        <div class="list">
          ${ctx.content.sos.map(
            (s) => html`
              <button class="li" data-go="/tools/sos/${s.id}">
                <span class="grow"><span class="li-title">${s.title}</span><br /><span class="li-sub">${s.when}</span></span>
                <span class="li-end">${icon('chevR')}</span>
              </button>
            `
          )}
        </div>
      </div>
      <div class="card flat mt-l">
        <p class="sub">
          These lines assume the other person will accept a no. If someone frightens you, or you're being threatened, don't use them. Step away and
          <button class="link" data-go="/help">open Help</button>.
        </p>
      </div>
    </div>
  `;
  return {
    body,
    mount(root) {
      return bind(root, { copy: copyAct });
    },
  };
}

export function sosDetail(ctx) {
  const s = ctx.content.sos.find((x) => x.id === ctx.params[0]);
  if (!s) return { redirect: '/tools/sos' };
  const body = html`
    <div class="scroll w1">
      ${subHead({ title: 'Right now', back: '/tools/sos' })}
      <h1 class="h-l" style="margin:0 2px 16px">${s.title}</h1>
      <div class="card">
        <div class="stack">
          ${s.steps.map(
            (step, i) => html`
              <div class="sos-step">
                <span class="sos-n">${i + 1}</span>
                <p style="font-size:1.02rem;line-height:1.45">${inline(step)}</p>
              </div>
            `
          )}
        </div>
      </div>
      <div class="section">
        <div class="section-head"><h2 class="h-s">Say one of these</h2><span class="cap">tap to copy</span></div>
        ${sayLines(s.lines)}
      </div>
      ${s.after ? html`<div class="kv"><div class="eyebrow">Afterward</div><p>${inline(s.after)}</p></div>` : ''}
      <div class="grid2 mt-l">
        <button class="btn quiet" data-go="/tools/breathe">${icon('wind')} Reset</button>
        <button class="btn quiet" data-go="/tools/debrief">${icon('pencil')} Write it up after</button>
      </div>
      <div class="center mt-m">${careLink()}</div>
    </div>
  `;
  return {
    body,
    mount(root) {
      return bind(root, { copy: copyAct });
    },
  };
}

// ---------------------------------------------------------- check a request

const CHECK_STATEMENTS = {
  speed: "I'm being hurried, and nobody has said what happens if it waits",
  secrecy: "I'm being told not to check, or not to tell someone",
  fog: 'The ask, the cost or the proof is unclear',
  debt: "I'm being made to feel I owe something, or that I'm the one at fault",
  exit: 'Saying no, or later, comes with a penalty',
};

const READINGS = {
  ask: {
    title: 'None or one: treat it as fair',
    body: 'Most requests are fine, including urgent ones and emotional ones. If a part is unclear, ask about that part, then decide.',
    groups: ['ask'],
  },
  pause: {
    title: 'Two or more: pause and check',
    body: 'Move the answer to a time you choose. Then go to a source you trust, or get it in writing.',
    groups: ['pause', 'check'],
  },
  leave: {
    title: 'Secrecy plus money: leave',
    body: 'Stop here. Hang up, close the tab or walk away. Then reach the company or person through a number or address you already had. A real one will still be there.',
    groups: ['leave'],
  },
};

export function check(ctx) {
  const { content } = ctx;
  const tripped = new Set();
  let money = false;

  const reading = () => {
    const r = READINGS[E.readChecks([...tripped], { money })];
    const lines = r.groups.flatMap((g) => content.linesIn(g).slice(0, r.groups.length > 1 ? 2 : 3)).map((l) => l.text);
    return html`
      <div class="card tint">
        <div class="h-s">${r.title}</div>
        <p class="sub mt-s">${r.body}</p>
      </div>
      ${lines.length
        ? html`
            <div class="section">
              <div class="section-head"><h2 class="h-s">Words for it</h2><span class="cap">tap to copy</span></div>
              ${sayLines(lines)}
            </div>
          `
        : ''}
    `;
  };

  const body = html`
    <div class="scroll w3">
      ${subHead({ title: 'Check a request', back: '/tools' })}
      <p class="sub" style="margin:0 2px 14px">
        Check the request, not the person. You can't see intent, and you don't need to. Tap what is true of this ask.
      </p>
      <div class="checks">
        ${E.CHECKS.map(
          (c) => html`
            <button class="check" data-a="trip" data-id="${c.id}" aria-pressed="false">
              <span class="check-box">${icon('check')}</span>
              <span><strong>${c.name}.</strong> ${CHECK_STATEMENTS[c.id] || c.q}</span>
            </button>
          `
        )}
        <button class="check" data-a="money" aria-pressed="false">
          <span class="check-box">${icon('check')}</span>
          <span><strong>Money.</strong> It involves a payment, a password, a code or account details</span>
        </button>
      </div>
      <div class="mt-m" id="reading">${reading()}</div>
      <p class="cap mt-m" style="padding:0 2px">
        These are rules of thumb, not a detector. Plenty of fair requests are urgent, and some unfair ones are polite. Asking is almost never the wrong move.
      </p>
      <div class="card flat mt-m">
        <div class="h-s">Still turning it over?</div>
        <p class="sub mt-s">
          An AI can give you a second reading of something that already happened. This prompt asks it for an innocent reading and a less innocent one, and a reply that works
          under both. It never asks whether someone is manipulating you, because an AI hearing one side can't know that.
        </p>
        <button class="btn quiet block mt-m" data-a="ai">${icon('spark')} Get the prompt</button>
      </div>
      <div class="grid2 mt-m">
        <button class="btn ghost" data-go="/library/lines">More lines</button>
        <button class="btn ghost" data-go="/library/tactics">Look one up</button>
      </div>
    </div>
  `;
  return {
    body,
    mount(root) {
      const redraw = () => setHTML($('#reading', root), reading());
      return bind(root, {
        copy: copyAct,
        trip: (el) => {
          if (toggleCheck(el)) tripped.add(el.dataset.id);
          else tripped.delete(el.dataset.id);
          redraw();
        },
        money: (el) => {
          money = toggleCheck(el);
          redraw();
        },
        ai: () =>
          aiSheet(ctx, {
            title: 'A second reading',
            intro: 'You describe what happened inside your AI app, without names. Nothing you type here is sent anywhere.',
            prompt: FAIR_READING_PROMPT,
            note: 'Treat the answer as one more view. You know the people involved. The AI knows only what you tell it, and it tends to take your side.',
          }),
      });
    },
  };
}

// ---------------------------------------------------- before a conversation

const BRIEF_FIELDS = [
  { id: 'title', label: 'Who, and when? Initials are enough.', ph: 'M., one-on-one on Thursday', kind: 'input' },
  { id: 'goal', label: 'What do I want to leave with? One sentence.', ph: 'A yes to leading the next project, or a date for the decision', kind: 'area' },
  { id: 'theirs', label: 'What do they probably care about, and what will I ask to find out?', ph: 'The deadline. I will ask: what would make this easy to agree to?', kind: 'area' },
  { id: 'limit', label: "What won't I agree to today?", ph: 'Taking it on without something else moving', kind: 'area' },
  { id: 'open', label: 'My first sentence. The point comes first.', ph: 'I want to lead the next project, and here is how it helps the deadline.', kind: 'area' },
  { id: 'ifSay', label: 'If they say…', ph: 'You have too much on already.', kind: 'area' },
  { id: 'thenSay', label: "…then I'll say", ph: 'I can hand over the weekly report by Friday. What else would you need to see?', kind: 'area' },
  { id: 'fear', label: 'What would "badly" look like? Be specific.', ph: 'They say no and seem annoyed that I asked', kind: 'area' },
];

const debriefedPlans = (state) => new Set(state.log.filter((e) => e.type === 'debrief' && e.plan).map((e) => e.plan));

export function prebrief(ctx) {
  const done = debriefedPlans(ctx.state);
  const plans = ctx.state.prebriefs.slice().reverse();
  const body = html`
    <div class="scroll w2">
      ${subHead({ title: 'Before a conversation', back: '/tools' })}
      <div class="card tint">
        <div class="h-s">Three minutes now, so you aren't composing under pressure</div>
        <p class="sub mt-s">Decide what you want, your first sentence, your limit, and your answer to the pushback you already expect.</p>
        <button class="btn primary block mt-m" data-go="/tools/prebrief/new">${icon('plus')} New plan</button>
      </div>
      <div class="section">
        <div class="section-head"><h2 class="h-s">Saved plans</h2></div>
        ${plans.length
          ? html`
              <div class="list">
                ${plans.map(
                  (p) => html`
                    <div class="entry">
                      <button class="entry-main" data-go="/tools/prebrief/${p.id}">
                        <span class="li-title">${p.title || 'Untitled conversation'}</span>
                        <span class="li-sub">${p.goal || 'No goal written yet'}</span>
                      </button>
                      <div class="row between mt-s">
                        <span class="cap">${relativeDay(p.on, ctx.today)}</span>
                        ${done.has(p.id)
                          ? html`<span class="chip acc">${icon('check')} Closed</span>`
                          : html`<button class="link" data-go="/tools/debrief/${p.id}">It happened. Write it up ${icon('chevR')}</button>`}
                      </div>
                    </div>
                  `
                )}
              </div>
            `
          : html`<p class="sub" style="margin:0 2px">Nothing saved yet. Start with the next conversation you're slightly dreading.</p>`}
      </div>
    </div>
  `;
  return { body };
}

export function prebriefEdit(ctx) {
  const { store, state } = ctx;
  const id = ctx.params[0];
  const existing = id === 'new' ? null : state.prebriefs.find((p) => p.id === id);
  if (id !== 'new' && !existing) return { redirect: '/tools/prebrief' };
  const plan = existing || {};

  const body = html`
    <div class="scroll w2">
      ${subHead({
        title: existing ? 'Your plan' : 'New plan',
        back: '/tools/prebrief',
        right: existing ? html`<button class="icon-btn" data-a="del" aria-label="Delete plan">${icon('trash')}</button>` : '',
      })}
      <div class="stack">
        ${BRIEF_FIELDS.map(
          (f) => html`
            <label class="field">
              <span>${f.label}</span>
              ${f.kind === 'input'
                ? html`<input class="input" data-f="${f.id}" value="${plan[f.id] || ''}" placeholder="${f.ph}" autocomplete="off" maxlength="120" />`
                : html`<textarea class="input" data-f="${f.id}" rows="2" placeholder="${f.ph}">${plan[f.id] || ''}</textarea>`}
            </label>
          `
        )}
        <div>
          <div class="label">How likely is that? 0 is no chance, 10 is certain.</div>
          <div class="mt-s">${scale11('odds', Number.isFinite(plan.odds) ? plan.odds : null)}</div>
          <p class="cap mt-s">Written down now, so that afterward you can compare it with what happened.</p>
        </div>

        <div class="card flat">
          <div class="h-s">If you're asking for something, four tests</div>
          <div class="checks mt-s">
            ${E.TESTS.map(
              (t) => html`
                <button class="check" data-a="test" aria-pressed="false">
                  <span class="check-box">${icon('check')}</span><span><strong>${t.name}.</strong> ${t.q}</span>
                </button>
              `
            )}
          </div>
          <p class="cap mt-s">If one fails, change the ask, not the wording.</p>
        </div>

        <button class="btn primary block" data-a="save">Save plan</button>
        <button class="btn quiet block" data-a="rehearse">${icon('spark')} Rehearse it with an AI</button>
        <div class="center">${careLink()}</div>
      </div>
    </div>
  `;

  return {
    body,
    mount(root) {
      const values = wireScales(root, { odds: Number.isFinite(plan.odds) ? plan.odds : null });

      let savedId = existing ? existing.id : null;

      const read = () => {
        const out = {};
        $$('[data-f]', root).forEach((el) => {
          out[el.dataset.f] = el.value.trim();
        });
        out.odds = Number.isFinite(values.odds) ? values.odds : null;
        return out;
      };

      const save = () => {
        const data = read();
        if (!BRIEF_FIELDS.some((f) => data[f.id])) {
          toast('Write what you want to leave with first');
          return null;
        }
        let saved;
        store.update((s) => {
          // A second Save on a new plan updates the plan the first one stored.
          saved = savedId ? s.prebriefs.find((p) => p.id === savedId) : null;
          if (saved) Object.assign(saved, data);
          else {
            saved = { id: uid('p'), on: ctx.today, ...data };
            s.prebriefs.push(saved);
          }
        });
        savedId = saved.id;
        return saved;
      };

      return bind(root, {
        test: toggleCheck,
        save: () => {
          const saved = save();
          if (!saved) return;
          haptic();
          openSheet({
            title: 'Saved',
            content: html`
              ${saved.open ? html`<p class="carry">“${saved.open}”</p><p class="sub mt-s">Say your first sentence out loud twice.</p>` : html`<p class="sub">Your plan is saved.</p>`}
              <div class="card flat mt-m">
                <div class="h-s">Then put the phone away</div>
                <p class="sub mt-s">In the conversation, listen to them, not to yourself.</p>
              </div>
            `,
            actions: [{ id: 'ok', label: 'Done', kind: 'primary' }],
            onAction: () => {
              ctx.back('/tools/prebrief');
              return true;
            },
          });
        },
        rehearse: () => {
          const d = read();
          if (!d.goal) {
            toast('Write what you want to leave with first');
            return;
          }
          const prompt = [
            "Help me rehearse a conversation I'm preparing for. You play the other person. I've left out names.",
            '',
            `What I want to leave with: ${d.goal}`,
            d.theirs ? `What they probably care about: ${d.theirs}` : null,
            d.limit ? `What I won't agree to: ${d.limit}` : null,
            d.open ? `I plan to open with: "${d.open}"` : null,
            d.ifSay ? `Pushback I expect: "${d.ifSay}"` : null,
            '',
            'How to play it: one or two sentences per turn, then wait for me. Use the pushback I expect, then one objection I did not prepare for. Push back in ordinary ways. No insults, threats or shouting. Do not coach me during the scene, and do not give in because I sound unsure.',
            '',
            'When I say "pause", or after we have each spoken eight times, step out and give me feedback in under 120 words. Quote my best line. Quote the line that weakened me most and write a shorter version of it. Say whether my point was in my first sentence. Be accurate, not encouraging. If I say "stop", end the exercise.',
            '',
            'Start by reacting to my opening line as they would.',
          ]
            .filter((l) => l !== null)
            .join('\n');
          aiSheet(ctx, {
            title: 'Rehearse this conversation',
            intro: 'This prompt contains what you typed above. It reaches your clipboard only when you tap a button below, and it is never put in a link.',
            prompt,
            note: 'Read it before you paste it. Take out anything that identifies a person or your employer.',
          });
        },
        del: async () => {
          const ok = await confirmSheet({ title: 'Delete this plan?', yes: 'Delete', danger: true });
          if (!ok) return;
          store.update((s) => {
            s.prebriefs = s.prebriefs.filter((p) => p.id !== existing.id);
          });
          ctx.back('/tools/prebrief');
        },
      });
    },
  };
}

// ----------------------------------------------------- after a conversation

const HAPPENED_WORD = { no: "It didn't happen", partly: 'It partly happened', yes: 'It happened' };

const LIST_ROWS = 40;

export function debrief(ctx) {
  const { store, state, today } = ctx;
  const closed = debriefedPlans(state);
  const planId = ctx.params[0] || null;
  const plan = planId ? state.prebriefs.find((p) => p.id === planId) : null;
  if (planId && !plan) return { redirect: '/tools/debrief' };
  const openPlans = state.prebriefs
    .filter((p) => !closed.has(p.id) && diffDays(p.on, today) <= 30)
    .slice(-4)
    .reverse();
  const past = state.log.filter((e) => e.type === 'debrief').reverse();
  const predicted = !!plan && Number.isFinite(plan.odds);

  const body = html`
    <div class="scroll w3">
      ${subHead({ title: 'After a conversation', back: plan ? '/tools/prebrief' : '/tools' })}
      <div class="card tint">
        <p class="sub" style="color:var(--text)">
          Three minutes, then it's closed. Write what was said and one line you'd change, instead of replaying it in your head tonight.
        </p>
      </div>

      ${plan
        ? html`
            <div class="card flat mt-m" id="plan-card">
              <div class="eyebrow">What you wrote beforehand</div>
              <div class="h-s mt-s">${plan.title || 'Your plan'}</div>
              ${plan.goal ? html`<p class="sub mt-s">You wanted: ${plan.goal}</p>` : ''}
              ${plan.fear ? html`<p class="sub mt-s">"Badly" would be: ${plan.fear}</p>` : ''}
              ${predicted ? html`<p class="sub mt-s">You gave that <strong>${plan.odds} out of 10</strong>.</p>` : ''}
            </div>
          `
        : openPlans.length
          ? html`
              <div class="mt-m">
                <div class="label">Was it one you prepared?</div>
                <div class="chips mt-s">
                  ${openPlans.map((p) => html`<button class="chip wrap" data-go="/tools/debrief/${p.id}">${p.title || 'Untitled'}</button>`)}
                </div>
              </div>
            `
          : ''}

      <div class="stack mt-m">
        ${plan
          ? ''
          : html`
              <label class="field">
                <span>Who was it with? Initials are enough.</span>
                <input class="input" id="db-title" placeholder="M., after the planning meeting" autocomplete="off" maxlength="120" />
              </label>
            `}
        <label class="field">
          <span>What was said? Two lines, facts only.</span>
          <textarea class="input" id="db-what" rows="3" placeholder="They asked me to take the Friday handover. I said I'd check and answer by three."></textarea>
        </label>
        <div>
          <div class="label">${plan?.fear ? 'Did the thing you feared happen?' : 'Did something you were dreading happen?'}</div>
          <div class="mt-s">${segChoice('happened', HAPPENED)}</div>
        </div>
        <label class="field">
          <span>One thing I'd do again</span>
          <textarea class="input" id="db-again" rows="2" placeholder="I named a time instead of answering on the spot."></textarea>
        </label>
        <label class="field">
          <span>One sentence I'd say differently. Then say it out loud once.</span>
          <textarea class="input" id="db-redo" rows="2" placeholder="I can't take Friday. I can cover Monday morning instead."></textarea>
        </label>
        <button class="check on" data-a="card" id="db-card" aria-pressed="true">
          <span class="check-box">${icon('check')}</span><span>Bring that sentence back as a recall card, starting tomorrow</span>
        </button>
        <label class="field">
          <span>Anything to reopen? Leave empty if not.</span>
          <textarea class="input" id="db-reopen" rows="2" placeholder="Go back to M. and change my yes on the weekend shift."></textarea>
        </label>
        <button class="btn primary block" data-a="save">Save and close it</button>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Written up so far</h2><span class="cap num">${past.length || ''}</span></div>
        ${past.length
          ? html`
              <div class="list">
                ${past.map(
                  (e, i) => html`
                    <div class="entry"${beyond(i, LIST_ROWS)}>
                      <div class="entry-meta">
                        <span class="cap">${relativeDay(e.on, today)}</span>
                        ${e.happened ? html`<span class="chip ${e.happened === 'no' ? 'acc' : ''}">${HAPPENED_WORD[e.happened]}</span>` : ''}
                      </div>
                      ${e.title ? html`<div class="h-s" style="font-weight:600">${e.title}</div>` : ''}
                      ${e.what ? html`<p class="sub mt-s">${e.what}</p>` : ''}
                      ${e.redo ? html`<div class="model mt-s">“${e.redo}”</div>` : ''}
                    </div>
                  `
                )}
              </div>
              ${olderButton(past.length, LIST_ROWS)}
            `
          : html`<p class="sub" style="margin:0 2px">Nothing yet. The next time you catch yourself replaying a conversation, bring it here instead.</p>`}
      </div>
    </div>
  `;

  return {
    body,
    mount(root) {
      const values = wireScales(root, { happened: null });
      let makeCard = true;
      return bind(root, {
        older: (el) => showOlder(root, el, LIST_ROWS),
        card: (el) => {
          makeCard = toggleCheck(el);
        },
        save: () => {
          const val = (sel) => ($(sel, root)?.value || '').trim();
          const title = plan ? plan.title || '' : val('#db-title');
          const what = val('#db-what');
          const again = val('#db-again');
          const redo = val('#db-redo');
          const reopen = val('#db-reopen');
          if (!what && !redo && !again && !values.happened) {
            toast('Write what was said first');
            return;
          }
          const cardId = redo && makeCard ? uid('own-') : null;
          store.update((s) => {
            const entry = { id: uid('d'), at: Date.now(), on: today, type: 'debrief', title, what, again, redo, reopen, happened: values.happened || null };
            if (plan) {
              entry.plan = plan.id;
              entry.fear = plan.fear || '';
              if (predicted) entry.odds = plan.odds;
            }
            if (cardId) {
              entry.card = cardId;
              const cue = what || title || 'That conversation';
              s.cards.push({ id: cardId, q: `${cue}\nWhat would you say now?`, a: redo, on: today });
              s.srs[cardId] = { ...newCard(today), due: addDays(today, 1) };
            }
            s.log.push(entry);
          });
          haptic();
          toast(reopen ? 'Closed. The thing to reopen is on your home screen.' : cardId ? 'Closed. Your line comes back tomorrow.' : 'Closed.');
          if (plan) ctx.replace('/tools/prebrief');
          else ctx.refresh();
        },
      });
    },
  };
}

// ----------------------------------------------------------------- work log

const SEEN = [
  { id: 'none', label: 'Nobody yet' },
  { id: 'manager', label: 'My manager' },
  { id: 'team', label: 'The team' },
  { id: 'written', label: "It's in writing" },
];

export function receipts(ctx) {
  const { store, state, today } = ctx;
  const all = state.log.filter((e) => e.type === 'credit').reverse();
  const week = new Set(lastDays(today, 7));
  const thisWeek = all.filter((e) => week.has(e.on));
  let seen = 'none';

  const summary = (list) => list.map((e) => `• ${e.text}${e.impact ? ` (${e.impact})` : ''}`).join('\n');

  const body = html`
    <div class="scroll w2">
      ${subHead({ title: 'Work log', back: '/tools' })}
      <div class="card tint">
        <p class="sub" style="color:var(--text)">
          Work that nobody hears about is easy to overlook, or to credit to someone else. Thirty seconds here gives you dated facts for your weekly update, your review and your
          next raise conversation.
        </p>
      </div>
      <div class="stack mt-m">
        <label class="field">
          <span>What did you do or move forward today?</span>
          <textarea class="input" id="rc-text" rows="2" placeholder="Found and fixed the cause of the checkout timeouts"></textarea>
        </label>
        <label class="field">
          <span>What did it change? A number if you have one.</span>
          <input class="input" id="rc-impact" placeholder="Error rate from 4% to 0.3%" autocomplete="off" maxlength="160" />
        </label>
        <div>
          <div class="label">Who knows you did it?</div>
          <div class="chips mt-s" id="rc-seen">
            ${SEEN.map((s) => html`<button class="chip ${s.id === 'none' ? 'on' : ''}" data-a="seen" data-id="${s.id}">${s.label}</button>`)}
          </div>
        </div>
        <button class="btn primary block" data-a="save">Add to the log</button>
        <p class="cap">Keep confidential company details out of it. This log is part of your backup file.</p>
      </div>

      <div class="section">
        <div class="section-head">
          <h2 class="h-s">${all.length ? plural(all.length, 'entry', 'entries') : 'Your log'}</h2>
          ${thisWeek.length ? html`<button class="link" data-a="copyWeek">${icon('copy')} Copy this week</button>` : ''}
        </div>
        ${all.length
          ? html`
              <div class="list">
                ${all.map(
                  (e, i) => html`
                    <div class="entry"${beyond(i, LIST_ROWS)}>
                      <div class="entry-meta">
                        <span class="cap">${shortDay(e.on)}</span>
                        <span class="chip ${e.seen === 'none' ? 'ev-weak' : 'ev-strong'}">${SEEN.find((s) => s.id === e.seen)?.label || 'Nobody yet'}</span>
                      </div>
                      <div class="entry-text">${e.text}</div>
                      ${e.impact ? html`<div class="sub mt-s">${e.impact}</div>` : ''}
                    </div>
                  `
                )}
              </div>
              ${olderButton(all.length, LIST_ROWS)}
              ${all.length > 1 ? html`<button class="btn quiet block mt-m" data-a="copyAll">${icon('copy')} Copy everything (${all.length})</button>` : ''}
            `
          : html`<p class="sub" style="margin:0 2px">Nothing yet. Small counts: a bug found, a question answered, a decision unblocked.</p>`}
      </div>
      <p class="cap mt-l" style="padding:0 2px">Anything marked "Nobody yet" is invisible so far. Tell one person, or put it in writing, before the week ends.</p>
    </div>
  `;

  return {
    body,
    mount(root) {
      return bind(root, {
        older: (el) => showOlder(root, el, LIST_ROWS),
        seen: (el) => {
          haptic();
          seen = el.dataset.id;
          $$('#rc-seen .chip', root).forEach((c) => c.classList.toggle('on', c === el));
        },
        save: () => {
          const text = $('#rc-text', root).value.trim();
          const impact = $('#rc-impact', root).value.trim();
          if (!text) {
            toast('Write what you did first');
            return;
          }
          store.update((s) => {
            s.log.push({ id: uid('c'), at: Date.now(), on: today, type: 'credit', text, impact, seen });
          });
          haptic();
          toast('Added');
          ctx.refresh();
        },
        copyWeek: async () => {
          const text = `This week:\n${summary(thisWeek.slice().reverse())}`;
          toast((await copyText(text)) ? 'Copied. Paste it into your weekly update.' : 'Could not copy');
        },
        copyAll: async () => {
          const text = all
            .slice()
            .reverse()
            .map((e) => `${e.on}  ${e.text}${e.impact ? ` (${e.impact})` : ''}`)
            .join('\n');
          toast((await copyText(text)) ? `Copied ${plural(all.length, 'entry', 'entries')}` : 'Could not copy');
        },
      });
    },
  };
}

// ------------------------------------------------------------------ breathe

export function breathe() {
  const IN = 4;
  const OUT = 6;
  const CYCLES = 6;
  const body = html`
    <div class="scroll w1" style="display:flex;flex-direction:column">
      ${subHead({ title: 'One-minute reset', back: '/tools' })}
      <div class="breath grow">
        <div class="breath-stage"><div class="breath-orb" id="orb"></div></div>
        <div class="breath-word" id="word" aria-live="polite">Ready</div>
        <div class="cap" id="count">Six slow breaths: in for ${IN}, out for ${OUT}</div>
      </div>
      <button class="btn primary block" data-a="toggle" id="breath-btn">Start</button>
      <p class="cap center mt-m">
        Slow breathing lowers stress a little for most people. It won't settle the conversation. It gives you a clearer minute to choose your next sentence.
      </p>
    </div>
  `;
  return {
    body,
    mount(root) {
      const orb = $('#orb', root);
      const word = $('#word', root);
      const count = $('#count', root);
      const btn = $('#breath-btn', root);
      let timers = [];
      let running = false;

      const clear = () => {
        timers.forEach(clearTimeout);
        timers = [];
      };
      const stop = (finished) => {
        clear();
        running = false;
        orb.style.setProperty('--dur', '0.6s');
        orb.classList.remove('big');
        word.textContent = finished ? 'Done' : 'Ready';
        count.textContent = finished ? 'Now look at the other person, not at yourself, and choose your next sentence.' : `Six slow breaths: in for ${IN}, out for ${OUT}`;
        btn.textContent = finished ? 'Again' : 'Start';
      };
      const cycle = (n) => {
        if (n >= CYCLES) {
          stop(true);
          return;
        }
        count.textContent = `Breath ${n + 1} of ${CYCLES}`;
        word.textContent = 'Breathe in';
        orb.style.setProperty('--dur', `${IN}s`);
        orb.classList.add('big');
        timers.push(
          setTimeout(() => {
            word.textContent = 'Breathe out, slowly';
            orb.style.setProperty('--dur', `${OUT}s`);
            orb.classList.remove('big');
            timers.push(setTimeout(() => cycle(n + 1), OUT * 1000));
          }, IN * 1000)
        );
      };
      const off = bind(root, {
        toggle: () => {
          haptic();
          if (running) {
            stop(false);
            return;
          }
          running = true;
          btn.textContent = 'Stop';
          cycle(0);
        },
      });
      return () => {
        clear();
        off();
      };
    },
  };
}

// -------------------------------------------------------------------- voice

const VOICE_CHECKS = [
  'There was at least one real pause.',
  'The sentence ended. It did not trail off or turn into a question.',
  'No "just", "sorry", "kind of" or "I think maybe".',
  'A stranger hearing this would get the point.',
];

export function voice(ctx) {
  const { content, state } = ctx;
  const mine = [...state.lines.own.map((l) => l.text), ...content.lines.filter((l) => state.lines.fav.includes(l.id)).map((l) => l.text)];
  // Lines marked as silent are questions to ask yourself, so they are not offered for saying aloud.
  const bank = content.lines.filter((l) => !/^silent/i.test(l.note || '')).map((l) => l.text);
  const source = mine.length ? mine : bank;
  let line = source[Math.floor(Math.random() * source.length)] || 'Let me check and get back to you tomorrow.';
  const supported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined');

  const body = html`
    <div class="scroll w4">
      ${subHead({ title: 'Voice lab', back: '/tools' })}
      <p class="sub" style="margin:0 2px 14px">
        Record one line, guess how it will sound, then listen as if it were a stranger. Most people sound steadier than they expect.
      </p>
      <div class="card">
        <div class="row between">
          <div class="eyebrow">Say this</div>
          <button class="link" data-a="shuffle">${icon('refresh')} Another</button>
        </div>
        <p class="carry mt-s" id="voice-line">“${line}”</p>
        <p class="cap mt-s">${mine.length ? 'From your saved lines.' : 'From the line bank. Star lines in the Library to practice your own.'}</p>
      </div>
      <div class="mt-m">
        <div class="label">Before you record: how nervous will you sound? 0 is not at all, 10 is very.</div>
        <div class="mt-s">${scale11('guess')}</div>
      </div>
      <div class="mt-m" id="voice-ctl">
        ${supported
          ? html`<button class="btn primary block" data-a="rec" id="rec-btn">${icon('mic')} Record</button>`
          : html`<div class="banner warn">${icon('alert')}<div>Recording isn't available in this browser. Say the line out loud anyway and use the checklist from memory.</div></div>`}
      </div>
      <div id="voice-out" class="mt-m"></div>
      <div class="section">
        <div class="section-head"><h2 class="h-s">Listen for</h2></div>
        <div class="checks">
          ${VOICE_CHECKS.map(
            (c) => html`
              <button class="check" data-a="check" aria-pressed="false">
                <span class="check-box">${icon('check')}</span><span>${c}</span>
              </button>
            `
          )}
        </div>
      </div>
      <p class="cap mt-l" style="padding:0 2px">
        Record only yourself. The recording stays in memory on this phone and is gone when you leave this screen. Nothing is uploaded. Two or three takes is plenty: listening to
        yourself for long feeds the self-watching you're trying to drop.
      </p>
    </div>
  `;

  return {
    body,
    mount(root) {
      const values = wireScales(root, { guess: null, heard: null });
      let stream = null;
      let recorder = null;
      let url = null;
      let starting = false;
      let gone = false;

      const release = () => {
        if (stream) stream.getTracks().forEach((t) => t.stop());
        stream = null;
      };
      const setBtn = (recording) => {
        const b = $('#rec-btn', root);
        if (!b) return;
        b.classList.toggle('danger', recording);
        b.classList.toggle('primary', !recording);
        setHTML(b, recording ? html`${icon('stop')} Stop` : html`${icon('mic')} Record again`);
      };
      const compare = () => {
        const out = $('#voice-compare', root);
        if (!out) return;
        if (!Number.isFinite(values.guess) || !Number.isFinite(values.heard)) {
          out.textContent = '';
          return;
        }
        out.textContent =
          values.heard < values.guess
            ? `You guessed ${values.guess}. You heard ${values.heard}. Other people usually notice even less of it than you do.`
            : `You guessed ${values.guess} and heard ${values.heard}. Try one more take with one pause added.`;
      };

      const off = bind(root, {
        shuffle: () => {
          line = source[Math.floor(Math.random() * source.length)] || line;
          $('#voice-line', root).textContent = `“${line}”`;
        },
        check: toggleCheck,
        scale: () => setTimeout(compare, 0),
        rec: async () => {
          // A tap while the microphone is still starting must not start a second one.
          if (starting) return;
          if (recorder && recorder.state === 'recording') {
            recorder.stop();
            return;
          }
          starting = true;
          let mic;
          try {
            mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          } catch {
            toast('Microphone permission is needed to record');
            return;
          } finally {
            starting = false;
          }
          if (gone) {
            // The screen was left while the permission prompt was open.
            mic.getTracks().forEach((track) => track.stop());
            return;
          }
          stream = mic;
          const chunks = [];
          try {
            recorder = new MediaRecorder(stream);
          } catch {
            release();
            toast('This browser cannot record here');
            return;
          }
          recorder.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
          recorder.onstop = () => {
            release();
            setBtn(false);
            if (!chunks.length) return;
            if (url) URL.revokeObjectURL(url);
            url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/mp4' }));
            values.heard = null;
            setHTML(
              $('#voice-out', root),
              html`
                <div class="rec"><audio controls src="${url}"></audio></div>
                <div class="mt-m">
                  <div class="label">Listen once, as if it were a stranger. How nervous does this person sound?</div>
                  <div class="mt-s">${scale11('heard')}</div>
                  <p class="sub mt-s" id="voice-compare" aria-live="polite"></p>
                </div>
              `
            );
          };
          recorder.start();
          setBtn(true);
          haptic();
        },
      });

      return () => {
        gone = true;
        off();
        try {
          if (recorder && recorder.state === 'recording') recorder.stop();
        } catch {
          /* already stopped */
        }
        release();
        if (url) URL.revokeObjectURL(url);
      };
    },
  };
}
