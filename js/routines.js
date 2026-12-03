// Routines: planned workouts to take to the gym. Each step is an exercise
// with target sets, reps (or seconds), weight and rest.

import * as data from './data.js';
import * as gym from './gym.js';
import { esc, go, photoTag, safeHref } from './ui.js';
import { openPicker } from './session.js';

function listScreen() {
  const rs = gym.routines();
  let h = `<h1>Routines</h1>
    <div class="row"><button data-act="routine-new">+ New routine</button></div>`;
  if (rs.length) {
    h += `<ul class="list">` + rs.map((r) => {
      const n = gym.sessions().filter((s) => s.routineId === r.id).length;
      return `<li><a class="rowlink" href="#routine/${r.id}"><span><strong>${esc(r.name)}</strong>
        <small class="muted">${(r.steps || []).length} exercises${n ? ' · done ' + n + (n === 1 ? ' time' : ' times') : ''}</small></span><span class="go">→</span></a></li>`;
    }).join('') + `</ul>`;
  } else {
    h += `<p class="muted">No routines yet. Make one here, or finish a session with your trainer and tap <b>Save as routine</b>.</p>`;
  }
  h += `<section class="card hint"><h2>Found a routine online?</h2>
    <p class="muted">Send the link to Claude in a session on this repo. Claude reads the routine, matches each exercise to the machines in your Library (from their photos), and adds it here as a routine you can start at the gym.</p></section>`;
  return h;
}

function field(r, i, key, label, value, mode = 'decimal') {
  return `<label class="mini">${label}<input data-step-i="${i}" data-step-field="${key}" inputmode="${mode}" value="${esc(String(value ?? '').replace('.', ','))}"></label>`;
}

function routineScreen(id) {
  const r = data.get(id);
  if (!r) return `<p class="muted">This routine was deleted. <a href="#routines">Back</a></p>`;
  const steps = r.steps || [];
  const href = safeHref(r.source);
  let h = `<div class="page-head"><a href="#routines" class="back">← Routines</a>
    <input class="title-input" data-item-id="${r.id}" data-item-field="name" value="${esc(r.name)}" aria-label="Routine name"></div>
    <button class="big" data-act="start" data-id="${r.id}">Start this routine</button>`;

  h += `<ol class="steps">` + steps.map((st, i) => {
    const x = data.get(st.exerciseId) || { name: 'Deleted exercise' };
    const eq = x.equipmentId ? data.get(x.equipmentId) : null;
    const m = x.measure || 'weight';
    return `<li class="card step">
      <div class="ex-head">${photoTag(eq && eq.photo, 'thumb')}
        <div class="grow"><a href="#exercise/${st.exerciseId}"><strong>${esc(x.name)}</strong></a>
          <small class="muted">${eq ? esc(eq.name) : 'No machine linked'}</small></div>
        <button class="icon quiet" data-act="step-move" data-i="${i}" data-d="-1" aria-label="Move up">↑</button>
        <button class="icon quiet" data-act="step-move" data-i="${i}" data-d="1" aria-label="Move down">↓</button>
        <button class="icon quiet" data-act="step-remove" data-i="${i}" aria-label="Remove">✕</button></div>
      <div class="row fields">
        ${field(r, i, 'sets', 'Sets', st.sets, 'numeric')}
        ${m === 'time' ? field(r, i, 'seconds', 'Seconds', st.seconds, 'numeric') : field(r, i, 'reps', 'Reps', st.reps, 'numeric')}
        ${field(r, i, 'weight', 'kg', st.weight)}
        ${field(r, i, 'rest', 'Rest (s)', st.rest, 'numeric')}
      </div>
      <input class="note-input" data-step-i="${i}" data-step-field="note" placeholder="Note (form cue, seat setting…)" value="${esc(st.note || '')}">
    </li>`;
  }).join('') + `</ol>
    <button class="big quiet" data-act="step-add">+ Add exercise</button>`;

  h += `<h2>About</h2>
    <label>Notes<textarea rows="3" data-item-id="${r.id}" data-item-field="notes">${esc(r.notes || '')}</textarea></label>
    <label>Source (where the routine came from)<input data-item-id="${r.id}" data-item-field="source" value="${esc(r.source || '')}" placeholder="https://…"></label>
    ${href ? `<p><a href="${esc(href)}" target="_blank" rel="noopener">Open source ↗</a></p>` : ''}
    <div class="row end"><button class="quiet" data-act="routine-copy">Duplicate</button>
    <button class="quiet danger" data-act="routine-delete">Delete routine</button></div>`;
  return h;
}

const current = () => (location.hash.match(/^#routine\/(.+)$/) || [])[1];

function setSteps(fn) {
  const r = data.get(current());
  const steps = (r.steps || []).map((s) => ({ ...s }));
  fn(steps);
  data.patch(r.id, { steps });
}

export const screens = {
  routines: { render: listScreen },
  routine: { render: routineScreen },
};

export const actions = {
  'routine-new'() {
    const r = data.put({ id: gym.uid(), kind: 'routine', name: 'New routine', notes: '', source: '', steps: [] });
    go('#routine/' + r.id);
    return false;
  },
  'step-add'() {
    openPicker('Add to routine', (exId) => {
      const last = gym.exerciseHistory(exId, gym.me()).pop();
      setSteps((st) => st.push({ exerciseId: exId, sets: 3, reps: last ? last.reps || 10 : 10, weight: last ? last.best : 0, seconds: 30, rest: 90, note: '' }));
    });
    return false;
  },
  'step-move'(el) {
    setSteps((st) => {
      const i = Number(el.dataset.i), j = i + Number(el.dataset.d);
      if (j >= 0 && j < st.length) [st[i], st[j]] = [st[j], st[i]];
    });
  },
  'step-remove'(el) { setSteps((st) => st.splice(Number(el.dataset.i), 1)); },
  'routine-copy'() {
    const r = data.get(current());
    const c = data.put({ ...r, id: gym.uid(), name: r.name + ' (copy)', createdAt: undefined });
    go('#routine/' + c.id);
    return false;
  },
  'routine-delete'() {
    if (!confirm('Delete this routine? Sessions done with it are kept.')) return false;
    data.remove(current());
    go('#routines');
    return false;
  },
};

// Step fields save as you type (after a short pause), without a redraw.
export function onInput(el) {
  if (!el.matches('[data-step-i]')) return false;
  const id = current(), i = Number(el.dataset.stepI), f = el.dataset.stepField, raw = el.value;
  clearTimeout(onInput.t[f + i]);
  onInput.t[f + i] = setTimeout(() => {
    const r = data.get(id);
    if (!r) return;
    const steps = (r.steps || []).map((s) => ({ ...s }));
    if (!steps[i]) return;
    steps[i][f] = f === 'note' ? raw : gym.num(raw);
    data.patch(id, { steps });
  }, 500);
  return true;
}
onInput.t = {};
