// Home (Train tab) and the program builder (#program/<id>).

import * as data from './data.js';
import * as gym from './gym.js';
import { esc, icon, ph, go, openSheet, closeSheet, sheetHead, $$ } from './ui.js';
import { openPicker } from './machines.js';

// ---------------------------------------------------------------- home

function programMeta(p) {
  const steps = p.steps || [];
  const setsList = [...new Set(steps.map((s) => s.sets || 3))];
  return `${steps.length} ${steps.length === 1 ? 'machine' : 'machines'}` + (setsList.length === 1 && steps.length ? ` · ${setsList[0]} sets each` : '');
}

function homeScreen() {
  const st = gym.settings();
  const ppl = gym.people();
  const ms = gym.machines();
  const open = gym.openSession();
  const next = gym.nextProgram();
  const list = gym.programs();
  let h = `<div class="page">
    <div class="page-top"><div><p class="eyebrow">${esc(st.gymName || 'Your gym')}</p><h1 style="font-size:34px">Ready to train?</h1></div>
      <a class="icon-btn" href="#settings" aria-label="Settings">${icon('gear', 20, 2)}</a></div>`;

  if (!ppl.length || !ms.length || ms.every((m) => !m.photo)) {
    h += `<div class="setup"><h2>Set up</h2><ol>
      <li class="${ppl.length >= 2 ? 'done' : ''}">Add the two of you</li>
      <li class="${ms.length ? 'done' : ''}">Add the machine catalogue</li>
      <li class="${ms.some((m) => m.photo) ? 'done' : ''}">Add the machine photos</li>
      <li class="${data.isDataConnected() ? 'done' : ''}">Connect Google Drive (to share between phones)</li></ol>
      <a class="btn soft" href="#settings">Open Settings</a></div>`;
  }

  if (open) {
    const n = gym.setsOf(open.id).length;
    h += `<a class="live-btn continue" href="#${open.mode === 'live' ? 'live' : 'workout'}/${open.id}">
      <span class="dot-icon">${icon('arrow', 20)}</span>
      <span><b>Continue ${open.mode === 'live' ? 'live session' : esc(open.programName)}</b><small>${n} ${n === 1 ? 'set' : 'sets'} saved so far</small></span></a>`;
  }

  if (next) {
    const imgs = (next.steps || []).slice(0, 3).map((s) => ph(data.get(s.machineId))).join('');
    h += `<div class="next">
      <div class="next-imgs">${imgs}</div>
      <div class="next-body">
        <div class="next-row"><span class="label-lime">Next up</span><span class="muted small">Made by ${next.author === 'trainer' ? 'your trainer' : esc(gym.personName(next.author))}</span></div>
        <div><h2>${esc(next.name)}</h2><p>${esc(programMeta(next))}</p></div>
        <button class="btn lime" data-act="start-program" data-id="${next.id}" ${(next.steps || []).length ? '' : 'disabled'}>Start workout ${icon('arrow', 20)}</button>
      </div></div>`;
  }

  h += `<button class="live-btn" data-act="start-live">
      <span class="dot-icon">${icon('plus', 20)}</span>
      <span><b>Live session with trainer</b><small>Build it as you go. Every set gets saved.</small></span></button>`;

  h += `<div class="section-head"><h3>Programs</h3><span class="muted small">${list.length ? 'Tap to edit' : ''}</span></div>
    <div class="stack">` + list.map((p) => `
      <a class="row-card" href="#program/${p.id}">${ph(data.get((p.steps || [])[0] && p.steps[0].machineId))}
        <span class="txt"><b>${esc(p.name)}</b><span>${esc((p.steps || []).length + ' machines · ' + gym.personName(p.author))}</span></span>
        <span class="chev">${icon('chev', 18, 2.2)}</span></a>`).join('') +
    `<button class="btn dashed" data-act="program-new">${icon('plus', 18)} New program</button></div>`;
  return h + `</div>`;
}

// ---------------------------------------------------------------- the builder

function builderScreen(id) {
  const p = data.get(id);
  if (!p) return `<div class="page"><p class="muted">This program was deleted. <a href="#home">Back</a></p></div>`;
  const authors = [...gym.people().map((x) => ({ id: x.id, name: x.name })), { id: 'trainer', name: 'Trainer' }];
  return `<div class="page" style="padding-top:calc(env(safe-area-inset-top) + 16px);gap:18px">
    <div class="inline"><a class="icon-btn" href="#home" aria-label="Back">${icon('back', 20)}</a><h1 style="font-size:24px">Edit program</h1></div>
    <label class="field"><span>Program name</span><input data-item-id="${p.id}" data-item-field="name" value="${esc(p.name)}"></label>
    <div class="field"><span>Made by</span><div class="seg">${authors.map((a) => `<button class="${a.id === p.author ? 'on' : ''}" data-act="author" data-id="${a.id}">${esc(a.name)}</button>`).join('')}</div></div>
    <div class="section-head"><span class="muted small" style="font-weight:600">Machines in order</span><span class="muted small">Drag to reorder</span></div>
    <div class="builder-list" id="b-list">` + (p.steps || []).map((st, i) => {
      const m = data.get(st.machineId) || { name: 'Deleted machine' };
      return `<div class="b-row" data-i="${i}">
        <button class="handle" data-drag aria-label="Drag ${esc(m.name)} to reorder">${'<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>'}</button>
        ${ph(m)}
        <button class="txt" data-act="step-edit" data-i="${i}"><b>${esc(m.name)}</b><span>${esc(gym.target(st, m))}${stepWeights(st, m)}</span></button>
        <button class="x" data-act="step-remove" data-i="${i}" aria-label="Remove ${esc(m.name)}">${icon('x', 18, 2.2)}</button></div>`;
    }).join('') + `</div>
    <button class="btn dashed" data-act="step-add">${icon('plus', 18)} Add machine from archive</button>
    <a class="btn lime" href="#home">Save program</a>
    <button class="btn danger" data-act="program-delete">Delete program</button>
  </div>`;
}

function stepWeights(st, m) {
  if (!gym.measuresOf(m).includes('weight')) return '';
  const parts = gym.pair().filter((x) => st.w && st.w[x.id]).map((x) => `${x.name} ${gym.kg(st.w[x.id])}`);
  return parts.length ? ' · ' + parts.join(', ') + ' kg' : '';
}

const currentProgram = () => (location.hash.match(/^#program\/(.+)$/) || [])[1];

function setSteps(fn) {
  const p = data.get(currentProgram());
  const steps = (p.steps || []).map((s) => ({ ...s, w: { ...(s.w || {}) } }));
  fn(steps);
  data.patch(p.id, { steps });
}

// Drag to reorder: press the grip, move, let go.
function enableDrag(root) {
  const list = root.querySelector('#b-list');
  if (!list) return;
  list.addEventListener('pointerdown', (ev) => {
    const handle = ev.target.closest('[data-drag]');
    if (!handle) return;
    ev.preventDefault();
    const row = handle.closest('.b-row');
    const rows = $$('.b-row', list);
    const from = rows.indexOf(row);
    const startY = ev.clientY;
    const h = row.getBoundingClientRect().height + 8;
    let to = from;
    row.classList.add('dragging');
    handle.setPointerCapture(ev.pointerId);
    const move = (e) => {
      const dy = e.clientY - startY;
      row.style.transform = `translateY(${dy}px)`;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / h)));
      rows.forEach((r, i) => {
        if (r === row) return;
        const shift = from < to && i > from && i <= to ? -h : from > to && i < from && i >= to ? h : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      rows.forEach((r) => { r.style.transform = ''; });
      row.classList.remove('dragging');
      if (to !== from) setSteps((st) => { const [x] = st.splice(from, 1); st.splice(to, 0, x); });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}

// ---------------------------------------------------------------- screens and actions

export const screens = {
  home: { render: homeScreen },
  program: { render: builderScreen, after: enableDrag },
};

export const actions = {
  'start-program'(el) {
    const open = gym.openSession();
    if (open && !confirm(`A session from today is still open (${open.mode === 'live' ? 'live' : open.programName}). Start a new one anyway?`)) return false;
    const s = gym.startProgram(el.dataset.id);
    go('#workout/' + s.id);
    return false;
  },
  'start-live'() {
    const open = gym.openSession();
    if (open && open.mode === 'live') { go('#live/' + open.id); return false; }
    const s = gym.startLive();
    go('#live/' + s.id);
    return false;
  },
  'program-new'() {
    const p = data.put({ id: gym.uid(), kind: 'program', name: 'New program', author: gym.people()[0] ? gym.people()[0].id : 'trainer', steps: [], order: gym.programs().length });
    go('#program/' + p.id);
    return false;
  },
  author(el) { data.patch(currentProgram(), { author: el.dataset.id }); },
  'step-add'() {
    openPicker('Add machine', (mid) => setSteps((st) => {
      const w = {};
      for (const p of gym.pair()) { const t = gym.trend(mid, p.id); if (t.length && t[t.length - 1].weight) w[p.id] = t[t.length - 1].weight; }
      st.push({ machineId: mid, sets: 3, reps: 10, w });
    }));
    return false;
  },
  'step-remove'(el) { setSteps((st) => st.splice(Number(el.dataset.i), 1)); },
  'step-edit'(el) {
    const i = Number(el.dataset.i);
    const p = data.get(currentProgram());
    const st = p.steps[i];
    const m = data.get(st.machineId);
    const fs = gym.measuresOf(m);
    const box = (name, label, v, mode = 'decimal') => `<label class="field"><span>${esc(label)}</span><input name="${name}" inputmode="${mode}" value="${v}"></label>`;
    openSheet(`${sheetHead(gym.machineName(st.machineId))}
      <form data-form="step-edit" data-i="${i}" class="stack">
        <div class="edit-cols">${box('sets', 'Sets', st.sets || 3, 'numeric')}
          ${fs.filter((f) => f !== 'weight').map((f) => { const v = gym.stepV(st, f); const i_ = gym.info(f);
            return box('t-' + f, i_.label + (i_.unit ? ` (${i_.unit})` : '') + (i_.time ? ' (m:ss)' : ''), v ? gym.fmtInput(f, v) : '', i_.time ? 'text' : 'decimal'); }).join('')}</div>
        ${fs.includes('weight') ? `<div class="edit-cols">${gym.pair().map((x) => `<label class="field"><span class="c${gym.slot(x.id)}">${esc(x.name)} · start kg</span><input name="w-${x.id}" inputmode="decimal" value="${st.w && st.w[x.id] != null ? gym.kg(st.w[x.id]) : ''}"></label>`).join('')}</div>
        <p class="note">Start weights are used the first time. After that, each of you starts from your own last weight on the machine.</p>` : ''}
        <button class="btn lime">Save</button></form>`);
    return false;
  },
  'program-delete'() {
    if (!confirm('Delete this program? Workouts done with it stay in the log.')) return false;
    data.remove(currentProgram());
    go('#home');
    return false;
  },
};

export const forms = {
  'step-edit'(f) {
    const i = Number(f.dataset.i);
    setSteps((st) => {
      st[i].sets = Math.max(1, Math.min(10, Math.round(gym.num(f.sets.value)) || 3));
      const t = {};
      for (const el of f.querySelectorAll('input[name^="t-"]')) { const k = el.name.slice(2); const v = gym.parseV(k, el.value); if (v) t[k] = v; }
      st[i].t = t;
      delete st[i].reps; delete st[i].dist; delete st[i].secs;
      for (const x of gym.pair()) {
        if (!f['w-' + x.id]) continue;
        const v = f['w-' + x.id].value.trim();
        if (v) st[i].w[x.id] = gym.num(v); else delete st[i].w[x.id];
      }
    });
    closeSheet();
  },
};
