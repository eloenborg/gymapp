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
    let allDone = ppl.length > 0;
    const blocks = ppl.map((p, pi) => {
      const w = gym.weightFor(s, mid, p.id, step);
      const key = mid + '|' + p.id;
      const on = editing === key;
      const mine = all.filter((x) => x.machineId === mid && x.personId === p.id);
      const dots = Array.from({ length: step.sets || 3 }, (_, k) => {
        const n = k + 1;
        const done = mine.some((x) => x.n === n);
        if (!done) allDone = false;
        return `<button data-act="dot" data-m="${mid}" data-p="${p.id}" data-n="${n}" aria-label="${esc(p.name)}, ${esc(m.name)}, set ${n}${done ? ' done' : ''}"><span class="dot ${done ? 'on' : ''}"></span></button>`;
      }).join('');
      return `<div class="pblock ${pi ? 'right' : ''} ${pctx(p.id)}">
        <button class="wbtn ${on ? 'on' : ''}" data-act="wedit" data-k="${key}" aria-label="Change ${esc(p.name)} weight for ${esc(m.name)}, now ${gym.kg(w)} kg">
          <span class="nm">${esc(p.name)}</span><span class="w"><b>${gym.kg(w)}</b><span>kg</span></span></button>
        ${on ? `<div class="pm"><button data-act="wstep" data-m="${mid}" data-p="${p.id}" data-d="-2.5" aria-label="Lower ${esc(p.name)} weight">${icon('minus', 16, 2.8)}</button>
          <button data-act="wstep" data-m="${mid}" data-p="${p.id}" data-d="2.5" aria-label="Raise ${esc(p.name)} weight">${icon('plus', 16, 2.8)}</button></div>` : ''}
        <div class="dots">${dots}</div></div>`;
    }).join('');
    if (allDone) complete++;
    return `<article class="ex">
      <a class="photo-link" ${howTo(m)}>${ph(m)}<span class="fade-top"></span><span class="fade-bottom"></span>
        ${safeHref(m.howTo) ? `<span class="play">${playIcon}</span>` : ''}</a>
      <div class="ex-title"><b>${esc(m.name)}</b>${allDone ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Done"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>` : ''}
        <span class="pos">${i + 1} of ${list.length}</span></div>
      <span class="ex-target">${esc(gym.target(step))} reps</span>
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
    <div class="train-hint">Tap a machine for its how-to video. Tap a weight to change it.</div>
    ${foot(s.endedAt
      ? `<button class="btn dark" data-act="reopen">Saved in the log · Reopen</button>`
      : `<button class="btn dark" data-act="finish">Finish workout</button>`)}
  </div>`;
}

// ---------------------------------------------------------------- live session

function draftFor(s, mid) {
  const key = s.id + '|' + mid;
  if (drafts.has(key)) return drafts.get(key);
  const d = { w: {}, r: {} };
  const step = gym.stepFor(s, mid);
  gym.pair().forEach((p, pi) => {
    const mine = gym.setsOf(s.id).filter((x) => x.machineId === mid && x.personId === p.id);
    const prev = mine[mine.length - 1];
    const last = !prev && gym.lastTime(mid, p.id, s.id);
    const lastSet = last && last.sets[last.sets.length - 1];
    d.w[p.id] = prev ? prev.weight : lastSet ? lastSet.weight : step && step.w && step.w[p.id] != null ? step.w[p.id] : [20, 10][pi] ?? 10;
    d.r[p.id] = prev ? prev.reps : lastSet ? lastSet.reps : step ? step.reps : 10;
  });
  drafts.set(key, d);
  return d;
}

const setLine = (xs) => xs.map((x) => gym.kg(x.weight) + '×' + x.reps).join(' · ');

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
      ${ppl.map((p) => `<span class="line ${pctx(p.id)}">${esc(p.name)}: ${esc(setLine(xs.filter((x) => x.personId === p.id))) || '–'}</span>`).join('')}</span></button>`;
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
        <span>${anyLast ? lasts.map(({ p, last }) => last ? `${esc(p.name)} ${esc(setLine(last.sets))} kg` : `${esc(p.name)} –`).join('&nbsp;&nbsp;·&nbsp;&nbsp;') : 'No sets saved on this machine yet.'}</span></div>
      <div class="sets-table">
        <div class="r h" style="grid-template-columns:${cols}"><span class="n">Set</span>${ppl.map((p) => `<span class="${pctx(p.id)}">${esc(p.name)}</span>`).join('')}</div>
        ${ns.map((n) => `<button class="r" style="grid-template-columns:${cols}" data-act="set-edit" data-m="${mid}" data-n="${n}" aria-label="Change set ${n}">
          <span class="n">${n}</span>${ppl.map((p) => { const x = xs.find((y) => y.n === n && y.personId === p.id); return `<span>${x ? `<b>${gym.kg(x.weight)}</b> kg × ${x.reps}` : '–'}</span>`; }).join('')}</button>`).join('')}
      </div>
      <div class="entry"><b>Set ${nextN}</b>
        <div class="entry-cols">${ppl.map((p) => `<div class="entry-col"><span class="nm ${pctx(p.id)}">${esc(p.name)}</span>
          <div class="step"><button data-act="draft" data-m="${mid}" data-p="${p.id}" data-f="w" data-d="-2.5" aria-label="Lower ${esc(p.name)} weight">${icon('minus', 14, 3)}</button>
            <span class="v"><b id="dw-${p.id}">${gym.kg(d.w[p.id])}</b><span>kg</span></span>
            <button data-act="draft" data-m="${mid}" data-p="${p.id}" data-f="w" data-d="2.5" aria-label="Raise ${esc(p.name)} weight">${icon('plus', 14, 3)}</button></div>
          <div class="step"><button data-act="draft" data-m="${mid}" data-p="${p.id}" data-f="r" data-d="-1" aria-label="Fewer reps for ${esc(p.name)}">${icon('minus', 14, 3)}</button>
            <span class="v"><b id="dr-${p.id}">${d.r[p.id]}</b><span>reps</span></span>
            <button data-act="draft" data-m="${mid}" data-p="${p.id}" data-f="r" data-d="1" aria-label="More reps for ${esc(p.name)}">${icon('plus', 14, 3)}</button></div></div>`).join('')}</div>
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
  const xs = gym.setsOf(s.id).filter((x) => x.machineId === mid && x.n === n);
  openSheet(`${sheetHead(`${gym.machineName(mid)} · set ${n}`)}
    <form data-form="set-edit" data-m="${mid}" data-n="${n}" class="stack">
      ${gym.pair().map((p) => { const x = xs.find((y) => y.personId === p.id); return `<div class="edit-cols">
        <label class="field"><span class="${pctx(p.id)}">${esc(p.name)} · kg</span><input name="w-${p.id}" inputmode="decimal" value="${x ? gym.kg(x.weight) : ''}"></label>
        <label class="field"><span class="${pctx(p.id)}">reps</span><input name="r-${p.id}" inputmode="numeric" value="${x ? x.reps : ''}"></label></div>`; }).join('')}
      <p class="note">Leave a person's reps empty if they skipped this set.</p>
      <button class="btn dark">Save</button>
      <button type="button" class="btn danger" data-act="set-delete" data-m="${mid}" data-n="${n}">Delete set ${n}</button></form>`, { white: true });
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
  after(root, id) { rest.after(); const s = data.get(id); keepAwake(!!s && !s.endedAt); },
  leave() { keepAwake(false); editing = ''; },
});

export const screens = {
  workout: trainScreen(workoutScreen),
  live: trainScreen(liveScreen),
};

export const actions = {
  ...rest.actions,
  wedit(el) { editing = editing === el.dataset.k ? '' : el.dataset.k; },
  wstep(el) {
    const s = data.get(current());
    const { m, p } = el.dataset;
    const w = gym.weightFor(s, m, p, gym.stepFor(s, m));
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
      gym.saveSet(s.id, m, p, n, gym.weightFor(s, m, p, step), step.reps || 10);
    }
  },
  draft(el) {
    const s = data.get(current());
    const d = draftFor(s, el.dataset.m);
    const { p, f } = el.dataset;
    const v = (f === 'w' ? d.w : d.r);
    v[p] = Math.max(f === 'w' ? 0 : 1, Math.round(((v[p] || 0) + Number(el.dataset.d)) * 100) / 100);
    const out = document.getElementById((f === 'w' ? 'dw-' : 'dr-') + p);
    if (out) out.textContent = f === 'w' ? gym.kg(v[p]) : v[p];
    return false;
  },
  'save-set'(el) {
    const s = data.get(current());
    const mid = el.dataset.m, n = Number(el.dataset.n);
    const d = draftFor(s, mid);
    for (const p of gym.pair()) gym.saveSet(s.id, mid, p.id, n, d.w[p.id], d.r[p.id]);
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

export const forms = {
  'set-edit'(f) {
    const s = data.get(current());
    const mid = f.dataset.m, n = Number(f.dataset.n);
    for (const p of gym.pair()) {
      const x = gym.setsOf(s.id).find((y) => y.machineId === mid && y.n === n && y.personId === p.id);
      const w = gym.num(f['w-' + p.id].value), r = Math.round(gym.num(f['r-' + p.id].value));
      if (!r) { if (x) data.remove(x.id); continue; }
      if (x) data.patch(x.id, { weight: w, reps: r });
      else gym.saveSet(s.id, mid, p.id, n, w, r);
    }
    closeSheet();
  },
};
