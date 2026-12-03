// Log: every saved session (Sessions), and each person's progress per
// machine (Machines). Tap a session to see its sets, open it again or delete it.

import * as data from './data.js';
import * as gym from './gym.js';
import { esc, ph, fmtDay, openSheet, closeSheet, sheetHead, go } from './ui.js';
import { openMachine } from './machines.js';

let tab = 'Sessions';

function sessionsList() {
  const list = gym.sessions().filter((s) => s.endedAt || gym.setsOf(s.id).length);
  if (!list.length) return `<p class="muted">No sessions yet. Start a workout or a live session on the Train tab, and every set you save shows up here.</p>`;
  return `<div class="stack">` + list.map((s) => {
    const xs = gym.setsOf(s.id);
    const ms = (s.machines || []).filter((mid) => xs.some((x) => x.machineId === mid));
    return `<button class="log-card" data-act="session" data-id="${s.id}">
      <span class="top"><b>${esc(fmtDay(s.date))}</b><span>${s.mode === 'live' ? 'Live with trainer' : esc(s.programName || 'Workout')}${s.endedAt ? '' : ' · open'}</span></span>
      <span class="thumbs">${ms.slice(0, 6).map((mid) => ph(data.get(mid))).join('')}</span>
      <span class="muted small">${ms.length} ${ms.length === 1 ? 'machine' : 'machines'} · ${xs.length} ${xs.length === 1 ? 'set' : 'sets'}</span></button>`;
  }).join('') + `</div>`;
}

function machinesList() {
  const ppl = gym.pair();
  const done = gym.machines().map((m) => ({ m, tr: ppl.map((p) => ({ p, t: gym.trend(m.id, p.id) })) }))
    .filter((x) => x.tr.some((y) => y.t.length))
    .map((x) => ({ ...x, last: Math.max(...x.tr.flatMap((y) => y.t.map((z) => z.date)).map((d) => +new Date(d))) }))
    .sort((a, b) => b.last - a.last);
  if (!done.length) return `<p class="muted">Nothing yet. Each machine you train shows each person's weights here, oldest to newest.</p>`;
  return `<div class="stack">` + done.map(({ m, tr }) => `
    <button class="trend" data-act="machine" data-id="${m.id}">${ph(m)}
      <span class="txt"><b>${esc(m.name)}</b>
      ${tr.map(({ p, t }) => `<span class="c${gym.slot(p.id)}">${esc(p.name)}&nbsp;&nbsp;${t.length ? esc(t.slice(-5).map((z) => gym.kg(z.weight)).join(' → ')) + ' kg' : '–'}</span>`).join('')}</span></button>`).join('') + `</div>`;
}

function logScreen() {
  return `<div class="page" style="gap:16px">
    <div style="display:flex;flex-direction:column;gap:4px"><h1>Log</h1><span class="eyebrow">Every set you two have saved</span></div>
    <div class="seg">${['Sessions', 'Machines'].map((t) => `<button class="${t === tab ? 'on' : ''}" data-act="log-tab" data-t="${t}">${t}</button>`).join('')}</div>
    ${tab === 'Sessions' ? sessionsList() : machinesList()}
  </div>`;
}

function openSession(id) {
  const s = data.get(id);
  if (!s) return;
  const xs = gym.setsOf(s.id);
  const ms = (s.machines || []).filter((mid) => xs.some((x) => x.machineId === mid));
  openSheet(`${sheetHead(fmtDay(s.date, { weekday: 'long', day: 'numeric', month: 'long' }))}
    <p class="muted" style="margin:-8px 0 0">${s.mode === 'live' ? 'Live with trainer' : esc(s.programName || 'Workout')}</p>
    <div class="stack">${ms.map((mid) => {
      const m = data.get(mid) || { name: 'Deleted machine' };
      return `<div class="trend">${ph(m)}<span class="txt"><b>${esc(m.name)}</b>
        ${gym.pair().map((p) => { const mine = xs.filter((x) => x.machineId === mid && x.personId === p.id); return `<span class="c${gym.slot(p.id)}">${esc(p.name)}&nbsp;&nbsp;${mine.length ? esc(mine.map((x) => gym.kg(x.weight) + '×' + x.reps).join(' · ')) : '–'}</span>`; }).join('')}</span></div>`;
    }).join('') || '<p class="muted">No sets saved.</p>'}</div>
    <button class="btn soft" data-act="session-open" data-id="${s.id}">Open to change sets</button>
    <button class="btn danger" data-act="session-delete" data-id="${s.id}">Delete session</button>`);
}

export const screens = { log: { render: logScreen } };

export const actions = {
  'log-tab'(el) { tab = el.dataset.t; },
  session(el) { openSession(el.dataset.id); return false; },
  machine(el) { openMachine(el.dataset.id); return false; },
  'session-open'(el) {
    const s = data.get(el.dataset.id);
    closeSheet();
    go('#' + (s.mode === 'live' ? 'live' : 'workout') + '/' + s.id);
    return false;
  },
  'session-delete'(el) {
    if (!confirm('Delete this session and all its sets?')) return false;
    gym.deleteSession(el.dataset.id);
    closeSheet();
  },
};
