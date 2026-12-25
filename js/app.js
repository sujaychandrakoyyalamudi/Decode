// Boot, routing and the app shell.

import { createStore, STATE_KEY } from './store.js';
import { dayKey } from './dates.js';
import { loadContent } from './content.js';
import { $, $$, html, setHTML, toast, setHaptics } from './ui.js';
import { icon } from './icons.js';

import welcome from './views/welcome.js';
import today from './views/today.js';
import { plan, dayDetail } from './views/plan.js';
import { session, quick } from './views/session.js';
import { gym, gymRun, roleplay } from './views/gym.js';
import { library, core, tactics, tacticDetail, lines, myths, resources } from './views/library.js';
import { tools, sos, sosDetail, check, prebrief, prebriefEdit, debrief, receipts, breathe, voice } from './views/tools.js';
import { progress, journal, missions } from './views/progress.js';
import settings from './views/settings.js';
import help from './views/help.js';

export const APP_VERSION = '1.0.0';

const TABS = [
  { id: 'today', label: 'Today', icon: 'today', path: '/today' },
  { id: 'gym', label: 'Gym', icon: 'gym', path: '/gym' },
  { id: 'library', label: 'Library', icon: 'library', path: '/library' },
  { id: 'tools', label: 'Tools', icon: 'tools', path: '/tools' },
  { id: 'progress', label: 'Progress', icon: 'progress', path: '/progress' },
];

// A route's view is (ctx) => { body, mount?(root, ctx) -> cleanup? }.
// load, when present, resolves data the view needs before it renders.
const ROUTES = [
  { re: /^\/welcome$/, view: welcome, tab: null, tabs: false },
  { re: /^\/today$/, view: today, tab: 'today' },
  { re: /^\/plan$/, view: plan, tab: 'today' },
  { re: /^\/day\/(\d+)$/, view: dayDetail, tab: 'today' },
  { re: /^\/session\/(\d+)$/, view: session, tab: 'today', tabs: false },
  { re: /^\/quick$/, view: quick, tab: 'today', tabs: false },
  { re: /^\/gym$/, view: gym, tab: 'gym' },
  { re: /^\/gym\/run\/(\w+)$/, view: gymRun, tab: 'gym', tabs: false },
  { re: /^\/gym\/roleplay$/, view: roleplay, tab: 'gym' },
  { re: /^\/library$/, view: library, tab: 'library' },
  { re: /^\/library\/core$/, view: core, tab: 'library' },
  { re: /^\/library\/tactics$/, view: tactics, tab: 'library' },
  { re: /^\/library\/tactic\/([\w-]+)$/, view: tacticDetail, tab: 'library' },
  { re: /^\/library\/lines$/, view: lines, tab: 'library' },
  { re: /^\/library\/myths$/, view: myths, tab: 'library' },
  { re: /^\/library\/resources$/, view: resources, tab: 'library' },
  { re: /^\/tools$/, view: tools, tab: 'tools' },
  { re: /^\/tools\/sos$/, view: sos, tab: 'tools' },
  { re: /^\/tools\/sos\/([\w-]+)$/, view: sosDetail, tab: 'tools' },
  { re: /^\/tools\/prebrief$/, view: prebrief, tab: 'tools' },
  { re: /^\/tools\/prebrief\/([\w-]+)$/, view: prebriefEdit, tab: 'tools' },
  { re: /^\/tools\/check$/, view: check, tab: 'tools' },
  { re: /^\/tools\/debrief$/, view: debrief, tab: 'tools' },
  { re: /^\/tools\/debrief\/([\w-]+)$/, view: debrief, tab: 'tools' },
  { re: /^\/tools\/receipts$/, view: receipts, tab: 'tools' },
  { re: /^\/tools\/breathe$/, view: breathe, tab: 'tools', tabs: false },
  { re: /^\/tools\/voice$/, view: voice, tab: 'tools' },
  { re: /^\/progress$/, view: progress, tab: 'progress' },
  { re: /^\/progress\/journal$/, view: journal, tab: 'progress' },
  { re: /^\/progress\/missions$/, view: missions, tab: 'progress' },
  { re: /^\/settings$/, view: settings, tab: 'today' },
  { re: /^\/help$/, view: help, tab: 'today' },
];

const store = createStore();
const viewEl = $('#view');
const tabsEl = $('#tabs');

let content = null;
let cleanup = null;
let renderSeq = 0;
const stack = []; // in-app navigation history, for "back"
const scrollMemo = new Map();

export const app = {
  store,
  version: APP_VERSION,
  update: { ready: false, apply: null },
};

// -------------------------------------------------------------------- theme

const lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

export function applySettings() {
  const { theme, textSize, haptics } = store.state.settings;
  const dark = theme === 'dark' || (theme !== 'light' && !(lightQuery && lightQuery.matches));
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.ts = textSize || 'm';
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0b0d12' : '#15171d');
  setHaptics(haptics !== false);
}

app.applySettings = applySettings;

if (lightQuery) {
  const onScheme = () => applySettings();
  if (lightQuery.addEventListener) lightQuery.addEventListener('change', onScheme);
  else if (lightQuery.addListener) lightQuery.addListener(onScheme);
}

// ----------------------------------------------------------------- viewport

function syncViewport() {
  const vv = window.visualViewport;
  const h = vv ? vv.height : window.innerHeight;
  document.documentElement.style.setProperty('--vvh', `${Math.round(h)}px`);
  // iOS scrolls the page to reveal a focused field; the shell is fixed, so undo it.
  if (window.scrollY) window.scrollTo(0, 0);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncViewport);
  window.visualViewport.addEventListener('scroll', syncViewport);
}
window.addEventListener('resize', syncViewport);
window.addEventListener('orientationchange', syncViewport);

document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!el || !el.matches || !el.matches('input, textarea, select')) return;
  setTimeout(() => {
    try {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {
      /* older engines */
    }
  }, 320);
});

// ------------------------------------------------------------------ routing

function currentPath() {
  const h = location.hash.replace(/^#/, '');
  return h && h.startsWith('/') ? h.split('?')[0] : '/today';
}

function match(path) {
  for (const route of ROUTES) {
    const m = route.re.exec(path);
    if (m) return { route, params: m.slice(1), path };
  }
  return null;
}

export function go(path) {
  if (currentPath() === path) {
    render();
    return;
  }
  location.hash = `#${path}`;
}

export function replace(path) {
  // Replacing with the page one step back would put it in the history twice,
  // and the first Back tap would then seem to do nothing.
  if (stack.length > 1 && stack[stack.length - 2] === path) {
    history.back();
    return;
  }
  const url = `${location.pathname}${location.search}#${path}`;
  history.replaceState(null, '', url);
  if (stack.length) stack[stack.length - 1] = path;
  render();
}

/**
 * Marks the open screen as finished. A reload, which iOS can do by itself to a
 * page left in the background, then opens `path` and does not run it again.
 */
export function settle(path) {
  try {
    history.replaceState({ exit: path }, '');
  } catch {
    /* the address stays as it is */
  }
}

export function back(fallback = '/today') {
  if (stack.length > 1) history.back();
  else replace(fallback);
}

function rememberScroll() {
  const sc = $('.scroll', viewEl);
  const path = stack[stack.length - 1];
  if (sc && path) scrollMemo.set(path, sc.scrollTop);
}

function onHashChange() {
  // Stepping forward onto a session that had already finished opens its exit screen.
  const exit = history.state && history.state.exit;
  if (typeof exit === 'string' && exit.startsWith('/') && exit !== currentPath()) {
    history.replaceState(null, '', `${location.pathname}${location.search}#${exit}`);
  }
  const path = currentPath();
  rememberScroll();
  let restoring = false;
  if (stack.length > 1 && stack[stack.length - 2] === path) {
    stack.pop();
    restoring = true;
  } else if (stack[stack.length - 1] !== path) {
    stack.push(path);
    if (stack.length > 60) stack.shift();
  }
  render({ restore: restoring });
}

function drawTabs(active) {
  setHTML(
    tabsEl,
    html`${TABS.map(
      (t) => html`
        <a class="tab ${t.id === active ? 'on' : ''}" href="#${t.path}" ${t.id === active ? html`aria-current="page"` : ''}>
          ${icon(t.icon)}<span>${t.label}</span>
        </a>
      `
    )}`
  );
}

function ctxFor(m) {
  return {
    app,
    store,
    state: store.state,
    content,
    today: dayKey(),
    params: m.params,
    path: m.path,
    go,
    replace,
    back,
    settle,
    refresh: () => render({ keep: true }),
  };
}

async function render({ keep = false, restore = false } = {}) {
  const seq = ++renderSeq;
  let path = currentPath();
  if (!store.state.profile.onboarded && path !== '/welcome') {
    replace('/welcome');
    return;
  }
  if (store.state.profile.onboarded && path === '/welcome') {
    replace('/today');
    return;
  }
  const m = match(path) || match('/today');
  const ctx = ctxFor(m);

  let data = null;
  if (m.route.view.load) {
    try {
      data = await m.route.view.load(ctx);
    } catch (err) {
      if (seq !== renderSeq) return;
      showError(err);
      return;
    }
    if (seq !== renderSeq) return; // a newer navigation won
  }

  const prevScroll = keep ? $('.scroll', viewEl)?.scrollTop || 0 : restore ? scrollMemo.get(m.path) || 0 : 0;

  if (cleanup) {
    try {
      cleanup();
    } catch (err) {
      console.error(err);
    }
    cleanup = null;
  }

  let out;
  try {
    out = m.route.view(ctx, data);
  } catch (err) {
    console.error(err);
    showError(err);
    return;
  }
  if (out && out.redirect) {
    replace(out.redirect);
    return;
  }

  document.body.classList.toggle('no-tabs', m.route.tabs === false);
  drawTabs(m.route.tab);
  const anim = keep ? 'style="animation:none"' : '';
  setHTML(viewEl, `<div class="screen ${out.cls || ''}" ${anim}>${out.body}</div>`);
  const screen = viewEl.firstElementChild;
  const sc = $('.scroll', screen);
  if (sc && prevScroll) sc.scrollTop = prevScroll;
  if (out.mount) {
    try {
      cleanup = out.mount(screen, ctx) || null;
    } catch (err) {
      console.error(err);
      showError(err);
    }
  }
}

function showError(err) {
  document.body.classList.remove('no-tabs');
  setHTML(
    viewEl,
    html`
      <div class="screen">
        <div class="scroll">
          <div class="empty">
            <div class="empty-icon">${icon('alert')}</div>
            <div class="h-s">Something went wrong</div>
            <p class="sub">${err && err.message ? err.message : 'Unknown error'}</p>
            <button class="btn primary mt-m" data-go="/today">Back to Today</button>
            <button class="btn ghost" id="reload-btn">Reload the app</button>
          </div>
        </div>
      </div>
    `
  );
  $('#reload-btn', viewEl)?.addEventListener('click', () => location.reload());
}

// Global navigation helpers: data-go="/path" and data-a="back".
document.addEventListener('click', (e) => {
  const goEl = e.target.closest('[data-go]');
  if (goEl) {
    e.preventDefault();
    go(goEl.dataset.go);
    return;
  }
  const backEl = e.target.closest('[data-a="back"]');
  if (backEl) {
    e.preventDefault();
    back(backEl.dataset.to || '/today');
  }
});

// --------------------------------------------------------------- lifecycle

/** True when the open screen can be drawn again without losing anything the user typed. */
function canRedraw() {
  if (document.body.classList.contains('no-tabs')) return false;
  if ($('#sheet-root')?.firstElementChild) return false;
  return !$$('input, textarea, select', viewEl).some((el) => {
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
    if (el.tagName === 'SELECT') return Array.from(el.options).some((o) => o.selected !== o.defaultSelected);
    return el.value !== el.defaultValue;
  });
}

let lastDay = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  syncViewport();
  const now = dayKey();
  if (now !== lastDay) {
    lastDay = now;
    store.snapshot(now);
    // A new day began while the app was in the background.
    if (canRedraw()) render({ keep: true });
  }
  swRegistration?.update().catch(() => {});
});

let swRegistration = null;

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      swRegistration = reg;
      const offer = (worker) => {
        if (!worker || !navigator.serviceWorker.controller) return;
        app.update.ready = true;
        app.update.apply = () => worker.postMessage({ type: 'SKIP_WAITING' });
        if ((currentPath() === '/today' || currentPath() === '/settings') && canRedraw()) render({ keep: true });
      };
      if (reg.waiting) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') offer(worker);
        });
      });
    })
    .catch((err) => console.warn('Service worker registration failed', err));

  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !app.update.ready) return;
    reloaded = true;
    location.reload();
  });
}

async function boot() {
  applySettings();
  syncViewport();
  drawTabs(null);
  if (store.recoveredFrom) {
    // The saved data could not be read, so the daily copy was used. Save it back.
    store.update(() => {});
    setTimeout(() => toast(`Your data could not be read. Restored the copy from ${store.recoveredFrom}.`, 7000), 800);
  }
  store.snapshot(dayKey());
  if (!store.persistent) {
    setTimeout(() => toast('Private browsing: progress will not be saved', 5000), 800);
  }
  // A write the phone refused would otherwise be lost without a word.
  let warnedAt = 0;
  store.subscribe((_, ok) => {
    if (ok || Date.now() - warnedAt < 60000) return;
    warnedAt = Date.now();
    toast('Could not save. Storage on this phone may be full. Export a backup in Settings.', 7000);
  });
  // Another tab or window saved: take its version instead of overwriting it.
  window.addEventListener('storage', (e) => {
    if (e.key !== STATE_KEY || e.newValue == null) return;
    store.reload();
    applySettings();
    if (canRedraw()) render({ keep: true });
  });
  try {
    content = await loadContent();
  } catch (err) {
    console.error(err);
    setHTML(
      viewEl,
      html`
        <div class="screen">
          <div class="scroll">
            <div class="empty">
              <div class="empty-icon">${icon('alert')}</div>
              <div class="h-s">Could not load the training content</div>
              <p class="sub">Check your connection and try again. Once it has loaded one time, Decode works offline.</p>
              <button class="btn primary mt-m" id="retry-btn">Try again</button>
            </div>
          </div>
        </div>
      `
    );
    $('#retry-btn', viewEl)?.addEventListener('click', () => location.reload());
    return;
  }
  // A session that had finished before the page was reloaded opens its exit screen.
  const exit = history.state && history.state.exit;
  if (typeof exit === 'string' && exit.startsWith('/')) history.replaceState(null, '', `${location.pathname}${location.search}#${exit}`);
  stack.push(currentPath());
  window.addEventListener('hashchange', onHashChange);
  await render();
  registerServiceWorker();
  if (navigator.storage && navigator.storage.persist && store.state.profile.onboarded) {
    navigator.storage.persist().catch(() => {});
  }
}

// Expose a tiny handle for debugging from the console.
window.__decode = { app, store, go, version: APP_VERSION, tabs: () => $$('.tab', tabsEl).length };

boot();
