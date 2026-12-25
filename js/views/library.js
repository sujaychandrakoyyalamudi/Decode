// Reference material: the core, the tactics, the lines, the myths and outside resources.

import { html, inline, prose, bind, setHTML, $, pageHead, subHead, evidenceChip, tagChips, emptyState, copyText, toast, haptic, openSheet, confirmSheet, quoted } from '../ui.js';
import { icon } from '../icons.js';
import { uid } from '../store.js';
import { MOVES, CHECKS, TESTS, moveName, checkName } from '../engine.js';

// --------------------------------------------------------------------- home

export function library(ctx) {
  const { content, state } = ctx;
  const mine = state.lines.fav.length + state.lines.own.length;
  const row = (path, ic, title, sub, cls = '') => html`
    <button class="li ${cls}" data-go="${path}">
      <span class="li-icon">${icon(ic)}</span>
      <span class="grow"><span class="li-title">${title}</span><br /><span class="li-sub">${sub}</span></span>
      <span class="li-end">${icon('chevR')}</span>
    </button>
  `;
  const body = html`
    <div class="scroll">
      ${pageHead({ eyebrow: 'Reference', title: 'Library' })}
      <div class="list">
        ${row('/library/core', 'target', 'The core', 'Five moves, five checks, four tests. Everything else hangs on these', 'w1')}
        ${row('/library/lines', 'quote', 'Lines', `${content.lines.length} sentences worth having ready${mine ? ` · ${mine} saved` : ''}`, 'w2')}
        ${row('/library/tactics', 'search', 'Tactics', `${content.tactics.length} kinds of pressure, each with its fair look-alike`, 'w3')}
        ${row('/library/myths', 'scale', 'Myths', 'Popular claims that do not hold up when tested', 'w4')}
        ${row('/library/resources', 'book', 'Resources', 'Free workbooks, courses and books, by topic')}
      </div>
      <div class="section">
        <div class="list">
          ${row('/plan', 'list', 'The 28 days', 'Reread any lesson you have finished')}
          ${row('/help', 'heart', 'Help', 'Who to call, and when this app is the wrong tool')}
        </div>
      </div>
      <p class="cap center mt-l" style="padding:0 12px">
        Entries say how strong the evidence behind them is. Where something is practitioner advice and not tested science, it says so.
      </p>
    </div>
  `;
  return { body };
}

// --------------------------------------------------------------------- core

export function core() {
  const five = MOVES.filter((m) => m.id !== 'leave');
  const leave = MOVES.find((m) => m.id === 'leave');
  const body = html`
    <div class="scroll w1">
      ${subHead({ title: 'The core', back: '/library' })}
      <p class="sub" style="margin:0 2px 6px">You don't need to name what someone is doing. You need one of five moves, and a way to decide which.</p>

      <section class="section">
        <div class="section-head"><h2 class="h-s">Five moves</h2><span class="cap">what you do</span></div>
        <div class="list">
          ${five.map(
            (m) => html`
              <div class="entry">
                <div class="h-s">${m.name}</div>
                <p class="sub mt-s">${m.does}</p>
                <p class="say-line mt-s">“${m.line}”</p>
              </div>
            `
          )}
          <div class="entry">
            <div class="h-s">${leave.name}</div>
            <p class="sub mt-s">${leave.does}</p>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2 class="h-s">Five checks</h2><span class="cap">on the request, never the person</span></div>
        <div class="list">
          ${CHECKS.map((c) => html`<div class="entry"><div class="h-s">${c.name}</div><p class="sub mt-s">${c.q}</p></div>`)}
        </div>
        <div class="card flat mt-m">
          <div class="h-s">A rule of thumb</div>
          <ul class="bullets">
            <li>None or one: treat it as fair, and ask if unsure.</li>
            <li>Two or more: pause and check.</li>
            <li>Secrecy plus money: leave.</li>
          </ul>
          <p class="cap mt-s">Rules of thumb, not a detector. Plenty of fair requests are urgent, and some unfair ones are polite.</p>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2 class="h-s">Four tests</h2><span class="cap">for your own asks</span></div>
        <div class="list">
          ${TESTS.map((t) => html`<div class="entry"><div class="h-s">${t.name}</div><p class="sub mt-s">${t.q}</p></div>`)}
        </div>
        <p class="cap mt-s" style="padding:0 2px">If one fails, change the ask, not the wording.</p>
      </section>

      <button class="btn quiet block mt-l" data-go="/tools/check">${icon('scale')} Check a request now</button>
    </div>
  `;
  return { body };
}

// ------------------------------------------------------------------ tactics

function tacticRows(list) {
  return html`${list.map(
    (t) => html`
      <button class="li" data-go="/library/tactic/${t.id}">
        <span class="grow"><span class="li-title">${t.name}</span><br /><span class="li-sub">${inline(t.def)}</span></span>
        <span class="li-end">${icon('chevR')}</span>
      </button>
    `
  )}`;
}

function tacticResults(content, query) {
  const q = query.trim().toLowerCase();
  if (q) {
    const hits = content.tactics.filter((t) => [t.name, t.def, ...(t.aka || []), ...(t.sounds || [])].join(' ').toLowerCase().includes(q));
    if (!hits.length) return emptyState('search', 'Nothing matches that', 'Try a simpler word, such as guilt, deadline or favor.');
    return html`<div class="list">${tacticRows(hits)}</div>`;
  }
  return html`${content.tacticGroups.map((g) => {
    const list = content.tactics.filter((t) => t.group === g.id);
    if (!list.length) return '';
    return html`
      <section class="section">
        <div class="section-head"><h2 class="h-s">${g.name}</h2><span class="cap num">${list.length}</span></div>
        ${g.blurb ? html`<p class="sub" style="margin:0 2px 10px">${g.blurb}</p>` : ''}
        <div class="list">${tacticRows(list)}</div>
      </section>
    `;
  })}`;
}

let lastQuery = '';

export function tactics(ctx) {
  const { content } = ctx;
  const body = html`
    <div class="scroll w3">
      ${subHead({ title: 'Tactics', back: '/library' })}
      <p class="sub" style="margin:0 2px 12px">
        A lookup, not a study list. In the moment you only need the move. Each entry also shows the fair request that looks the same.
      </p>
      <label class="field" style="margin-bottom:4px">
        <input class="input" id="q" type="search" placeholder="Search ${content.tactics.length} tactics" value="${lastQuery}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" />
      </label>
      <div id="results">${tacticResults(content, lastQuery)}</div>
    </div>
  `;
  return {
    body,
    mount(root) {
      const input = $('#q', root);
      const onInput = () => {
        lastQuery = input.value;
        setHTML($('#results', root), tacticResults(content, lastQuery));
      };
      input.addEventListener('input', onInput);
      return () => input.removeEventListener('input', onInput);
    },
  };
}

export function tacticDetail(ctx) {
  const { content } = ctx;
  const t = content.tactic(ctx.params[0]);
  if (!t) return { redirect: '/library/tactics' };
  const group = content.tacticGroups.find((g) => g.id === t.group);
  const body = html`
    <div class="scroll w3">
      ${subHead({ title: 'Tactic', back: '/library/tactics' })}
      <div class="eyebrow accent" style="margin:0 2px">${group ? group.name : ''}</div>
      <h1 class="h-xl" style="margin:6px 2px 8px">${t.name}</h1>
      ${t.aka?.length ? html`<p class="cap" style="margin:0 2px 10px">Also called: ${t.aka.join(', ')}</p>` : ''}
      <div class="chips" style="margin:0 2px 16px">
        ${evidenceChip(t.evidence)}
        ${t.day ? html`<button class="chip" data-go="/day/${t.day}">Day ${t.day}</button>` : ''}
      </div>

      <p style="font-size:1.08rem;line-height:1.5;margin:0 2px">${inline(t.def)}</p>

      ${t.sounds?.length
        ? html`
            <div class="section">
              <div class="section-head"><h2 class="h-s">Sounds like</h2></div>
              <div class="say-list" style="margin-top:0">${t.sounds.map((x) => quoted(x, 'say-line them'))}</div>
            </div>
          `
        : ''}

      ${t.fair
        ? html`
            <div class="section">
              <div class="section-head"><h2 class="h-s">The fair look-alike</h2></div>
              <div class="card">${prose(t.fair)}</div>
            </div>
          `
        : ''}

      ${t.checks?.length
        ? html`
            <div class="section">
              <div class="section-head"><h2 class="h-s">Checks it trips</h2></div>
              ${tagChips(t.checks.map(checkName))}
              ${t.checks.length === 1 ? html`<p class="cap mt-s">One check on its own isn't a verdict. Look for a second one in the words, or ask.</p>` : ''}
            </div>
          `
        : ''}

      <div class="section">
        <div class="section-head"><h2 class="h-s">Your move${t.move ? `: ${moveName(t.move)}` : ''}</h2></div>
        <div class="card tint">
          ${prose(t.counter)}
          ${t.reply
            ? html`
                <div class="model mt-m">“${t.reply}”</div>
                <button class="link mt-s" data-a="copy" data-text="${t.reply}">${icon('copy')} Copy this line</button>
              `
            : ''}
        </div>
      </div>

      ${t.why
        ? html`<div class="section">
            <div class="section-head"><h2 class="h-s">Why it can work on anyone</h2></div>
            <div class="card">${prose(t.why)}</div>
          </div>`
        : ''}

      <p class="cap mt-l" style="padding:0 2px">
        Name the move, not the person. One instance tells you about the request in front of you, not about who someone is.
      </p>
    </div>
  `;
  return {
    body,
    mount(root) {
      return bind(root, {
        copy: async (el) => {
          const ok = await copyText(el.dataset.text);
          haptic();
          toast(ok ? 'Copied' : 'Could not copy');
        },
      });
    },
  };
}

// -------------------------------------------------------------------- lines

let linesFilter = 'all';

export function lines(ctx) {
  const { content, state, store } = ctx;
  const fav = new Set(state.lines.fav);
  const own = state.lines.own;

  const lineRow = (l, isOwn = false) => html`
    <div class="entry">
      <div class="row top">
        <button class="grow" data-a="copy" data-text="${l.text}" style="text-align:left">
          <div class="serif" style="font-size:1.06rem;line-height:1.38;font-weight:600">“${l.text}”</div>
          ${l.note ? html`<div class="cap mt-s">${inline(l.note)}</div>` : ''}
        </button>
        ${isOwn
          ? html`<button class="icon-btn" data-a="del" data-id="${l.id}" aria-label="Delete line">${icon('trash')}</button>`
          : html`<button class="icon-btn" data-a="fav" data-id="${l.id}" aria-label="${fav.has(l.id) ? 'Remove from my lines' : 'Save to my lines'}" aria-pressed="${fav.has(l.id) ? 'true' : 'false'}" style="${fav.has(l.id) ? 'color:var(--amber)' : ''}">${icon('star')}</button>`}
      </div>
    </div>
  `;

  const mineBlock = html`
    <section class="section" style="margin-top:14px">
      <div class="section-head">
        <h2 class="h-s">My lines</h2>
        <button class="link" data-a="add">${icon('plus')} Add my own</button>
      </div>
      ${own.length || fav.size
        ? html`<div class="list">${own.map((l) => lineRow(l, true))}${content.lines.filter((l) => fav.has(l.id)).map((l) => lineRow(l))}</div>`
        : html`<p class="sub" style="margin:0 2px">Star the lines that sound like you, or write your own. A line you would really say beats a clever one.</p>`}
    </section>
  `;

  const allBlock = html`${content.lineGroups.map((g) => {
    const list = content.lines.filter((l) => l.group === g.id);
    if (!list.length) return '';
    return html`
      <section class="section">
        <div class="section-head"><h2 class="h-s">${g.name}</h2></div>
        ${g.blurb ? html`<p class="sub" style="margin:0 2px 10px">${g.blurb}</p>` : ''}
        <div class="list">${list.map((l) => lineRow(l))}</div>
      </section>
    `;
  })}`;

  const body = html`
    <div class="scroll w2">
      ${subHead({ title: 'Lines', back: '/library' })}
      <div class="seg" role="group" aria-label="Filter">
        <button class="${linesFilter === 'all' ? 'on' : ''}" data-a="filter" data-v="all">All lines</button>
        <button class="${linesFilter === 'mine' ? 'on' : ''}" data-a="filter" data-v="mine">Mine</button>
      </div>
      <p class="cap mt-s" style="margin-left:2px">Tap a line to copy it, then say it out loud. A line you've said is easier to find under pressure than one you've read.</p>
      ${mineBlock}
      ${linesFilter === 'all' ? allBlock : ''}
    </div>
  `;

  return {
    body,
    mount(root) {
      return bind(root, {
        filter: (el) => {
          linesFilter = el.dataset.v;
          ctx.refresh();
        },
        copy: async (el) => {
          const ok = await copyText(el.dataset.text);
          haptic();
          toast(ok ? 'Copied' : 'Could not copy');
        },
        fav: (el) => {
          haptic();
          const id = el.dataset.id;
          store.update((s) => {
            const i = s.lines.fav.indexOf(id);
            if (i >= 0) s.lines.fav.splice(i, 1);
            else s.lines.fav.push(id);
          });
          ctx.refresh();
        },
        del: async (el) => {
          const id = el.dataset.id;
          const ok = await confirmSheet({ title: 'Delete this line?', yes: 'Delete', danger: true });
          if (!ok) return;
          store.update((s) => {
            s.lines.own = s.lines.own.filter((l) => l.id !== id);
          });
          ctx.refresh();
        },
        add: () => {
          const sheet = openSheet({
            title: 'Add your own line',
            content: html`
              <label class="field">
                <span>The sentence, in your own voice</span>
                <textarea class="input" id="own-text" rows="3" placeholder="Let me check and get back to you by Friday." maxlength="240"></textarea>
              </label>
              <label class="field mt-m">
                <span>When you'd use it (optional)</span>
                <input class="input" id="own-note" placeholder="When someone wants an answer on the spot" maxlength="120" autocomplete="off" />
              </label>
            `,
            actions: [
              { id: 'save', label: 'Save line', kind: 'primary' },
              { id: 'cancel', label: 'Cancel', kind: 'ghost' },
            ],
            onAction: (id, el) => {
              if (id !== 'save') return true;
              const text = $('#own-text', el).value.trim();
              if (!text) {
                toast('Write the line first');
                return false;
              }
              const note = $('#own-note', el).value.trim();
              store.update((s) => {
                s.lines.own.unshift({ id: uid('l'), text, note, on: ctx.today });
              });
              ctx.refresh();
              return true;
            },
          });
          setTimeout(() => $('#own-text', sheet.el)?.focus(), 350);
        },
      });
    },
  };
}

// -------------------------------------------------------------------- myths

export function myths(ctx) {
  const body = html`
    <div class="scroll w3">
      ${subHead({ title: 'Myths', back: '/library' })}
      <p class="sub" style="margin:0 2px 16px">
        A lot of what is sold as "reading people" does not hold up when it is tested. Knowing what to ignore saves you from practicing the wrong thing.
      </p>
      <div class="stack">
        ${ctx.content.myths.map(
          (m) => html`
            <article class="card">
              <div class="row between top">
                <h2 class="h-m grow">${m.claim}</h2>
              </div>
              <div class="chips mt-s">${evidenceChip(m.verdict)}</div>
              <div class="sub mt-m" style="font-size:0.96rem;color:var(--text)">${prose(m.body)}</div>
              ${m.instead ? html`<div class="kv move"><div class="eyebrow">What to do instead</div><p>${inline(m.instead)}</p></div>` : ''}
              ${m.cite ? html`<p class="cap mt-m">${m.cite}</p>` : ''}
            </article>
          `
        )}
      </div>
    </div>
  `;
  return { body };
}

// ---------------------------------------------------------------- resources

export function resources(ctx) {
  const body = html`
    <div class="scroll w4">
      ${subHead({ title: 'Resources', back: '/library' })}
      <p class="sub" style="margin:0 2px 6px">
        Free unless marked. Books can usually be borrowed at no cost from a public library or its e-book app. The starred one in each topic is the place to start.
      </p>
      ${ctx.content.resources.map(
        (group) => html`
          <section class="section">
            <div class="section-head"><h2 class="h-s">${group.topic}</h2></div>
            <div class="list">
              ${group.items.map((r) => {
                const inner = html`
                  <span class="grow">
                    <span class="li-title">${r.start ? html`<span class="start-star" title="Start here">${icon('star')}</span> ` : ''}${r.title}</span><br />
                    <span class="li-sub">${[r.by, r.kind, r.free === false ? 'Paid, or borrow it' : 'Free'].filter(Boolean).join(' · ')}</span>
                    ${r.note ? html`<br /><span class="li-sub">${inline(r.note)}</span>` : ''}
                  </span>
                  <span class="li-end">${r.url ? icon('external') : ''}</span>
                `;
                return r.url
                  ? html`<a class="li" href="${r.url}" target="_blank" rel="noopener noreferrer">${inner}</a>`
                  : html`<div class="li">${inner}</div>`;
              })}
            </div>
          </section>
        `
      )}
      <p class="cap center mt-l" style="padding:0 12px">Links open outside Decode. Nothing about you is sent with them.</p>
    </div>
  `;
  return { body };
}
