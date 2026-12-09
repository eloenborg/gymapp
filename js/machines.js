// Machines: the archive of every machine and exercise at the gym (dark), the
// machine sheet, adding a machine with a photo, and the machine picker used
// by the live session and the program builder (white, whole screen).

import * as data from './data.js';
import * as gym from './gym.js';
import { esc, icon, ph, openSheet, closeSheet, sheetHead, readPhoto, toast, safeHref, hydratePhotos, fmtDay } from './ui.js';

let cat = 'All';
let query = '';

const sub = (m) => m.code ? `${(m.brand || '').replace(/^Gym80 /, '') || 'Machine'} ${m.code}` : (m.note || m.category || '');

function matches(m, q, c) {
  if (c !== 'All' && m.category !== c) return false;
  if (!q) return true;
  const s = q.toLowerCase();
  return m.name.toLowerCase().includes(s) || String(m.code || '').toLowerCase().includes(s) || String(m.category || '').toLowerCase().includes(s);
}

const chips = (cur, act) => ['All', ...gym.CATEGORIES].map((c) => `<button class="chip ${c === cur ? 'on' : ''}" data-act="${act}" data-c="${c}">${c}</button>`).join('');

function tiles() {
  const list = gym.machines().filter((m) => matches(m, query, cat));
  if (!list.length) return `<p class="muted">${gym.machines().length ? 'No machines match.' : 'No machines yet.'}</p>`;
  return `<div class="grid">` + list.map((m) => `
    <button class="tile" data-act="machine" data-id="${m.id}">${ph(m)}
      <span class="t"><b>${esc(m.name)}</b><small>${esc(sub(m))}</small></span></button>`).join('') + `</div>`;
}

function machinesScreen() {
  const n = gym.machines().length;
  let h = `<div class="page">
    <div class="page-top"><div><h1>Machines</h1><span class="eyebrow">${n} machines and exercises</span></div>
      <button class="icon-btn lime" data-act="machine-new" aria-label="Add machine with a photo">${icon('camera', 22, 2.2)}</button></div>`;
  if (!n) {
    h += `<div class="setup"><h2>No machines yet</h2>
      <p class="note">Add the machine catalogue and its photos in Settings, or add a machine with the camera button.</p>
      <a class="btn soft" href="#settings">Open Settings</a></div>`;
  }
  h += `<label class="search">${icon('search', 18, 2.2)}<span class="sr">Search machines</span>
      <input id="m-search" type="search" placeholder="Search name or number" value="${esc(query)}" autocomplete="off"></label>
    <div class="chips">${chips(cat, 'cat')}</div>
    <div id="m-tiles">${tiles()}</div></div>`;
  return h;
}

// ---------------------------------------------------------------- one machine

export function openMachine(id) {
  const m = data.get(id);
  if (!m) return;
  const href = safeHref(m.howTo);
  const lines = gym.pair().map((p) => {
    const last = gym.lastTime(m.id, p.id);
    const tr = gym.trend(m.id, p.id).slice(-6);
    return `<span>${esc(p.name)}</span><span class="c${gym.slot(p.id)}">${last
      ? `${esc(gym.fmtSets(last.sets, m))} <span class="muted">(${esc(fmtDay(last.session.date, { day: 'numeric', month: 'short' }))})</span>` +
        (tr.length > 1 ? `<br><span class="muted">${esc(gym.fmtTrend(tr, m))}</span>` : '')
      : '<span class="muted">Not done yet</span>'}</span>`;
  }).join('');
  openSheet(`${sheetHead(m.name)}
    ${ph(m, 'big-photo')}
    ${m.credit ? `<p class="note">${esc(m.credit)}</p>` : ''}
    <div class="kv"><span>Type</span><span>${esc([...new Set([m.category, sub(m)].filter(Boolean))].join(' · '))}</span>${lines}</div>
    ${href ? `<a class="btn lime" href="${esc(href)}" target="_blank" rel="noopener">How-to video ${icon('arrow', 18)}</a>` : ''}
    <label class="field"><span>Name</span><input data-item-id="${m.id}" data-item-field="name" value="${esc(m.name)}"></label>
    <label class="field"><span>Category</span><select data-item-id="${m.id}" data-item-field="category">
      ${gym.CATEGORIES.map((c) => `<option ${c === m.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <div class="field"><span>Logged each set: what makes it harder or easier</span>
      <div class="measure-row">${gym.measuresOf(m).map((f, i) => `<span class="mchip${i ? '' : ' main'}">
        ${i ? `<button data-act="measure-main" data-id="${m.id}" data-f="${esc(f)}" aria-label="Make ${esc(gym.info(f).label)} the main number">${esc(gym.info(f).label)}</button>` : `<b>${esc(gym.info(f).label)}</b><small>main</small>`}
        ${gym.measuresOf(m).length > 1 ? `<button class="x" data-act="measure-remove" data-id="${m.id}" data-f="${esc(f)}" aria-label="Remove ${esc(gym.info(f).label)}">${icon('x', 14, 2.4)}</button>` : ''}</span>`).join('')}</div>
      <form class="inline" data-form="measure-add" data-id="${m.id}"><input name="name" list="measure-names" placeholder="Add, e.g. Level or Incline" autocomplete="off" class="setting-input"><button class="btn soft" style="height:46px">Add</button></form>
      <datalist id="measure-names">${Object.values(gym.MEASURES).filter((x) => !gym.measuresOf(m).some((f) => gym.info(f).label === x.label)).map((x) => `<option value="${x.label}">`).join('')}</datalist>
      <p class="note">The first is the main number, shown big in a workout and followed in Log. Tap another to make it the main one.</p></div>
    <div class="field"><span>Settings: fit the machine to your body, same effort (seat height, leg pad…)</span>
      ${(m.settings || []).map((n, i) => `<div class="setting-row"><b>${esc(n)}</b>
        ${gym.pair().map((p) => `<button class="chip c${gym.slot(p.id)}" data-act="setup-dark" data-m="${m.id}" data-p="${p.id}">${esc(p.name)}: ${esc(gym.setupOf(m.id, p.id)[n] || '–')}</button>`).join('')}
        <button class="x" data-act="setting-remove" data-id="${m.id}" data-i="${i}" aria-label="Remove setting ${esc(n)}">${icon('x', 16, 2.2)}</button></div>`).join('') || '<p class="note">None yet.</p>'}
      <form class="inline" data-form="setting-add" data-id="${m.id}"><input name="name" list="setting-names" placeholder="Add a setting, e.g. Seat height" autocomplete="off" class="setting-input"><button class="btn soft" style="height:46px">Add</button></form>
      <datalist id="setting-names">${['Seat height', 'Back rest', 'Leg pad', 'Chest pad', 'Knee pad', 'Start position', 'Start width', 'Handles', 'Pulley height', 'Foot plate', 'Grip'].map((n) => `<option value="${n}">`).join('')}</datalist></div>
    <label class="field"><span>How-to link (optional, e.g. a YouTube video)</span><input type="url" data-item-id="${m.id}" data-item-field="howTo" value="${esc(m.howTo || '')}" placeholder="https://…" autocomplete="off"></label>
    <label class="btn soft">${m.photo ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" capture="environment" data-photo-for="${m.id}" hidden></label>
    <button class="btn danger" data-act="machine-delete" data-id="${m.id}">Delete machine</button>`);
}

async function addPhoto(file, machineId) {
  toast('Saving photo…');
  try {
    const ref = await data.savePhoto(await readPhoto(file));
    data.patch(machineId, { photo: ref });
    toast(ref.startsWith('local-') ? 'Photo saved here. It goes to Drive when connected.' : 'Photo saved to Drive.');
  } catch (e) {
    toast(e.message);
  }
}

// ---------------------------------------------------------------- the picker

// Whole-screen, white: search, category chips, a photo grid. onPick(machineId).
export function openPicker(title, onPick) {
  let pc = 'All', pq = '';
  const grid = () => {
    const list = gym.machines().filter((m) => matches(m, pq, pc));
    const add = pq && !list.some((m) => m.name.toLowerCase() === pq.toLowerCase())
      ? `<button class="btn dashed" data-new-machine style="grid-column:1/-1">${icon('plus', 18)} Add “${esc(pq)}” as a new machine</button>` : '';
    return add + (list.length ? list.map((m) => `<button data-pick="${m.id}">${ph(m)}<b>${esc(m.name)}</b></button>`).join('')
      : `<p class="muted" style="grid-column:1/-1">${gym.machines().length ? 'No machines match.' : 'No machines yet.'}</p>`);
  };
  openSheet(`${sheetHead(title)}
    <label class="search">${icon('search', 18, 2.2)}<span class="sr">Search machines</span><input type="search" id="pick-q" placeholder="Search machines" autocomplete="off"></label>
    <div class="chips" id="pick-chips">${chips(pc, 'pick-cat')}</div>
    <button class="btn soft" data-new-machine>${icon('camera', 20, 2.2)} New machine</button>
    <div class="pick-grid" id="pick-grid">${grid()}</div>`, { white: true, full: true }, (root) => {
    root.addEventListener('click', (ev) => {
      if (!ev.target.closest('[data-new-machine]')) return;
      ev.stopPropagation();
      newMachine({ name: pq, category: pc === 'All' ? '' : pc, white: true, onCreated: onPick });
    });
    const g = root.querySelector('#pick-grid');
    const redraw = () => { g.innerHTML = grid(); hydratePhotos(g); };
    root.querySelector('#pick-q').addEventListener('input', (ev) => { pq = ev.target.value.trim(); redraw(); });
    root.querySelector('#pick-chips').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-c]');
      if (!b) return;
      ev.stopPropagation();
      pc = b.dataset.c;
      root.querySelector('#pick-chips').innerHTML = chips(pc, 'pick-cat');
      redraw();
    });
    g.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-pick]');
      if (!b) return;
      closeSheet();
      onPick(b.dataset.pick);
    });
  });
}

// ---------------------------------------------------------------- a new machine

// Quick to do mid-workout: a photo and (optionally) a name. Everything can be
// changed later on the machine's sheet. onCreated(machineId) runs right away;
// the photo is saved to Drive in the background (or kept on the phone until
// it is back online).
let created = null;

export function newMachine({ name = '', category = '', white = false, onCreated = null } = {}) {
  created = onCreated;
  openSheet(`${sheetHead('New machine')}
    <form data-form="machine-new" class="stack">
      <label class="btn lime">${icon('camera', 20, 2.2)} <span id="mn-label">Take a photo</span><input type="file" name="photo" accept="image/*" capture="environment" hidden></label>
      <label class="field"><span>Name (you can change it later)</span><input name="name" value="${esc(name)}" placeholder="New machine" autocomplete="off"></label>
      <label class="field"><span>Category</span><select name="category">${gym.CATEGORIES.map((c) => `<option ${c === (category || 'Functional') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <button class="btn ${white ? 'dark' : 'soft'}">${created ? 'Add and use it' : 'Save machine'}</button></form>`, { white }, (root) => {
    const f = root.querySelector('input[name=photo]');
    f.addEventListener('change', () => { root.querySelector('#mn-label').textContent = f.files[0] ? 'Photo taken ✓ (tap to retake)' : 'Take a photo'; });
  });
}

// ---------------------------------------------------------------- actions

export const screens = {
  machines: {
    render: machinesScreen,
    after(root) {
      const s = root.querySelector('#m-search');
      if (s) s.addEventListener('input', () => {
        query = s.value.trim();
        const t = root.querySelector('#m-tiles');
        t.innerHTML = tiles();
        hydratePhotos(t);
      });
    },
  },
};

export const actions = {
  cat(el) { cat = el.dataset.c; },
  machine(el) { openMachine(el.dataset.id); return false; },
  'machine-new'() { newMachine({ category: cat === 'All' ? '' : cat }); return false; },
  'setup-dark'(el) { import('./train.js').then((t) => t.editSetup(el.dataset.m, el.dataset.p, false)); return false; },
  'setting-remove'(el) {
    const m = data.get(el.dataset.id);
    const list = [...(m.settings || [])];
    list.splice(Number(el.dataset.i), 1);
    data.patch(m.id, { settings: list });
    openMachine(m.id);
    return false;
  },
  'measure-main'(el) {
    const m = data.get(el.dataset.id), f = el.dataset.f;
    data.patch(m.id, { measures: [f, ...gym.measuresOf(m).filter((x) => x !== f)] });
    openMachine(m.id);
    return false;
  },
  'measure-remove'(el) {
    const m = data.get(el.dataset.id);
    const list = gym.measuresOf(m).filter((x) => x !== el.dataset.f);
    if (list.length) data.patch(m.id, { measures: list });
    openMachine(m.id);
    return false;
  },
  'machine-delete'(el) {
    const id = el.dataset.id;
    const n = gym.sets().filter((s) => s.machineId === id).length;
    const inPrograms = gym.programs().filter((p) => (p.steps || []).some((s) => s.machineId === id)).length;
    if (n) { alert(`This machine has ${n} saved sets in the log, so it is kept.`); return false; }
    if (!confirm(`Delete this machine?${inPrograms ? ` It is also taken out of ${inPrograms} program${inPrograms > 1 ? 's' : ''}.` : ''}`)) return false;
    for (const p of gym.programs()) if ((p.steps || []).some((s) => s.machineId === id)) data.patch(p.id, { steps: p.steps.filter((s) => s.machineId !== id) });
    data.remove(id);
    closeSheet();
  },
};

export const forms = {
  'measure-add'(f) {
    const m = data.get(f.dataset.id);
    const name = f.name.value.trim();
    if (name) {
      const known = Object.entries(gym.MEASURES).find(([, x]) => x.label.toLowerCase() === name.toLowerCase() || x.unit.toLowerCase() === name.toLowerCase());
      const key = known ? known[0] : gym.customKey(name);
      const patch = {};
      if (!known && key !== 'c-') patch.custom = { ...(m.custom || {}), [key]: name };
      if (key !== 'c-' && !gym.measuresOf(m).includes(key)) patch.measures = [...gym.measuresOf(m), key];
      if (Object.keys(patch).length) data.patch(m.id, patch);
    }
    openMachine(m.id);
  },
  'setting-add'(f) {
    const m = data.get(f.dataset.id);
    const name = f.name.value.trim();
    if (name && !(m.settings || []).includes(name)) data.patch(m.id, { settings: [...(m.settings || []), name] });
    openMachine(m.id);
  },
  async 'machine-new'(f) {
    const name = f.name.value.trim() || 'New machine';
    const file = f.photo.files[0];
    const m = data.put({ id: gym.uid(), kind: 'machine', name, category: f.category.value, code: '', brand: '', note: '', howTo: '', credit: '', photo: '' });
    const then = created;
    created = null;
    closeSheet();
    if (then) then(m.id);
    else toast('Machine added. Tap it to change the name or photo.');
    if (file) await addPhoto(file, m.id);
  },
};

export function onChange(el) {
  if (el.matches('[data-photo-for]') && el.files[0]) { addPhoto(el.files[0], el.dataset.photoFor); return true; }
  return false;
}
