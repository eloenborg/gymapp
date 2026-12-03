// The library: the machines in Ebbe's gym (with photos) and the exercises
// done on them, each with its own progress chart and history.

import * as data from './data.js';
import * as gym from './gym.js';
import * as charts from './charts.js';
import { esc, go, fmtDay, openSheet, closeSheet, photoTag, readPhoto, toast } from './ui.js';

let tab = 'machines';
let metric = '';            // chosen chart metric on an exercise screen
let allRows = false;        // show the whole history table

// ---------------------------------------------------------------- the library

function libraryScreen() {
  let h = `<h1>Library</h1>
    <div class="tabs"><button class="${tab === 'machines' ? 'on' : ''}" data-act="lib-tab" data-libtab="machines">Machines</button>
    <button class="${tab === 'exercises' ? 'on' : ''}" data-act="lib-tab" data-libtab="exercises">Exercises</button></div>`;

  if (tab === 'machines') {
    const eqs = gym.equipment();
    h += `<div class="row"><button data-act="eq-new">+ Add a machine</button></div>`;
    if (!eqs.length) {
      h += `<p class="muted">Take a photo of each machine at your gym and name it. Claude can then look at the photos and build routines that fit your gym's equipment.</p>`;
    }
    h += `<div class="grid">` + eqs.map((e) => {
      const n = gym.exercises().filter((x) => x.equipmentId === e.id).length;
      return `<a class="tile-photo" href="#equipment/${e.id}">${photoTag(e.photo, 'photo', e.name)}
        <strong>${esc(e.name)}</strong><small class="muted">${n} ${n === 1 ? 'exercise' : 'exercises'}</small></a>`;
    }).join('') + `</div>`;
  } else {
    const xs = gym.exercises();
    h += `<form class="row" data-form="ex-new"><input name="name" placeholder="New exercise, e.g. Leg press" autocomplete="off" required><button>Add</button></form>`;
    h += xs.length ? `<ul class="list">` + xs.map((x) => {
      const eq = data.get(x.equipmentId);
      const n = gym.exerciseHistory(x.id).length;
      return `<li><a class="rowlink" href="#exercise/${x.id}">${photoTag(eq && eq.photo, 'thumb')}<span><strong>${esc(x.name)}</strong>
        <small class="muted">${esc([eq && eq.name, x.muscles, n ? n + (n === 1 ? ' session' : ' sessions') : ''].filter(Boolean).join(' · '))}</small></span></a></li>`;
    }).join('') + `</ul>` : `<p class="muted">No exercises yet. They are also made when you add one during a session.</p>`;
  }
  return h;
}

// ---------------------------------------------------------------- a machine

function equipmentScreen(id) {
  const e = data.get(id);
  if (!e) return `<p class="muted">This machine was deleted. <a href="#library">Back</a></p>`;
  const xs = gym.exercises().filter((x) => x.equipmentId === id);
  return `<div class="page-head"><a href="#library" class="back">← Library</a>
    <input class="title-input" data-item-id="${e.id}" data-item-field="name" value="${esc(e.name)}" aria-label="Name"></div>
    ${photoTag(e.photo, 'photo big', e.name)}
    <label class="button quiet filebtn">${e.photo ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" capture="environment" data-photo-for="${e.id}" hidden></label>
    <label>Notes (settings, where it is, how to use it)<textarea rows="3" data-item-id="${e.id}" data-item-field="notes">${esc(e.notes || '')}</textarea></label>
    <h2>Exercises on this machine</h2>
    <ul class="list">${xs.map((x) => `<li><a class="rowlink" href="#exercise/${x.id}"><span><strong>${esc(x.name)}</strong><small class="muted">${esc(x.muscles || '')}</small></span><span class="go">→</span></a></li>`).join('')}</ul>
    <form class="row" data-form="ex-new" data-equipment="${e.id}"><input name="name" placeholder="New exercise on this machine" autocomplete="off" required><button>Add</button></form>
    <div class="row end"><button class="quiet danger" data-act="eq-delete">Delete machine</button></div>`;
}

// ---------------------------------------------------------------- an exercise

const METRICS = {
  weight: [['best', 'Heaviest set', 'kg'], ['e1rm', 'Est. 1-rep max', 'kg'], ['volume', 'Volume (kg × reps)', 'kg'], ['reps', 'Most reps', 'reps']],
  reps: [['reps', 'Most reps', 'reps'], ['best', 'Added weight', 'kg']],
  time: [['seconds', 'Longest', 'seconds'], ['best', 'Added weight', 'kg']],
};

let lastExercise = '';
function exerciseScreen(id) {
  if (id !== lastExercise) { allRows = false; lastExercise = id; }
  const x = data.get(id);
  if (!x) return `<p class="muted">This exercise was deleted. <a href="#library">Back</a></p>`;
  const measure = x.measure || 'weight';
  const ms = METRICS[measure];
  if (!ms.some((m) => m[0] === metric)) metric = ms[0][0];
  const [key, , unit] = ms.find((m) => m[0] === metric);
  const eqs = gym.equipment();

  const series = gym.people().map((p) => ({
    name: p.name, slot: gym.personSlot(p.id),
    points: gym.exerciseHistory(id, p.id).filter((r) => r[key] > 0).map((r) => ({
      date: r.date, y: Math.round(r[key] * 10) / 10,
      tip: `${p.name}, ${fmtDay(r.date)}: ${String(Math.round(r[key] * 10) / 10).replace('.', ',')} ${unit}`,
    })),
  })).filter((s) => s.points.length);

  const hist = gym.exerciseHistory(id).reverse();
  let h = `<div class="page-head"><a href="#library" class="back">← Library</a>
    <input class="title-input" data-item-id="${x.id}" data-item-field="name" value="${esc(x.name)}" aria-label="Name"></div>`;

  h += `<h2>Progress</h2><div class="tabs small">` + ms.map(([k, label]) =>
    `<button class="${k === metric ? 'on' : ''}" data-act="metric" data-m="${k}">${label}</button>`).join('') + `</div>`;
  h += series.length ? `<div class="chart-box">${charts.lines(series, { unit })}</div>` : `<p class="muted">Log this exercise in a session to see progress here.</p>`;

  h += `<h2>Details</h2>
    <label>Machine<select data-item-id="${x.id}" data-item-field="equipmentId">
      <option value="">None (free weights, bodyweight…)</option>
      ${eqs.map((e) => `<option value="${e.id}" ${e.id === x.equipmentId ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
    <label>Logged as<select data-item-id="${x.id}" data-item-field="measure">
      <option value="weight" ${measure === 'weight' ? 'selected' : ''}>Weight × reps</option>
      <option value="reps" ${measure === 'reps' ? 'selected' : ''}>Reps (bodyweight)</option>
      <option value="time" ${measure === 'time' ? 'selected' : ''}>Time (seconds)</option></select></label>
    <label>Muscles<input data-item-id="${x.id}" data-item-field="muscles" value="${esc(x.muscles || '')}" placeholder="e.g. legs, glutes"></label>
    <label>Notes<textarea rows="2" data-item-id="${x.id}" data-item-field="notes">${esc(x.notes || '')}</textarea></label>`;

  if (hist.length) {
    const thisYear = gym.today().slice(0, 4);
    const rows = hist.flatMap((r) => {
        const byP = new Map();
        for (const st of r.sets) { if (!byP.has(st.personId)) byP.set(st.personId, []); byP.get(st.personId).push(st); }
        const opts = r.date.startsWith(thisYear) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' };
        return [...byP].map(([pid, xs]) => `<tr><td class="nowrap"><a href="#session/${r.session.id}">${esc(fmtDay(r.date, opts))}</a></td>
          <td>${esc(gym.personName(pid))}</td><td>${xs.map((st) => esc(gym.fmtSet(st, measure))).join(', ')}</td></tr>`);
      });
    h += `<h2>History</h2><table class="table"><thead><tr><th>Date</th><th>Who</th><th>Sets</th></tr></thead><tbody>` +
      (allRows ? rows : rows.slice(0, 12)).join('') + `</tbody></table>` +
      (rows.length > 12 && !allRows ? `<button class="quiet" data-act="all-rows">Show all ${rows.length}</button>` : '');
  }
  h += `<div class="row end"><button class="quiet danger" data-act="ex-delete">Delete exercise</button></div>`;
  return h;
}

// ---------------------------------------------------------------- actions

const currentId = () => (location.hash.match(/^#\w+\/(.+)$/) || [])[1];

async function addPhoto(file, equipmentId) {
  toast('Saving photo…');
  try {
    const pic = await readPhoto(file);
    const ref = await data.savePhoto(pic);
    data.patch(equipmentId, { photo: ref });
    toast(ref.startsWith('local-') ? 'Photo saved here. It goes to Drive when connected.' : 'Photo saved.');
  } catch (e) {
    toast(e.message);
  }
}

export const screens = {
  library: { render: libraryScreen },
  equipment: { render: equipmentScreen },
  exercise: { render: exerciseScreen },
};

export const actions = {
  'lib-tab'(el) { tab = el.dataset.libtab; },
  metric(el) { metric = el.dataset.m; },
  'all-rows'() { allRows = true; },
  'eq-new'() {
    openSheet(`<h2>Add a machine</h2><form data-form="eq-new">
      <label class="button quiet filebtn">Take or pick a photo<input type="file" name="photo" accept="image/*" capture="environment" hidden></label>
      <p class="muted small" id="eq-photo-name"></p>
      <label>Name<input name="name" placeholder="e.g. Chest press (Technogym)" autocomplete="off" required autofocus></label>
      <label>Notes<input name="notes" placeholder="Optional"></label>
      <div class="row end"><button>Save</button></div></form>`, (root) => {
      const f = root.querySelector('input[name=photo]');
      f.addEventListener('change', () => { root.querySelector('#eq-photo-name').textContent = f.files[0] ? 'Photo: ' + f.files[0].name : ''; });
    });
    return false;
  },
  'eq-delete'() {
    const id = currentId();
    const n = gym.exercises().filter((x) => x.equipmentId === id).length;
    if (!confirm(`Delete this machine?${n ? ` Its ${n} exercises are kept, without a machine.` : ''}`)) return false;
    for (const x of gym.exercises()) if (x.equipmentId === id) data.patch(x.id, { equipmentId: '' });
    data.remove(id);
    go('#library');
    return false;
  },
  'ex-delete'() {
    const id = currentId();
    const n = gym.sets().filter((s) => s.exerciseId === id).length;
    if (n) { alert(`This exercise has ${n} logged sets, so it is kept. Rename it instead, or remove it from those sessions first.`); return false; }
    if (!confirm('Delete this exercise?')) return false;
    data.remove(id);
    go('#library');
    return false;
  },
};

export const forms = {
  async 'eq-new'(f) {
    const name = f.name.value.trim();
    if (!name) return;
    const file = f.photo.files[0];
    const e = data.put({ id: gym.uid(), kind: 'equipment', name, notes: f.notes.value.trim(), photo: '' });
    closeSheet();
    go('#equipment/' + e.id);
    if (file) await addPhoto(file, e.id);
  },
  'ex-new'(f) {
    const name = f.name.value.trim();
    if (!name) return;
    const x = gym.newExercise(name, f.dataset.equipment ? { equipmentId: f.dataset.equipment } : {});
    f.reset();
    if (!f.dataset.equipment) go('#exercise/' + x.id);
  },
};

export function onChange(el) {
  if (el.matches('[data-photo-for]') && el.files[0]) { addPhoto(el.files[0], el.dataset.photoFor); return true; }
  return false;
}
