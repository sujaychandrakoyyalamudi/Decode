// Settings: profile, practice options, appearance, backup, and the fine print.

import { html, bind, subHead, $, toast, haptic, confirmSheet, saveFile } from '../ui.js';
import { icon } from '../icons.js';
import * as E from '../engine.js';
import { arenaSheet } from '../shared.js';
import { relativeDay } from '../dates.js';

function pad(n) {
  return String(n).padStart(2, '0');
}

/** A repeating daily calendar event with an alert, as an .ics file. */
export function reminderICS(time, now = new Date(), url = '') {
  const [h, m] = (time || '08:00').split(':').map(Number);
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const start = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}T${pad(h || 0)}${pad(m || 0)}00`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Decode//Daily practice//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:decode-daily-${now.getTime()}@decode.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    'DURATION:PT15M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Decode: today’s session',
    'DESCRIPTION:About fifteen minutes. Open Decode from your Home Screen.',
    url ? `URL:${url}` : '',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Decode: today’s session',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
}

export default function settings(ctx) {
  const { state, store, app, today } = ctx;
  const s = state.settings;
  const lastBackup = state.lastExport;
  const entries = state.log.length + Object.keys(state.days).length;

  const seg = (name, value, options) => html`
    <div class="seg" role="group" aria-label="${name}">
      ${options.map(([v, label]) => html`<button class="${value === v ? 'on' : ''}" data-a="set" data-k="${name}" data-v="${v}">${label}</button>`)}
    </div>
  `;
  const toggle = (key, title, sub) => html`
    <div class="switch-row">
      <div class="grow"><div class="li-title">${title}</div>${sub ? html`<div class="li-sub">${sub}</div>` : ''}</div>
      <button class="switch" role="switch" aria-checked="${s[key] ? 'true' : 'false'}" aria-label="${title}" data-a="toggle" data-k="${key}"></button>
    </div>
  `;

  const body = html`
    <div class="scroll">
      ${subHead({ title: 'Settings', back: '/today' })}

      <div class="section-head"><h2 class="h-s">You</h2></div>
      <div class="stack">
        <label class="field"><span>Name</span><input class="input" id="set-name" value="${state.profile.name}" placeholder="First name" maxlength="30" autocomplete="given-name" /></label>
        <label class="field"><span>What this is for</span><input class="input" id="set-why" value="${state.profile.why}" placeholder="So that…" maxlength="120" autocomplete="off" /></label>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Practice</h2></div>
        <div class="list">
          <button class="li" data-a="arena">
            <span class="grow"><span class="li-title">Arena</span><br /><span class="li-sub">${E.arenaName(state.profile.arena)}</span></span>
            <span class="li-end">${icon('chevR')}</span>
          </button>
          ${toggle('timers', 'Countdown on spoken drills', "In the Gym and on second runs. Never the first time you meet a day's drills")}
          ${toggle('record', 'Record my spoken answers', 'Optional. Listen back once, as if it were a stranger. Kept in memory only, never saved')}
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Daily reminder</h2></div>
        <div class="card">
          <label class="field"><span>Session time</span><input class="input" type="time" id="set-time" value="${state.profile.reminder || '08:00'}" /></label>
          <button class="btn quiet block mt-m" data-a="ics">${icon('calendar')} Add a daily reminder to my calendar</button>
          <p class="cap mt-s">
            A web app on iPhone can't send its own notifications without a server. This makes a repeating calendar event with an alert. If the file doesn't open in Calendar,
            set a repeating reminder in the Reminders or Clock app for the same time.
          </p>
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Appearance</h2></div>
        <div class="stack">
          <div><div class="label" style="margin-bottom:6px">Theme</div>${seg('theme', s.theme, [['auto', 'Match phone'], ['dark', 'Dark'], ['light', 'Light']])}</div>
          <div><div class="label" style="margin-bottom:6px">Text size</div>${seg('textSize', s.textSize, [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']])}</div>
          <div class="list">${toggle('haptics', 'Taps you can feel', 'A light tick on buttons, where the phone supports it')}</div>
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">AI app for role-play</h2></div>
        ${seg('ai', s.ai, [['claude', 'Claude'], ['chatgpt', 'ChatGPT']])}
        <p class="cap mt-s">Only decides which button comes first. Decode never talks to either one itself, and role-play is optional.</p>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">Your data</h2></div>
        <div class="card">
          <p class="sub">
            Everything is stored on this phone, in this app only. There is no account and no copy anywhere else, so if you delete the app from your Home Screen or clear Safari's
            website data, it is gone. Save a backup file every week or two.
          </p>
          <p class="cap mt-s">
            The backup file holds everything you wrote here, in plain text. Keep it somewhere only you can open, such as Files or iCloud Drive, and use initials for people.
          </p>
          <p class="cap mt-s">${lastBackup ? `Last backup: ${relativeDay(lastBackup, today)}.` : 'No backup saved yet.'}${store.persistent ? '' : ' Storage is blocked in this browser, so nothing will be kept after you close it.'}</p>
          <div class="stack tight mt-m">
            <button class="btn primary block" data-a="export">${icon('download')} Save a backup file</button>
            <button class="btn quiet block" data-a="import">${icon('upload')} Restore from a backup</button>
            <input type="file" id="import-file" accept="application/json,.json" hidden />
          </div>
        </div>
        <button class="btn danger block mt-m" data-a="reset">${icon('trash')} Erase everything and start over</button>
      </div>

      <div class="section">
        <div class="section-head"><h2 class="h-s">About</h2></div>
        <div class="card">
          <div class="row between"><span class="h-s">Decode</span><span class="cap num">version ${app.version}</span></div>
          ${app.update.ready ? html`<button class="btn accent block mt-m" data-a="update">${icon('download')} Load the new version</button>` : ''}
          <p class="sub mt-m">
            A personal practice tool for holding your ground, being heard, telling a fair ask from pressure, and asking honestly. It isn't therapy, legal advice or a promise
            of results, and it can't judge a particular person or relationship for you.
          </p>
          <button class="btn quiet block mt-m" data-go="/help">${icon('heart')} Help, and when this app is the wrong tool</button>
          <p class="cap mt-m">
            No account, no analytics, no ads. The app makes no network requests except to load its own files. Links to other sites and AI apps open only when you tap them.
          </p>
          <p class="cap mt-s">Works offline after the first load. ${entries} records on this device.</p>
        </div>
      </div>
    </div>
  `;

  return {
    body,
    mount(root) {
      // Set before a restore or an erase, so leaving the screen does not write the old form back.
      let frozen = false;
      const saveProfile = () => {
        if (frozen) return;
        const name = $('#set-name', root).value.trim();
        const why = $('#set-why', root).value.trim();
        const time = $('#set-time', root).value || '08:00';
        const p = store.state.profile;
        if (p.name === name && p.why === why && p.reminder === time) return;
        store.update((st) => {
          st.profile.name = name;
          st.profile.why = why;
          st.profile.reminder = time;
        });
      };
      const onChange = (e) => {
        if (e.target.matches('#set-name, #set-why, #set-time')) saveProfile();
      };
      root.addEventListener('change', onChange);

      const fileInput = $('#import-file', root);
      const onFile = async () => {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file) return;
        let text;
        try {
          text = await file.text();
          JSON.parse(text);
        } catch {
          toast('That file could not be read as a backup');
          return;
        }
        const ok = await confirmSheet({
          title: 'Replace what is on this phone?',
          body: 'Everything currently in Decode will be replaced by the contents of the backup file.',
          yes: 'Restore the backup',
          danger: true,
        });
        if (!ok) return;
        let saved;
        try {
          saved = store.importText(text);
        } catch (err) {
          toast(err.message || 'That is not a Decode backup');
          return;
        }
        frozen = true;
        app.applySettings();
        toast(saved ? 'Backup restored' : 'Restored for now, but this phone could not save it', saved ? 2200 : 6000);
        ctx.replace('/today');
      };
      fileInput.addEventListener('change', onFile);

      const off = bind(root, {
        arena: () => arenaSheet(ctx, () => ctx.refresh()),
        set: (el) => {
          haptic();
          saveProfile();
          store.update((st) => {
            st.settings[el.dataset.k] = el.dataset.v;
          });
          app.applySettings();
          ctx.refresh();
        },
        toggle: (el) => {
          const key = el.dataset.k;
          saveProfile();
          store.update((st) => {
            st.settings[key] = !st.settings[key];
          });
          app.applySettings();
          haptic();
          el.setAttribute('aria-checked', store.state.settings[key] ? 'true' : 'false');
        },
        ics: async () => {
          saveProfile();
          const url = location.href.split('#')[0];
          const res = await saveFile('decode-daily-reminder.ics', reminderICS(store.state.profile.reminder, new Date(), url), 'text/calendar');
          if (res === 'downloaded') toast('Saved. Open the file to add it to your calendar.');
        },
        export: async () => {
          saveProfile();
          const res = await saveFile(`decode-backup-${today}.json`, store.exportText(), 'application/json');
          if (res === 'cancelled') return;
          store.update((st) => {
            st.lastExport = today;
          });
          toast(res === 'shared' ? 'Backup ready. Save it to Files.' : 'Backup downloaded');
          ctx.refresh();
        },
        import: () => fileInput.click(),
        reset: async () => {
          const first = await confirmSheet({
            title: 'Erase everything?',
            body: 'All progress, missions, counts and notes on this phone will be deleted. This cannot be undone.',
            yes: 'Erase everything',
            danger: true,
          });
          if (!first) return;
          const second = await confirmSheet({ title: 'Are you sure?', body: 'Last check. There is no undo.', yes: 'Yes, erase it all', danger: true });
          if (!second) return;
          frozen = true;
          store.reset();
          app.applySettings();
          ctx.replace('/welcome');
        },
        update: () => {
          toast('Updating…');
          if (app.update.apply) app.update.apply();
        },
      });

      return () => {
        saveProfile();
        off();
        root.removeEventListener('change', onChange);
        fileInput.removeEventListener('change', onFile);
      };
    },
  };
}
