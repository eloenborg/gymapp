// The white training screens:
//   #workout/<sessionId>  Today's training: a program as one long list of
//                         machine photos, with both people's weights and set dots.
//   #live/<sessionId>     Live session with the trainer: pick the next machine,
//                         save each set with weight and reps for both people.
// Both have a rest timer per person at the bottom (js/rest.js).

import * as data from './data.js';
import * as gym from './gym.js';
import * as rest from './rest.js';
import { esc, icon, ph, playIcon, safeHref, fmtDay, go, openSheet, closeSheet, sheetHead, toast } from './ui.js';
import { openPicker } from './machines.js';

let editing = '';            // 'machineId|personId' whose weight shows − / +
const drafts = new Map();    // live: 'sessionId|machineId' -> { w: {pid}, r: {pid} }

const current = () => (location.hash.match(/^#(?:workout|live)\/(.+)$/) || [])[1];
const pctx = (pid) => 'c' + gym.slot(pid);

// Tapping the photo opens the how-to video; a machine without one (e.g. one
// just added at the gym) opens its sheet instead, to name it or add a photo.
function howTo(m) {
  const href = safeHref(m && m.howTo);
  if (href) return `href="${esc(href)}" target="_blank" rel="noopener" aria-label="How to use ${esc(m.name)} (opens the how-to page)"`;
  return m && m.id ? `href="#" data-act="machine" data-id="${esc(m.id)}" aria-label="Edit ${esc(m.name)}: name, photo, how-to link"` : 'aria-hidden="true"';
}

function missing() {
  return `<div class="train"><div class="train-head"><div><h1>Session not found</h1></div>
    <a class="round" href="#home" aria-label="Close">${icon('x', 18)}</a></div>
    <p class="live-empty">It may have been deleted on another phone.</p></div>`;
}

function foot(buttons) {
  return `<div class="train-foot">${rest.render()}<div class="foot-btns">${buttons}</div></div>`;
}

// ---------------------------------------------------------------- today's training

function workoutScreen(id) {
  const s = data.get(id);
  if (!s) return missing();
  const ppl = gym.pair();
  const all = gym.setsOf(s.id);
  const list = s.machines || [];
  let complete = 0;

  const items = list.map((mid, i) => {
    const m = data.get(mid) || { name: 'Deleted machine' };
    const step = gym.stepFor(s, mid) || { sets: 3, reps: 10 };
    const f = gym.mainOf(m), unit = gym.info(f).unit || gym.info(f).label, d = gym.stepOf(m, f);
    let allDone = ppl.length > 0;
    const blocks = ppl.map((p, pi) => {
      const w = gym.valueFor(s, mid, p.id, step);
      const key = mid + '|' + p.id;
      const on = editing === key;
      const setLn = gym.settingsLine(m, p.id);
      const mine = all.filter((x) => x.machineId === mid && x.personId === p.id);
      const dots = Array.from({ length: step.sets || 3 }, (_, k) => {
        const n = k + 1;
        const done = mine.some((x) => x.n === n);
        if (!done) allDone = false;
        return `<button data-act="dot" data-m="${mid}" data-p="${p.id}" data-n="${n}" aria-label="${esc(p.name)}, ${esc(m.name)}, set ${n}${done ? ' done' : ''}"><span class="dot ${done ? 'on' : ''}"></span></button>`;
      }).join('');
      return `<div class="pblock ${pi ? 'right' : ''} ${pctx(p.id)}">
        ${setLn ? `<button class="setline" data-act="setup" data-m="${mid}" data-p="${p.id}" aria-label="${esc(p.name)} settings: ${esc(setLn)}. Tap to change">${esc(setLn)}</button>` : ''}
        ${on
          ? `<div class="wbtn on"><span class="nm">${esc(p.name)}</span><span class="w"><input class="winput" data-winput data-m="${mid}" data-p="${p.id}" value="${gym.fmtInput(f, w)}" inputmode="${gym.info(f).time ? 'text' : 'decimal'}" aria-label="${esc(p.name)} ${gym.info(f).label} for ${esc(m.name)}"><span>${unit}</span></span></div>
             <div class="pm"><button data-act="wstep" data-m="${mid}" data-p="${p.id}" data-d="${-d}" aria-label="Lower ${esc(p.name)} ${gym.info(f).label}">${icon('minus', 16, 2.8)}</button>
             <button data-act="wstep" data-m="${mid}" data-p="${p.id}" data-d="${d}" aria-label="Raise ${esc(p.name)} ${gym.info(f).label}">${icon('plus', 16, 2.8)}</button></div>`
          : `<button class="wbtn" data-act="wedit" data-k="${key}" aria-label="Change ${esc(p.name)} ${gym.info(f).label} for ${esc(m.name)}, now ${gym.kg(w)} ${unit}">
             <span class="nm">${esc(p.name)}</span><span class="w"><b>${gym.fmtInput(f, w)}</b><span>${unit}</span></span></button>`}
        <div class="dots">${dots}</div></div>`;
    }).join('');
    if (allDone) complete++;
    return `<article class="ex">
      <a class="photo-link" ${howTo(m)}>${ph(m)}<span class="fade-top"></span><span class="fade-bottom"></span>
        ${safeHref(m.howTo) ? `<span class="play">${playIcon}</span>` : ''}</a>
      <div class="ex-title"><b>${esc(m.name)}</b>${allDone ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Done"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>` : ''}
        <span class="pos">${i + 1} of ${list.length}</span></div>
      <span class="ex-target">${esc(gym.target(step, m))}</span>
      ${m.credit ? `<span class="credit">${esc(m.credit)}</span>` : ''}
      <div class="ex-people">${blocks}</div></article>`;
  }).join('');

  return `<div class="train">
    <div class="train-head"><div><small>${s.date === gym.today() ? 'Today' : esc(fmtDay(s.date))}</small><h1>${esc(s.programName || 'Workout')}</h1></div>
      <a class="round" href="#home" aria-label="Close workout">${icon('x', 18)}</a></div>
    <div class="who-row">${ppl.map((p) => `<span class="${pctx(p.id)}"><i class="swatch s${gym.slot(p.id)}"></i><span style="color:var(--w-text)">${esc(p.name)}</span></span>`).join('')}
      <span class="right">${complete} of ${list.length} done</span></div>
    ${ppl.length ? '' : `<p class="live-empty">Add the two of you in Settings to log sets.</p>`}
    <div>${items}</div>
    <div class="train-hint">Tap a machine for its how-to video. Tap a weight to type or step it.</div>
    ${foot(s.endedAt
      ? `<button class="btn dark" data-act="reopen">Saved in the log · Reopen</button>`
      : `<button class="btn dark" data-act="finish">Finish workout</button>`)}
  </div>`;
}

// ---------------------------------------------------------------- live session

// What is typed in the set entry, per person and field: d[personId][field].
// Starts from the previous set today, else last time's last set, else the
// program step, else a sensible default.
function draftFor(s, mid) {
  const key = s.id + '|' + mid;
  if (drafts.has(key)) return drafts.get(key);
  const m = data.get(mid);
  const d = {};
  const step = gym.stepFor(s, mid);
  gym.pair().forEach((p, pi) => {
    const mine = gym.setsOf(s.id).filter((x) => x.machineId === mid && x.personId === p.id);
    const prev = mine[mine.length - 1];
    const last = !prev && gym.lastTime(mid, p.id, s.id);
    const src = prev || (last && last.sets[last.sets.length - 1]) || null;
    d[p.id] = {};
    for (const f of gym.measuresOf(m)) {
      let def = gym.stepV(step, f) || { weight: [20, 10][pi] ?? 10, reps: 10, dist: gym.isCardio(m) ? 500 : 20 }[f] || 0;
      if (f === 'weight' && step && step.w && step.w[p.id] != null) def = step.w[p.id];
      d[p.id][f] = src && gym.getV(src, f) ? gym.getV(src, f) : def;
    }
  });
  drafts.set(key, d);
  return d;
}

const setLine = (xs, m) => gym.fmtSets(xs, m);

// One stepper in the set entry: − [typed value] +.
function stepper(mid, p, f, v, m) {
  const label = `${p.name} ${gym.info(f).label}`;
  const st = gym.stepOf(m, f);
  const i = gym.info(f), cap = i.unit ? '' : `<div class="step-cap">${esc(i.label)}</div>`;
  return `${cap}<div class="step"><button data-act="draft" data-m="${mid}" data-p="${p.id}" data-f="${f}" data-d="${-st}" aria-label="Less ${esc(label)}">${icon('minus', 14, 3)}</button>
    <span class="v"><input class="vin" id="d-${f}-${p.id}" data-draft data-m="${mid}" data-p="${p.id}" data-f="${f}" value="${gym.fmtInput(f, v)}" inputmode="${gym.info(f).time ? 'text' : 'decimal'}" aria-label="${esc(label)}">${i.unit ? `<span>${esc(i.unit)}</span>` : ''}</span>
    <button data-act="draft" data-m="${mid}" data-p="${p.id}" data-f="${f}" data-d="${st}" aria-label="More ${esc(label)}">${icon('plus', 14, 3)}</button></div>`;
}

function liveScreen(id) {
  const s = data.get(id);
  if (!s) return missing();
  const ppl = gym.pair();
  const all = gym.setsOf(s.id);
  const list = s.machines || [];
  const curIdx = list.length - 1;
  const live = !s.endedAt;

  const doneRows = list.slice(0, Math.max(0, live ? curIdx : list.length)).map((mid, i) => {
    const m = data.get(mid) || { name: 'Deleted machine' };
    const xs = all.filter((x) => x.machineId === mid);
    return `<button class="done-row" data-act="live-open" data-i="${i}">${ph(m)}
      <span class="txt"><span><b>${esc(m.name)}</b><small>Machine ${i + 1}</small></span>
      ${ppl.map((p) => `<span class="line ${pctx(p.id)}">${esc(p.name)}: ${esc(setLine(xs.filter((x) => x.personId === p.id), m)) || '–'}</span>`).join('')}</span></button>`;
  }).join('');

  let cur = '';
  if (live && curIdx >= 0) {
    const mid = list[curIdx];
    const m = data.get(mid) || { name: 'Deleted machine' };
    const xs = all.filter((x) => x.machineId === mid);
    const ns = [...new Set(xs.map((x) => x.n))].sort((a, b) => a - b);
    const nextN = (ns.length ? Math.max(...ns) : 0) + 1;
    const lasts = ppl.map((p) => ({ p, last: gym.lastTime(mid, p.id, s.id) }));
    const anyLast = lasts.find((x) => x.last);
    const d = draftFor(s, mid);
    const cols = `52px repeat(${Math.max(1, ppl.length)}, minmax(0, 1fr))`;
    cur = `<section aria-label="Current machine">
      <div class="cur-photo"><a class="photo-link" ${howTo(m)}>${ph(m)}<span class="fade-top"></span><span class="fade-bottom"></span>
        ${safeHref(m.howTo) ? `<span class="play">${playIcon}</span>` : ''}</a>
        <div class="ex-title"><b>${esc(m.name)}</b><span class="pos">Machine ${curIdx + 1}</span></div>
        ${m.credit ? `<span class="credit">${esc(m.credit)}</span>` : ''}</div>
      <div class="from-log"><small>From your log · ${anyLast ? esc(fmtDay(anyLast.last.session.date, { day: 'numeric', month: 'short' })) : 'first time'}</small>
        <span>${anyLast ? lasts.map(({ p, last }) => last ? `${esc(p.name)} ${esc(setLine(last.sets, m))}` : `${esc(p.name)} –`).join('&nbsp;&nbsp;·&nbsp;&nbsp;') : 'No sets saved on this machine yet.'}</span></div>
      <div class="sets-table">
        <div class="r h" style="grid-template-columns:${cols}"><span class="n">Set</span>${ppl.map((p) => `<span class="${pctx(p.id)}">${esc(p.name)}</span>`).join('')}</div>
        ${ns.map((n) => `<button class="r" style="grid-template-columns:${cols}" data-act="set-edit" data-m="${mid}" data-n="${n}" aria-label="Change set ${n}">
          <span class="n">${n}</span>${ppl.map((p) => { const x = xs.find((y) => y.n === n && y.personId === p.id); return `<span>${x ? esc(gym.fmtSet(x, m)) + (gym.pace(x) ? `<small class="pace">${gym.pace(x)}</small>` : '') : '–'}</span>`; }).join('')}</button>`).join('')}
      </div>
      <div class="entry"><b>Set ${nextN}</b>
        <div class="entry-cols">${ppl.map((p) => { const setLn = gym.settingsLine(m, p.id); return `<div class="entry-col"><span class="nm ${pctx(p.id)}">${esc(p.name)}</span>
          ${setLn ? `<button class="setline" data-act="setup" data-m="${mid}" data-p="${p.id}" aria-label="${esc(p.name)} settings: ${esc(setLn)}. Tap to change">${esc(setLn)}</button>` : ''}
          ${gym.fieldsOf(m).map((f) => stepper(mid, p, f, d[p.id][f], m)).join('')}</div>`; }).join('')}</div>
        <button class="btn dark" data-act="save-set" data-m="${mid}" data-n="${nextN}" ${ppl.length ? '' : 'disabled'}>Save set ${nextN}</button></div>
    </section>`;
  }

  return `<div class="train">
    <div class="train-head ruled"><div><small class="live">${live ? '<i></i>Live with trainer' : 'Live with trainer · saved'}</small><h1>${s.date === gym.today() ? "Today's session" : esc(fmtDay(s.date, { weekday: 'long', day: 'numeric', month: 'long' }))}</h1></div>
      <a class="round" href="#home" aria-label="Close session">${icon('x', 18)}</a></div>
    ${ppl.length ? '' : `<p class="live-empty">Add the two of you in Settings to log sets.</p>`}
    <div>${doneRows}${cur}
      ${!list.length ? `<p class="live-empty">Pick the first machine the trainer gives you.</p>` : ''}
      ${live ? `<div class="live-next"><button class="btn dashed" data-act="next-machine">${icon('plus', 18)} Next machine</button></div>` : ''}
    </div>
    ${foot(live
      ? `<button class="btn lime" data-act="finish">Finish &amp; save to log</button>
         <button class="round" data-act="save-program" aria-label="Save this session as a program">${icon('bookmark', 20, 2.2)}</button>`
      : `<button class="btn dark" data-act="reopen">Saved in the log · Reopen</button>
         <button class="round" data-act="save-program" aria-label="Save this session as a program">${icon('bookmark', 20, 2.2)}</button>`)}
  </div>`;
}

// Scrolls the current machine to just below the sticky header, so its
// name and photo are in view.
function showCurrent() {
  const sec = document.querySelector('section[aria-label="Current machine"]');
  const head = document.querySelector('.train-head');
  if (!sec) return;
  const top = sec.getBoundingClientRect().top + window.scrollY - (head ? head.offsetHeight : 0);
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

// ---------------------------------------------------------------- set editing (live)

function editSet(mid, n) {
  const s = data.get(current());
  const m = data.get(mid);
  const fs = gym.measuresOf(m);
  const xs = gym.setsOf(s.id).filter((x) => x.machineId === mid && x.n === n);
  openSheet(`${sheetHead(`${gym.machineName(mid)} · set ${n}`)}
    <form data-form="set-edit" data-m="${mid}" data-n="${n}" class="stack">
      ${gym.pair().map((p) => { const x = xs.find((y) => y.personId === p.id); return `<div class="edit-cols">
        ${fs.map((f, i) => `<label class="field"><span class="${pctx(p.id)}">${i ? '' : esc(p.name) + ' · '}${gym.info(f).label}</span><input name="${f}-${p.id}" inputmode="${gym.info(f).time ? 'text' : 'decimal'}" value="${x && gym.getV(x, f) ? gym.fmtInput(f, gym.getV(x, f)) : ''}"></label>`).join('')}</div>`; }).join('')}
      <p class="note">Leave a person's fields empty if they skipped this set.</p>
      <button class="btn dark">Save</button>
      <button type="button" class="btn danger" data-act="set-delete" data-m="${mid}" data-n="${n}">Delete set ${n}</button></form>`, { white: true });
}

// ---------------------------------------------------------------- settings (seat height etc.)

export function editSetup(mid, pid, white = true) {
  const m = data.get(mid);
  const v = gym.setupOf(mid, pid);
  openSheet(`${sheetHead(`${gym.personName(pid)} · ${m.name}`)}
    <form data-form="setup" data-m="${mid}" data-p="${pid}" class="stack">
      ${(m.settings || []).map((n, i) => `<label class="field"><span>${esc(n)}</span><input name="s${i}" value="${esc(v[n] || '')}" autocomplete="off" ${i ? '' : 'autofocus'}></label>`).join('')}
      <button class="btn ${white ? 'dark' : 'lime'}">Save</button>
      <p class="note">Add or rename settings on the machine's sheet (Machines tab).</p></form>`, { white });
}

// ---------------------------------------------------------------- screens and actions

let wakeLock = null;
function keepAwake(on) {
  if (on && !wakeLock && 'wakeLock' in navigator) {
    navigator.wakeLock.request('screen').then((l) => { wakeLock = l; l.addEventListener('release', () => { wakeLock = null; }); }).catch(() => {});
  } else if (!on && wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}

const trainScreen = (render) => ({
  white: true,
  render,
  after(root, id) {
    rest.after();
    const s = data.get(id);
    keepAwake(!!s && !s.endedAt);
    const w = root.querySelector('[data-winput]');
    if (w) { w.focus(); w.select(); }
  },
  leave() { keepAwake(false); editing = ''; },
});

export const screens = {
  workout: trainScreen(workoutScreen),
  live: trainScreen(liveScreen),
};

export const actions = {
  ...rest.actions,
  wedit(el) { editing = editing === el.dataset.k ? '' : el.dataset.k; },
  setup(el) { editSetup(el.dataset.m, el.dataset.p); return false; },
  wstep(el) {
    const s = data.get(current());
    const { m, p } = el.dataset;
    const w = gym.valueFor(s, m, p, gym.stepFor(s, m));
    const next = Math.max(0, Math.round((w + Number(el.dataset.d)) * 100) / 100);
    const ww = { ...(s.w || {}) };
    ww[m] = { ...(ww[m] || {}), [p]: next };
    data.patch(s.id, { w: ww });
  },
  dot(el) {
    const s = data.get(current());
    const { m, p } = el.dataset, n = Number(el.dataset.n);
    const x = gym.setsOf(s.id).find((y) => y.machineId === m && y.personId === p && y.n === n);
    if (x) data.remove(x.id);
    else {
      const step = gym.stepFor(s, m) || { reps: 10 };
      const vals = {};
      for (const f of gym.measuresOf(data.get(m))) vals[f] = gym.valueFor(s, m, p, step, f);
      gym.saveSetValues(s.id, m, p, n, vals);
    }
  },
  draft(el) {
    const s = data.get(current());
    const d = draftFor(s, el.dataset.m);
    const { p, f } = el.dataset;
    readTyped();
    d[p][f] = Math.max(f === 'reps' ? 1 : 0, Math.round(((d[p][f] || 0) + Number(el.dataset.d)) * 100) / 100);
    const out = document.getElementById(`d-${f}-${p}`);
    if (out) out.value = gym.fmtInput(f, d[p][f]);
    return false;
  },
  'save-set'(el) {
    const s = data.get(current());
    const mid = el.dataset.m, n = Number(el.dataset.n);
    readTyped();
    const d = draftFor(s, mid);
    for (const p of gym.pair()) gym.saveSetValues(s.id, mid, p.id, n, d[p.id]);
  },
  'set-edit'(el) { editSet(el.dataset.m, Number(el.dataset.n)); return false; },
  'set-delete'(el) {
    const s = data.get(current());
    for (const x of gym.setsOf(s.id)) if (x.machineId === el.dataset.m && x.n === Number(el.dataset.n)) data.remove(x.id);
    closeSheet();
  },
  'next-machine'() {
    const id = current();
    openPicker('Next machine', (mid) => {
      const s = data.get(id);
      const list = (s.machines || []).filter((x) => x !== mid);
      data.patch(id, { machines: [...list, mid] });
      setTimeout(showCurrent, 80);
    });
    return false;
  },
  // A finished machine in a live session becomes the current one again.
  'live-open'(el) {
    const s = data.get(current());
    if (s.endedAt) return false;
    const list = [...(s.machines || [])];
    const [mid] = list.splice(Number(el.dataset.i), 1);
    data.patch(s.id, { machines: [...list, mid] });
    setTimeout(showCurrent, 80);
  },
  finish() {
    const s = data.get(current());
    const n = gym.setsOf(s.id).length;
    if (!n && !confirm('No sets saved yet. Finish anyway? The empty session is deleted.')) return false;
    if (!n) { gym.deleteSession(s.id); go('#home'); return false; }
    data.patch(s.id, { endedAt: Date.now() });
    toast(`Saved to the log: ${n} ${n === 1 ? 'set' : 'sets'}.`);
    go('#log');
    return false;
  },
  reopen() { data.patch(current(), { endedAt: 0 }); },
  'save-program'() {
    const s = data.get(current());
    if (!(s.machines || []).length) { toast('Add a machine first.'); return false; }
    const name = prompt('Name the program', s.programName || 'Trainer session ' + fmtDay(s.date, { day: 'numeric', month: 'short' }));
    if (!name || !name.trim()) return false;
    gym.programFromSession(s.id, name.trim(), 'trainer');
    toast('Saved as a program.');
    return false;
  },
};

const parseField = (f, v) => gym.parseV(f, v);

// Takes what is typed in the set entry into the drafts (a tap on − / + or
// Save can come before the field's change event).
function readTyped() {
  const s = data.get(current());
  if (!s) return;
  for (const el of document.querySelectorAll('[data-draft]')) {
    const d = draftFor(s, el.dataset.m);
    if (d[el.dataset.p]) d[el.dataset.p][el.dataset.f] = parseField(el.dataset.f, el.value);
  }
}

export const forms = {
  'set-edit'(f) {
    const s = data.get(current());
    const mid = f.dataset.m, n = Number(f.dataset.n);
    const fs = gym.measuresOf(data.get(mid));
    for (const p of gym.pair()) {
      const x = gym.setsOf(s.id).find((y) => y.machineId === mid && y.n === n && y.personId === p.id);
      const v = {};
      for (const fl of fs) v[fl] = parseField(fl, f[fl + '-' + p.id].value);
      if (!fs.some((fl) => v[fl])) { if (x) data.remove(x.id); continue; }
      if (x) data.patch(x.id, gym.setPatch(x, v));
      else gym.saveSetValues(s.id, mid, p.id, n, v);
    }
    closeSheet();
  },
  setup(f) {
    const mid = f.dataset.m, pid = f.dataset.p;
    (data.get(mid).settings || []).forEach((n, i) => gym.setSetting(mid, pid, n, f['s' + i].value));
    closeSheet();
  },
};

// Typing a number: the set entry keeps it in its draft; today's main number
// in a workout is saved on the session.
export function onChange(el) {
  if (el.matches('[data-draft]')) {
    const s = data.get(current());
    const d = draftFor(s, el.dataset.m);
    d[el.dataset.p][el.dataset.f] = parseField(el.dataset.f, el.value);
    return true;
  }
  if (el.matches('[data-winput]')) {
    const s = data.get(current());
    const { m, p } = el.dataset;
    const ww = { ...(s.w || {}) };
    ww[m] = { ...(ww[m] || {}), [p]: Math.max(0, gym.parseV(gym.mainOf(data.get(m)), el.value)) };
    editing = '';
    data.patch(s.id, { w: ww });
    return true;
  }
  return false;
}
