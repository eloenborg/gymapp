// The app shell: addresses, navigation, redrawing, taps and typing, tooltips,
// and Settings.
//
// Addresses: #today, #session/<id>, #history, #routines, #routine/<id>,
// #library, #equipment/<id>, #exercise/<id>, #progress, #settings.
//
// Each screen module exports `screens` ({ name: { render(param), after?, leave? } }),
// `actions` (data-act="name" taps), and optionally `forms` (data-form="name"),
// `onInput` and `onChange`. An action that returns false skips the redraw.

import * as data from './data.js';
import * as gym from './gym.js';
import { BUILD } from './version.js';
import { registerServiceWorker, onlineBuild, forceUpdate } from './update.js';
import { $, $$, esc, closeSheet, sheetOpen, hydratePhotos, toast } from './ui.js';
import * as session from './session.js';
import * as routines from './routines.js';
import * as library from './library.js';
import * as progress from './progress.js';

// ---------------------------------------------------------------- settings

function settingsScreen() {
  const c = data.gatewayConfig();
  const ppl = gym.people();
  const me = gym.me();
  const theme = window.gymappTheme ? window.gymappTheme.get() : 'dark';
  return `<h1>Settings</h1>

    <h2>People</h2>
    <p class="muted">Everyone who logs workouts. Each person's sets and progress are kept apart.</p>
    <ul class="list">${ppl.map((p) => `<li class="person"><i class="sw s${gym.personSlot(p.id)}"></i>
      <input data-item-id="${p.id}" data-item-field="name" value="${esc(p.name)}" aria-label="Name">
      <button class="chip ${p.id === me ? 'on' : ''}" data-act="set-me" data-id="${p.id}">${p.id === me ? 'This is me' : 'Me?'}</button></li>`).join('')}</ul>
    <form class="row" data-form="add-person"><input name="name" placeholder="Add a person" autocomplete="off" required><button>Add</button></form>
    <p class="muted small">"Me" is per device: it picks who you log for by default on this phone or computer.</p>

    <h2>Data on Google Drive</h2>
    <p class="muted">Your data is saved in the "Gym app data" folder on your Google Drive, through your own gateway script. Without it, data stays on this device only. Setup: see the README.</p>
    <label>Gateway address (Web app URL, ends in /exec)
      <input id="gw-url" type="url" value="${esc(c.url || '')}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>
    <label>App key<input id="gw-key" type="password" value="${esc(c.key || '')}" autocomplete="off"></label>
    <div class="row"><button data-act="gw-save">Save and test</button><button class="quiet" data-act="gw-clear">Disconnect</button></div>
    <p id="gw-status" class="muted"></p>

    <h2>Version</h2>
    <p id="version" class="muted">Version ${BUILD}.</p>
    <button data-act="force-update">Force update</button>

    <h2>Theme</h2>
    <div class="tabs">${['dark', 'light', 'auto'].map((t) => `<button class="${t === theme ? 'on' : ''}" data-act="theme" data-t="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>`;
}

const settings = {
  screens: {
    settings: {
      render: settingsScreen,
      after() {
        drawSync();
        onlineBuild().then((n) => {
          if (n && n > BUILD && $('#version')) $('#version').textContent = `Version ${BUILD}. Version ${n} is online: tap Force update.`;
        });
      },
    },
  },
  actions: {
    'set-me'(el) { gym.setMe(el.dataset.id); },
    theme(el) { window.gymappTheme.set(el.dataset.t); },
    'force-update'() { forceUpdate(); return false; },
    async 'gw-save'() {
      const url = $('#gw-url').value.trim(), key = $('#gw-key').value.trim();
      const status = $('#gw-status');
      if (!data.validGatewayUrl(url)) { status.textContent = 'That is not a gateway address. It starts with https://script.google.com/macros/s/ and ends in /exec.'; return false; }
      data.setGatewayConfig({ url, key });
      status.textContent = 'Testing…';
      try { status.textContent = await data.testGateway(); data.syncNow(); } catch (e) { status.textContent = e.message; }
      return false;
    },
    'gw-clear'() { data.setGatewayConfig({ url: '', key: '' }); data.syncNow(); },
  },
};

// ---------------------------------------------------------------- wiring

const modules = [session, routines, library, progress, settings];
const SCREENS = Object.assign({}, ...modules.map((m) => m.screens));
const ACTIONS = Object.assign({}, ...modules.map((m) => m.actions || {}));
const FORMS = Object.assign({}, ...modules.map((m) => m.forms || {}));

const TAB_OF = { today: 'today', session: 'today', history: 'today', routines: 'routines', routine: 'routines',
  library: 'library', equipment: 'library', exercise: 'library', progress: 'progress', settings: 'settings' };

let shown = null;   // { name, param }

function route() {
  const m = /^#(\w+)(?:\/(.+))?$/.exec(location.hash || '');
  const name = m && SCREENS[m[1]] ? m[1] : 'today';
  return { name, param: m && m[2] ? decodeURIComponent(m[2]) : '' };
}

function draw({ keepScroll = false } = {}) {
  const r = route();
  if (shown && (shown.name !== r.name || shown.param !== r.param)) {
    const prev = SCREENS[shown.name];
    if (prev.leave) prev.leave();
    keepScroll = false;
  }
  const main = $('#main');
  const y = window.scrollY;
  main.innerHTML = SCREENS[r.name].render(r.param);
  shown = r;
  for (const a of $$('[data-tab]', document.body)) a.classList.toggle('on', a.dataset.tab === TAB_OF[r.name]);
  hydratePhotos(main);
  if (SCREENS[r.name].after) SCREENS[r.name].after(main, r.param);
  window.scrollTo(0, keepScroll ? y : 0);
}

// Redraw after a data change, but not while someone is typing on the screen:
// wait until they leave the field.
let pending = false;
function redrawSoon() {
  const a = document.activeElement;
  if (a && a !== document.body && $('#main').contains(a) && a.matches('input, textarea, select')) {
    if (!pending) { pending = true; a.addEventListener('blur', () => { pending = false; setTimeout(() => redrawSoon(), 0); }, { once: true }); }
    return;
  }
  if (sheetOpen()) return;   // the sheet's own content stays; redraw when it closes
  draw({ keepScroll: true });
}

document.addEventListener('click', async (ev) => {
  if (ev.target.id === 'sheet') { closeSheet(); redrawSoon(); return; }
  if (ev.target.closest('[data-close-sheet]')) { closeSheet(); redrawSoon(); return; }
  if (ev.target.closest('#rest')) { session.stopRest(); return; }
  const el = ev.target.closest('[data-act]');
  if (!el || !ACTIONS[el.dataset.act]) return;
  ev.preventDefault();
  const r = await ACTIONS[el.dataset.act](el, ev);
  if (r !== false && !sheetOpen()) draw({ keepScroll: true });
});

document.addEventListener('submit', async (ev) => {
  const f = ev.target.closest('[data-form]');
  if (!f || !FORMS[f.dataset.form]) return;
  ev.preventDefault();
  await FORMS[f.dataset.form](f);
  if (!sheetOpen()) draw({ keepScroll: true });
});

// Fields that edit an item directly: data-item-id + data-item-field.
const itemTimers = {};
function saveItemField(el) {
  const id = el.dataset.itemId, f = el.dataset.itemField, v = el.value;
  clearTimeout(itemTimers[id + f]);
  itemTimers[id + f] = setTimeout(() => {
    const cur = data.get(id);
    if (cur && cur[f] !== v && !(f === 'name' && !v.trim())) data.patch(id, { [f]: v });
  }, el.tagName === 'SELECT' ? 0 : 500);
}

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.matches('[data-item-id]')) { saveItemField(el); return; }
  for (const m of modules) if (m.onInput && m.onInput(el)) return;
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.matches('select[data-item-id]')) { saveItemField(el); setTimeout(() => draw({ keepScroll: true }), 10); return; }
  for (const m of modules) if (m.onChange && m.onChange(el)) return;
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && sheetOpen()) { closeSheet(); redrawSoon(); }
});

// ---------------------------------------------------------------- tooltips
// Any element with data-tip shows its text near the pointer (hover or tap).

const tip = $('#tip');
function showTip(ev) {
  const el = ev.target.closest && ev.target.closest('[data-tip]');
  if (!el) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const x = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2));
  tip.style.left = x + 'px';
  tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
}
document.addEventListener('pointerover', showTip);
document.addEventListener('pointerdown', showTip);
document.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

// ---------------------------------------------------------------- sync status

function drawSync() {
  const s = data.sync;
  const text = {
    local: 'Not connected. Your data is kept on this device only.',
    syncing: 'Saving to Google Drive…',
    synced: 'Connected. Your data is saved on Google Drive.',
    offline: 'Offline. Changes are kept here and sent when back online.',
    error: 'Problem: ' + s.error,
  }[s.state];
  const dot = $('#sync-dot');
  dot.className = 'sync-dot ' + s.state;
  dot.title = text;
  const st = $('#gw-status');
  if (st && !/Testing/.test(st.textContent)) st.textContent = text;
}

// ---------------------------------------------------------------- start

document.addEventListener('gymapp:data', redrawSoon);
document.addEventListener('gymapp:sync', drawSync);
window.addEventListener('hashchange', () => { closeSheet(); draw(); });

registerServiceWorker();
await data.loadData();
draw();
drawSync();
data.startSync();
if (data.deviceCopyFailed) toast('This device could not save a copy of your data.');
