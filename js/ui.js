// Small DOM toolkit: safe HTML templates, event delegation, sheets and toasts.

import { icon } from './icons.js';
import { html, inline, prose, raw } from './tpl.js';

export { esc, raw, html, inline, prose } from './tpl.js';

// ------------------------------------------------------------------------ DOM

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/**
 * Event delegation. Elements carry data-a="name"; handlers is { name(el, event) }.
 * Returns a function that removes the listener.
 */
export function bind(root, handlers, type = 'click') {
  const fn = (e) => {
    const el = e.target.closest('[data-a]');
    if (!el || !root.contains(el)) return;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    const h = handlers[el.dataset.a];
    if (h) h(el, e);
  };
  root.addEventListener(type, fn);
  return () => root.removeEventListener(type, fn);
}

export function setHTML(el, content) {
  el.innerHTML = String(content);
}

// -------------------------------------------------------------------- haptics

let hapticsOn = true;
export function setHaptics(on) {
  hapticsOn = !!on;
}

/**
 * A light tap. Android vibrates; iOS has no vibration API, but toggling a
 * native switch control makes Safari play its selection tick, so a hidden one
 * is toggled when that control exists. A no-op elsewhere.
 */
export function haptic() {
  if (!hapticsOn) return;
  try {
    if (navigator.vibrate) {
      navigator.vibrate(8);
      return;
    }
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    document.head.removeChild(label);
  } catch {
    /* no haptics here */
  }
}

// --------------------------------------------------------------------- toasts

let toastTimer = null;
export function toast(message, ms = 2200) {
  const rootEl = $('#toast-root');
  if (!rootEl) return;
  clearTimeout(toastTimer);
  setHTML(rootEl, html`<div class="toast" role="status">${message}</div>`);
  toastTimer = setTimeout(() => {
    const t = $('.toast', rootEl);
    if (!t) return;
    t.classList.add('out');
    setTimeout(() => {
      if ($('.toast', rootEl) === t) rootEl.innerHTML = '';
    }, 220);
  }, ms);
}

// --------------------------------------------------------------------- sheets

let sheetSeq = 0;

/**
 * A bottom sheet. content is html``. actions: [{ id, label, kind }] where kind
 * is primary | quiet | danger. onAction(id, sheetEl) may return false to keep
 * the sheet open (for example when a form is incomplete).
 * Returns { el, close, closed } where closed resolves with the action id, or
 * null when dismissed.
 */
export function openSheet({ title = '', content = '', actions = [], onAction = null, dismissible = true, tall = false }) {
  const host = $('#sheet-root');
  const id = `sheet-${++sheetSeq}`;
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  setHTML(
    wrap,
    html`
      <div class="sheet-backdrop" data-a="dismiss"></div>
      <div class="sheet ${tall ? 'tall' : ''}" role="dialog" aria-modal="true" aria-labelledby="${id}-t">
        <div class="sheet-grab" aria-hidden="true"></div>
        ${title ? html`<h2 class="sheet-title" id="${id}-t">${title}</h2>` : ''}
        <div class="sheet-body">${content}</div>
        ${actions.length
          ? html`<div class="sheet-actions">
              ${actions.map(
                (a) => html`<button class="btn ${a.kind || 'primary'}" data-a="act" data-id="${a.id}">${a.label}</button>`
              )}
            </div>`
          : ''}
      </div>
    `
  );
  host.appendChild(wrap);
  const previous = document.activeElement;
  let resolve;
  const closed = new Promise((r) => (resolve = r));
  let done = false;

  function close(result = null) {
    if (done) return;
    done = true;
    wrap.classList.add('out');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => wrap.remove(), 240);
    if (previous && previous.focus) {
      try {
        previous.focus({ preventScroll: true });
      } catch {
        /* element is gone */
      }
    }
    resolve(result);
  }

  function onKey(e) {
    if (e.key === 'Escape' && dismissible) close(null);
  }
  document.addEventListener('keydown', onKey);

  bind(wrap, {
    dismiss: () => dismissible && close(null),
    act: (el) => {
      const actionId = el.dataset.id;
      if (onAction && onAction(actionId, wrap) === false) return;
      close(actionId);
    },
  });

  requestAnimationFrame(() => wrap.classList.add('in'));
  return { el: wrap, close, closed };
}

/** A yes/no question. Resolves true when confirmed. */
export async function confirmSheet({ title, body = '', yes = 'Yes', no = 'Cancel', danger = false }) {
  const s = openSheet({
    title,
    content: body ? html`<p class="sub">${body}</p>` : '',
    actions: [
      { id: 'yes', label: yes, kind: danger ? 'danger' : 'primary' },
      { id: 'no', label: no, kind: 'quiet' },
    ],
  });
  return (await s.closed) === 'yes';
}

// ------------------------------------------------------------------ utilities

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers without the async clipboard API or without permission.
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Offers a file through the share sheet where possible, otherwise downloads it. */
export async function saveFile(name, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return 'cancelled';
    // fall through to a plain download
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

export function pct(x, digits = 0) {
  if (x == null || Number.isNaN(x)) return '\u2013';
  return `${(x * 100).toFixed(digits)}%`;
}

export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function minutesLabel(min) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

// ------------------------------------------------------------ shared fragments

/** Page header for a tab's root screen. */
export function pageHead({ eyebrow = '', title, right = '' }) {
  return html`
    <header class="page-head">
      <div class="page-head-text">
        ${eyebrow ? html`<div class="eyebrow">${eyebrow}</div>` : ''}
        <h1 class="h-xl">${title}</h1>
      </div>
      ${right ? html`<div class="page-head-right">${right}</div>` : ''}
    </header>
  `;
}

/** Attribute for a list row past the first `cap` rows: hidden until "Show older" is tapped. */
export const beyond = (i, cap) => (i >= cap ? raw(' hidden data-older') : '');

/** The "Show older" button for a capped list, or nothing when every row is already shown. */
export function olderButton(total, cap) {
  return total > cap ? html`<button class="btn quiet block mt-m" data-a="older">Show older (${total - cap})</button>` : '';
}

/** Reveals the next rows in place, so text typed elsewhere on the screen is kept. */
export function showOlder(root, btn, batch = 100) {
  const hidden = $$('[data-older][hidden]', root);
  hidden.slice(0, batch).forEach((el) => el.removeAttribute('hidden'));
  const left = hidden.length - Math.min(batch, hidden.length);
  if (left > 0) btn.textContent = `Show older (${left})`;
  else btn.remove();
}

/** Header with a back button for a screen below a tab root. */
export function subHead({ title, back = '', right = '' }) {
  return html`
    <header class="sub-head">
      <button class="icon-btn" data-a="back" data-to="${back}" aria-label="Back">${icon('chevL')}</button>
      <h1 class="sub-head-title">${title}</h1>
      <div class="sub-head-right">${right}</div>
    </header>
  `;
}

/** A chat-style rendering of a scenario's lines. "You" sits on the right. */
export function dialogue(lines = []) {
  if (!lines.length) return '';
  return html`
    <div class="dialogue">
      ${lines.map((l) => {
        const me = /^you$/i.test(l.who || '');
        return html`
          <div class="bubble-row ${me ? 'me' : ''}">
            <div class="bubble">
              ${l.who && !me ? html`<div class="bubble-who">${l.who}</div>` : ''}
              <div class="bubble-text">${inline(l.text)}</div>
            </div>
          </div>
        `;
      })}
    </div>
  `;
}

/**
 * Something a person says, in quotes. A stage direction at the end, written
 * in parentheses, is shown after the quote and not inside it.
 */
export function quoted(text, cls = 'say-line') {
  const m = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(String(text || ''));
  if (!m) return html`<div class="${cls}">\u201c${text}\u201d</div>`;
  return html`<div class="${cls}">\u201c${m[1]}\u201d<span class="aside">${m[2]}</span></div>`;
}

/** The scenario block shared by every drill type. */
export function scene(item) {
  return html`
    <div class="scene">
      ${item.ctx ? html`<div class="scene-ctx">${item.ctx}</div>` : ''}
      ${item.setup ? html`<p class="scene-setup">${inline(item.setup)}</p>` : ''}
      ${dialogue(item.lines)}
    </div>
  `;
}

export function ring(value, { size = 56, stroke = 5, label = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value || 0));
  return html`
    <div class="ring" style="width:${size}px;height:${size}px">
      <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
        <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" fill="none" />
        <circle
          class="ring-fill"
          cx="${size / 2}"
          cy="${size / 2}"
          r="${r}"
          stroke-width="${stroke}"
          fill="none"
          stroke-linecap="round"
          stroke-dasharray="${c.toFixed(2)}"
          stroke-dashoffset="${(c * (1 - v)).toFixed(2)}"
          transform="rotate(-90 ${size / 2} ${size / 2})"
        />
      </svg>
      ${label !== '' ? html`<span class="ring-label">${label}</span>` : ''}
    </div>
  `;
}

export function meter(value, cls = '') {
  const v = Math.max(0, Math.min(1, value || 0));
  return html`<div class="meter ${cls}"><i style="width:${(v * 100).toFixed(1)}%"></i></div>`;
}

export function emptyState(iconName, title, body = '') {
  return html`
    <div class="empty">
      <div class="empty-icon">${icon(iconName)}</div>
      <div class="h-s">${title}</div>
      ${body ? html`<p class="sub">${body}</p>` : ''}
    </div>
  `;
}

export const EVIDENCE = {
  strong: { label: 'Strong evidence', cls: 'ev-strong' },
  moderate: { label: 'Moderate evidence', cls: 'ev-moderate' },
  weak: { label: 'Weak evidence', cls: 'ev-weak' },
  contested: { label: 'Contested', cls: 'ev-weak' },
  practice: { label: 'Practitioner advice', cls: 'ev-practice' },
  myth: { label: 'Myth', cls: 'ev-myth' },
};

export function evidenceChip(level) {
  const e = EVIDENCE[level];
  if (!e) return '';
  return html`<span class="chip ${e.cls}">${e.label}</span>`;
}

export const LESSON_LABEL = {
  cases: 'Two cases',
  hook: 'The moment',
  idea: 'The idea',
  how: 'How it works',
  example: 'What it looks like',
  move: 'Your move',
  evidence: 'The evidence',
  myth: 'Myth check',
  caution: 'Careful',
  recap: 'In short',
};

/**
 * One card of a lesson. Used by the session player and the day page.
 * Cards with a question (ask) keep their answer (reveal) hidden until the
 * reader has tried to answer; pass revealed: true to show it.
 */
export function lessonCard(c, { revealed = true } = {}) {
  const boxed = c.kind === 'evidence' || c.kind === 'myth';
  return html`
    <div class="lesson">
      <div class="eyebrow accent">${LESSON_LABEL[c.kind] || 'Learn'}</div>
      <h2 class="h-l lesson-title">${c.title}</h2>
      ${c.cases
        ? html`<div class="cases">
            ${c.cases.map((k) => html`<div class="case"><div class="case-name">${k.name}</div><p>${inline(k.text)}</p></div>`)}
          </div>`
        : ''}
      ${boxed
        ? html`
            <div class="evidence-box">
              ${evidenceChip(c.level)}
              <div class="lesson-body" style="margin-top:10px">${prose(c.body)}</div>
              ${c.cite ? html`<p class="cap cite">${c.cite}</p>` : ''}
            </div>
          `
        : c.body
          ? html`<div class="lesson-body">${prose(c.body)}</div>`
          : ''}
      ${c.lines ? dialogue(c.lines) : ''}
      ${c.mock ? html`<div class="mock"><div class="mock-bar" aria-hidden="true"><i></i><i></i><i></i></div><div class="mock-body">${prose(c.mock)}</div></div>` : ''}
      ${c.bullets ? html`<ul class="bullets">${c.bullets.map((b) => html`<li>${inline(b)}</li>`)}</ul>` : ''}
      ${c.say ? html`<div class="say-list">${c.say.map((line) => html`<div class="say-line">“${line}”</div>`)}</div>` : ''}
      ${c.after ? html`<div class="lesson-body">${prose(c.after)}</div>` : ''}
      ${c.ask
        ? html`
            <div class="ask-box">
              <p class="ask">${inline(c.ask)}</p>
              ${revealed
                ? html`<div class="reveal" id="reveal">${prose(c.reveal)}</div>`
                : html`<p class="cap">Answer out loud first. Then tap the button.</p>`}
            </div>
          `
        : ''}
    </div>
  `;
}

/** Small labeled chips, for example the checks a request trips. */
export function tagChips(labels = [], cls = '') {
  if (!labels.length) return '';
  return html`<div class="chips">${labels.map((l) => html`<span class="chip ${cls}">${l}</span>`)}</div>`;
}
