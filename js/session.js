// Today, a live session in the gym, and the history of sessions.

import * as data from './data.js';
import * as gym from './gym.js';
import { esc, fmtDay, fmtDuration, go, openSheet, closeSheet, photoTag, toast, hydratePhotos } from './ui.js';

// What is typed into each exercise's logger, per session, exercise and person,
// kept between redraws: `${sessionId}|${exerciseId}|${personId}` -> { weight, reps, seconds }.
const drafts = new Map();
// Who is logging in the open session on this device.
let logger = '';
// Keeps the "Who trains?" card open on Today while people are being added.
let introOpen = false;

// ---------------------------------------------------------------- today

function todayScreen() {
  const ppl = gym.people();
  const active = gym.activeSession();
  const list = gym.sessions();
  const week = list.filter((s) => gym.weekOf(s.date) === gym.weekOf(gym.today())).length;
  const streak = gym.weekStreak(list);
  let h = `<h1>Today</h1>`;

  if (!ppl.length || introOpen) {
    h += `<section class="card intro">
      <h2>Who trains?</h2>
      <p class="muted">Add everyone who logs workouts, e.g. you and your training partner. Each set is logged for one person, so you can compare progress.</p>
      ${ppl.length ? `<div class="chips">${ppl.map((p) => `<span class="chip"><i class="sw s${gym.personSlot(p.id)}"></i>${esc(p.name)}</span>`).join('')}</div>` : ''}
      <form class="row" data-form="add-person"><input name="name" placeholder="${ppl.length ? 'Add another person' : 'Your name'}" autocomplete="off" required><button>Add</button></form>
      ${ppl.length ? `<div class="row end"><button class="quiet" data-act="intro-done">Done</button></div>` : ''}
    </section>`;
  }

  if (active) {
    const n = gym.setsOf(active.id).length;
    h += `<a class="card hero" href="#session/${active.id}">
      <span class="pill live">In progress</span>
      <strong>${esc(active.routineName || 'Session')}</strong>
      <span class="muted">${n} ${n === 1 ? 'set' : 'sets'} logged · started ${new Date(active.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      <span class="go">Continue →</span></a>`;
  } else {
    h += `<button class="big" data-act="start" data-id="">Start a session</button>
      <p class="muted center">Log as you go: with your trainer, or from one of your routines.</p>`;
  }

  const rs = gym.routines();
  if (rs.length && !active) {
    h += `<h2>Start from a routine</h2><div class="cards">` + rs.map((r) => `
      <div class="card routine">
        <a href="#routine/${r.id}"><strong>${esc(r.name)}</strong></a>
        <span class="muted">${(r.steps || []).length} exercises</span>
        <button data-act="start" data-id="${r.id}">Start</button>
      </div>`).join('') + `</div>`;
  }

  h += `<div class="tiles">
    <div class="tile"><b>${week}</b><span>this week</span></div>
    <div class="tile"><b>${streak}</b><span>${streak === 1 ? 'week' : 'weeks'} in a row</span></div>
    <div class="tile"><b>${list.length}</b><span>sessions in all</span></div>
  </div>`;

  const recent = list.filter((s) => s.endedAt).slice(0, 5);
  if (recent.length) {
    h += `<h2>Recent</h2><ul class="list">` + recent.map(sessionRow).join('') + `</ul>
      <p><a href="#history">All sessions →</a></p>`;
  }
  return h;
}

function sessionRow(s) {
  const xs = gym.setsOf(s.id);
  const exs = new Set(xs.map((x) => x.exerciseId)).size;
  const who = [...new Set(xs.map((x) => x.personId))].map(gym.personName).join(', ');
  return `<li><a class="rowlink" href="#session/${s.id}">
    <span><strong>${esc(s.routineName || 'Session')}</strong><small class="muted">${exs} exercises · ${xs.length} sets${who ? ' · ' + esc(who) : ''}</small></span>
    <time>${fmtDay(s.date)}</time></a></li>`;
}

function historyScreen() {
  const list = gym.sessions();
  if (!list.length) return `<h1>Sessions</h1><p class="muted">No sessions yet.</p>`;
  let h = `<h1>Sessions</h1>`, month = '';
  for (const s of list) {
    const m = fmtDay(s.date, { month: 'long', year: 'numeric' });
    if (m !== month) { h += (month ? '</ul>' : '') + `<h2>${esc(m)}</h2><ul class="list">`; month = m; }
    h += sessionRow(s);
  }
  return h + '</ul>';
}

// ---------------------------------------------------------------- a session

function draftFor(s, exId, personId) {
  const key = s.id + '|' + exId + '|' + personId;
  if (drafts.has(key)) return drafts.get(key);
  const mine = gym.setsOf(s.id).filter((x) => x.exerciseId === exId && x.personId === personId);
  const last = mine[mine.length - 1];
  const prev = !last && gym.lastTime(exId, personId, s.id);
  const plan = (s.plan || {})[exId];
  const src = last || (prev && prev.sets[0]) || plan || {};
  const d = { weight: src.weight || '', reps: src.reps || (plan ? plan.reps : '') || 10, seconds: src.seconds || 30 };
  drafts.set(key, d);
  return d;
}

function stepper(exId, field, value, step, label) {
  return `<div class="stepper"><span class="lbl">${label}</span>
    <button type="button" data-act="step" data-ex="${exId}" data-field="${field}" data-d="${-step}" aria-label="Less">−</button>
    <input data-draft data-ex="${exId}" data-field="${field}" value="${esc(String(value).replace('.', ','))}" inputmode="decimal" aria-label="${label}">
    <button type="button" data-act="step" data-ex="${exId}" data-field="${field}" data-d="${step}" aria-label="More">+</button></div>`;
}

function exerciseCard(s, exId, allSets, idx) {
  const x = data.get(exId) || { name: 'Deleted exercise', measure: 'weight' };
  const eq = x.equipmentId ? data.get(x.equipmentId) : null;
  const plan = (s.plan || {})[exId];
  const measure = x.measure || 'weight';
  const xs = allSets.filter((st) => st.exerciseId === exId);
  const who = s.people && s.people.length ? s.people : [...new Set(xs.map((st) => st.personId))];
  const live = !s.endedAt;

  let h = `<section class="card ex-card" id="ex-${exId}">
    <div class="ex-head">${photoTag(eq && eq.photo, 'thumb', eq ? eq.name : '')}
      <div class="grow"><a href="#exercise/${exId}"><strong>${esc(x.name)}</strong></a>
        <small class="muted">${[eq && esc(eq.name), plan && 'Plan: ' + esc(gym.fmtTarget(plan, measure))].filter(Boolean).join(' · ')}</small>
        ${plan && plan.note ? `<small class="note">${esc(plan.note)}</small>` : ''}</div>
      ${live ? `<button class="icon quiet" data-act="ex-menu" data-ex="${exId}" data-i="${idx}" aria-label="More">⋯</button>` : ''}
    </div>`;

  for (const pid of who) {
    const mine = xs.filter((st) => st.personId === pid);
    if (!mine.length && !(live && pid === logger)) continue;
    h += `<div class="sets"><span class="who"><i class="sw s${gym.personSlot(pid)}"></i>${esc(gym.personName(pid))}</span>` +
      mine.map((st, i) => `<button class="set" data-act="edit-set" data-id="${st.id}"><small>${i + 1}</small> ${esc(gym.fmtSet(st, measure))}</button>`).join('') +
      (plan && plan.sets && mine.length < plan.sets && live ? `<span class="todo">${plan.sets - mine.length} to go</span>` : '') +
      `</div>`;
  }

  if (live && logger) {
    const prev = gym.lastTime(exId, logger, s.id);
    if (prev) h += `<p class="last muted">Last time (${esc(fmtDay(prev.session.date, { day: 'numeric', month: 'short' }))}): ${prev.sets.map((st) => esc(gym.fmtSet(st, measure))).join(', ')}</p>`;
    const d = draftFor(s, exId, logger);
    h += `<div class="logger">`;
    if (measure === 'time') h += stepper(exId, 'seconds', d.seconds, 5, 'Seconds');
    else h += stepper(exId, 'reps', d.reps, 1, 'Reps');
    h += stepper(exId, 'weight', d.weight, 2.5, measure === 'weight' ? 'kg' : '+ kg');
    h += `<button class="log" data-act="log-set" data-ex="${exId}">Log set</button></div>`;
  }
  return h + `</section>`;
}

function sessionScreen(id) {
  const s = data.get(id);
  if (!s) return `<p class="muted">This session was deleted. <a href="#today">Back to Today</a></p>`;
  const ppl = gym.people();
  const inSession = s.people && s.people.length ? s.people : ppl.map((p) => p.id);
  if (!logger || !inSession.includes(logger)) logger = inSession.includes(gym.me()) ? gym.me() : inSession[0] || '';
  const allSets = gym.setsOf(s.id);
  const live = !s.endedAt;
  const dur = (s.endedAt || Date.now()) - (s.startedAt || Date.now());

  let h = `<div class="page-head"><a href="#today" class="back">← Today</a>
    <h1>${esc(s.routineName || 'Session')}</h1>
    <p class="muted">${esc(fmtDay(s.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${live ? 'in progress, ' + fmtDuration(dur) : fmtDuration(dur)}</p></div>`;

  if (ppl.length > 1 && live) {
    h += `<div class="chips"><span class="lbl">Logging for</span>` + inSession.map((pid) =>
      `<button class="chip ${pid === logger ? 'on' : ''}" data-act="logger" data-id="${pid}"><i class="sw s${gym.personSlot(pid)}"></i>${esc(gym.personName(pid))}</button>`).join('') +
      `<button class="chip quiet" data-act="session-people">Who's here?</button></div>`;
  } else if (!ppl.length && live) {
    h += `<p class="card muted">Add yourself in <a href="#settings">Settings</a> (or on Today) to log sets.</p>`;
  }

  (s.exercises || []).forEach((exId, i) => { h += exerciseCard(s, exId, allSets, i); });
  if (!(s.exercises || []).length) h += `<p class="muted center">Add the first exercise your trainer gives you.</p>`;

  if (live) h += `<button class="big quiet" data-act="add-exercise">+ Add exercise</button>`;

  h += `<h2>Notes</h2><textarea data-field-session="notes" rows="3" placeholder="What the trainer said, how it felt…">${esc(s.notes || '')}</textarea>`;

  if (live) {
    h += `<button class="big" data-act="finish">Finish session</button>`;
  } else {
    h += `<div class="row end">
      <button data-act="save-routine">Save as routine</button>
      <button class="quiet" data-act="reopen">Reopen</button>
      <button class="quiet danger" data-act="delete-session">Delete</button></div>`;
  }
  return h;
}

// ---------------------------------------------------------------- the exercise picker
// Shared with routines: openPicker(title, exerciseId => ...).

export function openPicker(title, onPick) {
  const draw = (q) => {
    const ql = q.trim().toLowerCase();
    const used = new Map();
    for (const st of gym.sets()) used.set(st.exerciseId, Math.max(used.get(st.exerciseId) || 0, st.at || 0));
    const list = gym.exercises()
      .filter((x) => !ql || x.name.toLowerCase().includes(ql) || (x.muscles || '').toLowerCase().includes(ql) ||
        ((data.get(x.equipmentId) || {}).name || '').toLowerCase().includes(ql))
      .sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || a.name.localeCompare(b.name));
    const exact = list.some((x) => x.name.toLowerCase() === ql);
    const make = q.trim() && !exact ? `<li><button class="rowlink new" data-pick-new="${esc(q.trim())}">+ New exercise “${esc(q.trim())}”</button></li>` : '';
    return list.map((x) => {
        const eq = data.get(x.equipmentId);
        return `<li><button class="rowlink" data-pick="${x.id}">${photoTag(eq && eq.photo, 'thumb')}<span><strong>${esc(x.name)}</strong><small class="muted">${esc([eq && eq.name, x.muscles].filter(Boolean).join(' · '))}</small></span></button></li>`;
      }).join('') + make +
      (!list.length && !q.trim() ? `<li class="muted">No exercises yet. Type a name to make one.</li>` : '');
  };
  openSheet(`<h2>${esc(title)}</h2>
    <input id="pick-q" placeholder="Search or type a new exercise" autocomplete="off" autofocus>
    <ul class="list pick" id="pick-list">${draw('')}</ul>`, (root) => {
    hydratePhotos(root);
    const q = root.querySelector('#pick-q');
    const ul = root.querySelector('#pick-list');
    q.addEventListener('input', () => { ul.innerHTML = draw(q.value); hydratePhotos(ul); });
    q.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); const b = ul.querySelector('button'); if (b) b.click(); }
    });
    ul.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      let id = b.dataset.pick;
      if (b.dataset.pickNew) id = gym.newExercise(b.dataset.pickNew).id;
      closeSheet();
      onPick(id);
    });
  });
}

// ---------------------------------------------------------------- rest timer
// After a set is logged, a small timer counts the rest. Tap it to stop.

let restEnd = 0, restTimer = null;
function startRest(seconds) {
  restEnd = Date.now() + seconds * 1000;
  clearInterval(restTimer);
  tickRest();
  restTimer = setInterval(tickRest, 250);
}
function tickRest() {
  const el = document.getElementById('rest');
  const left = Math.ceil((restEnd - Date.now()) / 1000);
  if (left <= 0) {
    clearInterval(restTimer);
    if (el && !el.hidden && navigator.vibrate) navigator.vibrate([200, 100, 200]);
    if (el) el.hidden = true;
    return;
  }
  el.hidden = false;
  el.textContent = `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}
export function stopRest() { restEnd = 0; tickRest(); }

// ---------------------------------------------------------------- set editing

function editSet(id) {
  const st = data.get(id);
  if (!st) return;
  const x = data.get(st.exerciseId) || {};
  const ppl = gym.people();
  openSheet(`<h2>${esc(x.name || 'Set')}</h2>
    <form data-form="edit-set" data-id="${id}">
      ${x.measure === 'time'
        ? `<label>Seconds<input name="seconds" inputmode="decimal" value="${st.seconds || ''}"></label>`
        : `<label>Reps<input name="reps" inputmode="decimal" value="${st.reps || ''}"></label>`}
      <label>Weight (kg, empty for bodyweight)<input name="weight" inputmode="decimal" value="${String(st.weight || '').replace('.', ',')}"></label>
      ${ppl.length > 1 ? `<label>Who<select name="personId">${ppl.map((p) => `<option value="${p.id}" ${p.id === st.personId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
      <div class="row end"><button type="button" class="quiet danger" data-act="delete-set" data-id="${id}">Delete set</button><button>Save</button></div>
    </form>`);
}

// ---------------------------------------------------------------- actions

let wakeLock = null;

export const screens = {
  today: { render: todayScreen },
  history: { render: historyScreen },
  session: {
    render: sessionScreen,
    after(root, id) {
      const s = data.get(id);
      if (s && !s.endedAt && 'wakeLock' in navigator && !wakeLock) {
        navigator.wakeLock.request('screen').then((l) => { wakeLock = l; l.addEventListener('release', () => { wakeLock = null; }); }).catch(() => {});
      }
    },
    leave() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } },
  },
};

const current = () => (location.hash.match(/^#session\/(.+)$/) || [])[1];

export const actions = {
  start(el) {
    const active = gym.activeSession();
    const s = active || gym.startSession(el.dataset.id);
    logger = gym.me();
    go('#session/' + s.id);
  },
  logger(el) { logger = el.dataset.id; },
  'intro-done'() { introOpen = false; },
  'session-people'() {
    const s = data.get(current());
    const on = new Set(s.people || []);
    openSheet(`<h2>Who's training?</h2><form data-form="session-people">` +
      gym.people().map((p) => `<label class="check"><input type="checkbox" name="p" value="${p.id}" ${on.has(p.id) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('') +
      `<div class="row end"><button>Done</button></div></form>`);
  },
  step(el) {
    const s = data.get(current());
    const d = draftFor(s, el.dataset.ex, logger);
    const f = el.dataset.field;
    d[f] = Math.max(0, Math.round(((gym.num(d[f]) || 0) + Number(el.dataset.d)) * 100) / 100) || '';
    const input = el.parentElement.querySelector('input');
    if (input) input.value = String(d[f]).replace('.', ',');
    return false;   // no redraw needed
  },
  'log-set'(el) {
    const s = data.get(current());
    if (!logger) { toast('Add yourself in Settings first.'); return false; }
    const d = draftFor(s, el.dataset.ex, logger);
    const x = data.get(el.dataset.ex) || {};
    if (x.measure === 'time' ? !gym.num(d.seconds) : !gym.num(d.reps)) { toast(x.measure === 'time' ? 'How many seconds?' : 'How many reps?'); return false; }
    gym.logSet(s.id, el.dataset.ex, logger, d);
    const plan = (s.plan || {})[el.dataset.ex];
    startRest((plan && plan.rest) || 90);
  },
  'edit-set'(el) { editSet(el.dataset.id); return false; },
  'delete-set'(el) { data.remove(el.dataset.id); closeSheet(); },
  'add-exercise'() {
    const id = current();
    openPicker('Add exercise', (exId) => {
      gym.addExerciseToSession(id, exId);
      setTimeout(() => { const c = document.getElementById('ex-' + exId); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
    });
    return false;
  },
  'ex-menu'(el) {
    const exId = el.dataset.ex;
    openSheet(`<h2>${esc(gym.exerciseName(exId))}</h2><div class="stack">
      <button class="quiet" data-act="ex-move" data-ex="${exId}" data-d="-1">Move up</button>
      <button class="quiet" data-act="ex-move" data-ex="${exId}" data-d="1">Move down</button>
      <button class="quiet" data-act="ex-swap" data-ex="${exId}">Swap for another exercise</button>
      <a class="button quiet" href="#exercise/${exId}">Exercise details and progress</a>
      <button class="quiet danger" data-act="ex-remove" data-ex="${exId}">Remove from session</button></div>`);
    return false;
  },
  'ex-move'(el) {
    const s = data.get(current());
    const list = [...(s.exercises || [])];
    const i = list.indexOf(el.dataset.ex), j = i + Number(el.dataset.d);
    if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; data.patch(s.id, { exercises: list }); }
    closeSheet();
  },
  'ex-swap'(el) {
    const s = data.get(current());
    openPicker('Swap for', (newId) => {
      const list = (s.exercises || []).map((x) => (x === el.dataset.ex ? newId : x));
      const plan = { ...(s.plan || {}) };
      if (plan[el.dataset.ex]) { plan[newId] = { ...plan[el.dataset.ex], exerciseId: newId }; delete plan[el.dataset.ex]; }
      for (const st of gym.setsOf(s.id)) if (st.exerciseId === el.dataset.ex) data.patch(st.id, { exerciseId: newId });
      data.patch(s.id, { exercises: [...new Set(list)], plan });
    });
    return false;
  },
  'ex-remove'(el) {
    const s = data.get(current());
    const n = gym.setsOf(s.id).filter((st) => st.exerciseId === el.dataset.ex).length;
    if (n && !confirm(`Remove it and its ${n} logged ${n === 1 ? 'set' : 'sets'}?`)) return false;
    for (const st of gym.setsOf(s.id)) if (st.exerciseId === el.dataset.ex) data.remove(st.id);
    data.patch(s.id, { exercises: (s.exercises || []).filter((x) => x !== el.dataset.ex) });
    closeSheet();
  },
  finish() {
    const s = data.get(current());
    data.patch(s.id, { endedAt: Date.now() });
    stopRest();
    const n = gym.setsOf(s.id).length;
    toast(`Session saved: ${n} ${n === 1 ? 'set' : 'sets'}.`);
  },
  reopen() { data.patch(current(), { endedAt: 0 }); },
  'save-routine'() {
    const s = data.get(current());
    const name = prompt('Name the routine', s.routineName || 'My routine');
    if (name === null) return false;
    const r = gym.routineFromSession(s.id, name.trim());
    go('#routine/' + r.id);
    return false;
  },
  'delete-session'() {
    if (!confirm('Delete this session and every set in it?')) return false;
    gym.deleteSession(current());
    go('#today');
    return false;
  },
};

export const forms = {
  'add-person'(f) {
    const name = f.name.value.trim();
    if (!name) return;
    const p = gym.newPerson(name);
    if (gym.people().length === 1) gym.setMe(p.id);
    if (location.hash === '' || location.hash === '#today') introOpen = true;
  },
  'session-people'(f) {
    const ids = [...f.querySelectorAll('input[name=p]:checked')].map((i) => i.value);
    data.patch(current(), { people: ids });
    closeSheet();
  },
  'edit-set'(f) {
    const v = { reps: gym.num(f.reps && f.reps.value), seconds: gym.num(f.seconds && f.seconds.value), weight: gym.num(f.weight.value) };
    if (f.personId) v.personId = f.personId.value;
    data.patch(f.dataset.id, v);
    closeSheet();
  },
};

// Typing into a logger keeps the value without redrawing the screen.
export function onInput(el) {
  if (el.matches('[data-draft]')) {
    const s = data.get(current());
    if (s) draftFor(s, el.dataset.ex, logger)[el.dataset.field] = el.value;
    return true;
  }
  if (el.matches('[data-field-session]')) {
    clearTimeout(onInput.t);
    const id = current(), field = el.dataset.fieldSession, value = el.value;
    onInput.t = setTimeout(() => data.patch(id, { [field]: value }), 600);
    return true;
  }
  return false;
}
