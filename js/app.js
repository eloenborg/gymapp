// The app shell: addresses, the tab bar, redrawing, taps, forms, and Settings
// (people, gym name, the machine catalogue and its photos, Google Drive).
//
// Addresses: #home, #workout/<sessionId>, #live/<sessionId>, #program/<id>,
// #log, #machines, #settings.
//
// Each screen module exports `screens` ({ name: { render(param), after?, leave?, white? } }),
// `actions` (data-act="name" taps; returning false skips the redraw), and
// optionally `forms` (data-form="name") and `onChange`.

import * as data from './data.js';
import * as gym from './gym.js';
import { BUILD } from './version.js';
import { registerServiceWorker, onlineBuild, forceUpdate } from './update.js';
import { $, $$, esc, icon, closeSheet, sheetOpen, hydratePhotos, toast, readPhoto } from './ui.js';
import * as home from './home.js';
import * as train from './train.js';
import * as log from './log.js';
import * as machines from './machines.js';

// ---------------------------------------------------------------- settings

function settingsScreen() {
  const c = data.gatewayConfig();
  const ppl = gym.people();
  const ms = gym.machines();
  const withPhoto = ms.filter((m) => m.photo).length;
  return `<div class="page">
    <div class="inline"><a class="icon-btn" href="#home" aria-label="Back">${icon('back', 20)}</a><h1 style="font-size:28px">Settings</h1></div>

    <h3>The two of you</h3>
    <div class="stack">${ppl.map((p) => `<div class="person-row"><span class="swatch s${gym.slot(p.id)}"></span>
      <input data-item-id="${p.id}" data-item-field="name" value="${esc(p.name)}" aria-label="Name"></div>`).join('')}
      ${ppl.length < 2 ? `<form class="inline" data-form="add-person"><input class="person-input" name="name" placeholder="${ppl.length ? 'Your training partner' : 'Your name'}" autocomplete="off" required
        style="height:50px;padding:0 14px;border:1px solid var(--line2);border-radius:14px;background:var(--card);color:var(--text);font-size:16px"><button class="btn lime">Add</button></form>` : ''}
      <p class="note">The first person is blue, the second orange, on every screen.</p></div>

    <label class="field"><span>Gym name (shown on Home)</span><input id="gym-name" value="${esc(gym.settings().gymName || '')}" placeholder="Your gym"></label>

    <h3>Machines</h3>
    <p class="note">${ms.length} machines, ${withPhoto} with a photo. Photos are kept in the "Machine photos" folder on your Google Drive, never in the public code.</p>
    <button class="btn soft" data-act="add-catalog">Add the Gym80 catalogue</button>
    <label class="btn soft">Add photos (pick the machine photo files)<input type="file" id="photo-files" accept="image/*" multiple hidden></label>
    <p class="status" id="photo-status"></p>

    <h3>Data on Google Drive</h3>
    <p class="note">Shares your programs and log between both phones through your own gateway script. Without it, everything stays on this phone. Setup: see the README.</p>
    <label class="field"><span>Gateway address (ends in /exec)</span><input id="gw-url" type="url" value="${esc(c.url || '')}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>
    <label class="field"><span>App key</span><input id="gw-key" type="password" value="${esc(c.key || '')}" autocomplete="off"></label>
    <div class="inline"><button class="btn lime" data-act="gw-save">Save and test</button><button class="btn soft" data-act="gw-clear">Disconnect</button></div>
    <p class="status" id="gw-status"></p>

    <h3>Version</h3>
    <p class="note" id="version">Version ${BUILD}.</p>
    <button class="btn soft" data-act="force-update">Force update</button>
  </div>`;
}

async function loadCatalog() {
  const res = await fetch('data/catalog.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('The machine catalogue could not be loaded.');
  return (await res.json()).machines;
}

// Each picked file is matched on its name to the machines with that photo
// file (g80_3016.jpg -> Seated Chest Press), scaled, and saved to Drive once.
// One file can serve several machines (one machine at the gym, two in the app).
async function importPhotos(files) {
  const status = () => $('#photo-status');
  const say = (t) => { const s = status(); if (s) s.textContent = t; };
  if (!gym.machines().some((m) => m.photoFile)) gym.addCatalog(await loadCatalog());
  const byFile = new Map();
  for (const m of gym.machines().filter((x) => x.photoFile)) {
    const k = m.photoFile.toLowerCase();
    byFile.set(k, [...(byFile.get(k) || []), m]);
  }
  const todo = files.map((f) => ({ f, ms: byFile.get(f.name.toLowerCase()) })).filter((x) => x.ms);
  const unknown = files.length - todo.length;
  let done = 0, failed = 0;
  for (const { f, ms } of todo) {
    say(`Saving photo ${done + failed + 1} of ${todo.length}: ${ms.map((m) => m.name).join(' + ')}…`);
    try {
      const ref = await data.savePhoto(await readPhoto(f, 1000));
      for (const m of ms) data.patch(m.id, { photo: ref });
      done++;
    } catch (e) {
      failed++;
    }
  }
  say(`${done} ${done === 1 ? 'photo' : 'photos'} saved${data.isDataConnected() ? ' to Drive' : ' on this phone (they go to Drive once connected)'}.` +
    (failed ? ` ${failed} failed; try those again.` : '') + (unknown ? ` ${unknown} files didn't match a machine name and were skipped.` : ''));
}

let lastVersionCheck = 0;

function wire(root) {
  const gn = root.querySelector('#gym-name');
  gn.addEventListener('change', () => data.put({ ...gym.settings(), id: 'settings', kind: 'settings', gymName: gn.value.trim() }));
  root.querySelector('#photo-files').addEventListener('change', (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    if (files.length) importPhotos(files);
  });
}

const settings = {
  screens: {
    settings: {
      render: settingsScreen,
      after(root) {
        drawSync();
        // Settings redraws with every data change; ask the web for the
        // version at most once a minute.
        if (Date.now() - lastVersionCheck < 60e3) return wire(root);
        lastVersionCheck = Date.now();
        onlineBuild().then((n) => {
          if (n && n > BUILD && $('#version')) $('#version').textContent = `Version ${BUILD}. Version ${n} is online: tap Force update.`;
        });
        wire(root);
      },
    },
  },
  actions: {
    'force-update'() { forceUpdate(); return false; },
    async 'add-catalog'() {
      try {
        const n = gym.addCatalog(await loadCatalog());
        toast(n ? `${n} machines added.` : 'The catalogue is already added.');
      } catch (e) { toast(e.message); }
    },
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
  forms: {
    'add-person'(f) {
      const name = f.name.value.trim();
      if (name) gym.newPerson(name);
    },
  },
};

// ---------------------------------------------------------------- wiring

const modules = [home, train, log, machines, settings];
const SCREENS = Object.assign({}, ...modules.map((m) => m.screens));
const ACTIONS = Object.assign({}, ...modules.map((m) => m.actions || {}));
const FORMS = Object.assign({}, ...modules.map((m) => m.forms || {}));
const TAB_OF = { home: 'home', program: 'home', settings: 'home', log: 'log', machines: 'machines' };

let shown = null;

function route() {
  const m = /^#(\w+)(?:\/(.+))?$/.exec(location.hash || '');
  const name = m && SCREENS[m[1]] ? m[1] : 'home';
  return { name, param: m && m[2] ? decodeURIComponent(m[2]) : '' };
}

function draw({ keepScroll = false } = {}) {
  const r = route();
  if (shown && (shown.name !== r.name || shown.param !== r.param)) {
    const prev = SCREENS[shown.name];
    if (prev.leave) prev.leave();
    keepScroll = false;
  }
  const scr = SCREENS[r.name];
  const y = window.scrollY;
  $('#main').innerHTML = scr.render(r.param);
  shown = r;
  document.body.classList.toggle('white', !!scr.white);
  $('meta[name="theme-color"]').setAttribute('content', scr.white ? '#FFFFFF' : '#0E0F11');
  $('#tabs').hidden = !!scr.white;
  for (const a of $$('#tabs a')) a.classList.toggle('on', a.dataset.tab === TAB_OF[r.name]);
  hydratePhotos($('#main'));
  if (scr.after) scr.after($('#main'), r.param);
  window.scrollTo(0, keepScroll ? y : 0);
}

// Redraw after a data change, but not while someone is typing: wait until
// they leave the field. A sheet's content stays; the page redraws when it closes.
let pending = false;
function redrawSoon() {
  const a = document.activeElement;
  if (a && a !== document.body && $('#main').contains(a) && a.matches('input, textarea, select')) {
    if (!pending) { pending = true; a.addEventListener('blur', () => { pending = false; setTimeout(redrawSoon, 0); }, { once: true }); }
    return;
  }
  if (sheetOpen()) return;
  draw({ keepScroll: true });
}

document.addEventListener('click', async (ev) => {
  if (ev.target.id === 'sheet' || ev.target.closest('[data-close-sheet]')) { closeSheet(); redrawSoon(); return; }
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
  }, el.tagName === 'SELECT' ? 0 : 400);
}

document.addEventListener('input', (ev) => { if (ev.target.matches('[data-item-id]')) saveItemField(ev.target); });
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.matches('select[data-item-id]')) { saveItemField(el); return; }
  for (const m of modules) if (m.onChange && m.onChange(el)) return;
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && sheetOpen()) { closeSheet(); redrawSoon(); } });

// ---------------------------------------------------------------- sync status

function drawSync() {
  const s = data.sync;
  const st = $('#gw-status');
  if (!st || /Testing/.test(st.textContent)) return;
  st.textContent = {
    local: 'Not connected. Everything is kept on this phone only.',
    syncing: 'Saving to Google Drive…',
    synced: 'Connected. Saved on Google Drive.',
    offline: 'Offline. Changes are kept here and sent when back online.',
    error: 'Problem: ' + s.error,
  }[s.state];
}

// ---------------------------------------------------------------- start

document.addEventListener('gymapp:data', redrawSoon);
document.addEventListener('gymapp:sync', drawSync);
// One-time fixes run once the data from Drive is on this device.
document.addEventListener('gymapp:sync', () => {
  if (data.sync.state === 'synced') {
    const a = gym.runTrainerFix(), b = gym.runMeasuresFix(), c = gym.runOfficialFix(), d = gym.runEquipmentFix(), e = gym.runTrxFix();
    if (a || b || c || d || e) toast('Machines and logged sets updated.');
  }
});
window.addEventListener('hashchange', () => { closeSheet(); draw(); });

registerServiceWorker();
await data.loadData();
draw();
data.startSync();
if (data.deviceCopyFailed) toast('This phone could not save a copy of your data.');
