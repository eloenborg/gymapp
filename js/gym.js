// The gym model: what the items are, and the questions the screens ask of them.
//
// Item kinds (all synced through js/data.js, all on Ebbe's Drive):
//   person   { name, order }                 who trains; the first two get the blue and orange colours
//   machine  { code, name, category, brand, note, howTo, photo, credit, catalogId }
//              a machine or exercise at the gym. photo = Drive file id of its picture.
//   program  { name, author, steps: [{ machineId, sets, reps, w: { personId: kg } }] }
//              author = a person id, or 'trainer'
//   session  { date: 'YYYY-MM-DD', startedAt, endedAt, mode: 'program' | 'live',
//              programId, programName, machines: [ids in order], people: [ids],
//              w: { machineId: { personId: kg } } }   (today's weights, before a set is saved)
//   set      { sessionId, machineId, personId, n, weight, reps, at }
//   settings { id: 'settings', gymName }
//
// Sets are items of their own, so two phones can log the same session at once.

import * as data from './data.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function today(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const dayDate = (day) => new Date(day + 'T12:00:00');

export const CATEGORIES = ['Cardio', 'Functional', 'Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Glutes', 'Core'];

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));

// ---------------------------------------------------------------- lists

export const people = () => data.all('person').sort((a, b) => (a.order || 0) - (b.order || 0) || byName(a, b));
export const machines = () => data.all('machine').sort((a, b) =>
  CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || String(a.code || '').localeCompare(String(b.code || '')) || byName(a, b));
export const programs = () => data.all('program').sort((a, b) => (a.order || 0) - (b.order || 0) || byName(a, b));
export const sessions = () => data.all('session').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.startedAt || 0) - (a.startedAt || 0));
export const sets = () => data.all('set');
export const setsOf = (sessionId) => sets().filter((s) => s.sessionId === sessionId).sort((a, b) => (a.n || 0) - (b.n || 0) || (a.at || 0) - (b.at || 0));

export const settings = () => data.get('settings') || { id: 'settings', kind: 'settings' };

export function openSession() {
  return sessions().find((s) => !s.endedAt && s.date === today()) || null;
}

export function personName(id) {
  if (id === 'trainer') return 'Trainer';
  const p = data.get(id);
  return p ? p.name : 'Someone';
}

export function machineName(id) {
  const m = data.get(id);
  return m ? m.name : 'Deleted machine';
}

// Colour slot: 1 = blue, 2 = orange, 0 = grey for anyone past the second.
export function slot(personId) {
  const i = people().findIndex((p) => p.id === personId);
  return i === 0 ? 1 : i === 1 ? 2 : 0;
}

// The two people a training screen shows side by side.
export const pair = () => people().slice(0, 2);

// ---------------------------------------------------------------- numbers

export function num(v) {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
export const kg = (n) => (n % 1 ? String(Math.round(n * 10) / 10).replace('.', ',') : String(n || 0));
export const target = (step) => (step ? `${step.sets || 3} × ${step.reps || 10}` : '');

// ---------------------------------------------------------------- what happened before

// The most recent earlier session where this person did this machine, with its sets.
export function lastTime(machineId, personId, beforeSessionId) {
  const before = beforeSessionId ? data.get(beforeSessionId) : null;
  for (const s of sessions()) {
    if (s.id === beforeSessionId) continue;
    if (before && (s.date > before.date || (s.date === before.date && (s.startedAt || 0) > (before.startedAt || 0)))) continue;
    const xs = setsOf(s.id).filter((x) => x.machineId === machineId && x.personId === personId);
    if (xs.length) return { session: s, sets: xs };
  }
  return null;
}

// Heaviest weight per session for one machine and person, oldest first.
export function trend(machineId, personId) {
  const out = new Map();
  for (const st of sets()) {
    if (st.machineId !== machineId || st.personId !== personId) continue;
    const s = data.get(st.sessionId);
    if (!s) continue;
    const cur = out.get(s.id);
    if (!cur || st.weight > cur.weight) out.set(s.id, { date: s.date, weight: st.weight, reps: st.reps });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// The weight to show for a person on a machine in a session: today's (if
// changed), else the last set saved today, else last time's heaviest, else
// the program's starting weight.
export function weightFor(session, machineId, personId, step) {
  const today_ = ((session.w || {})[machineId] || {})[personId];
  if (today_ != null) return today_;
  const mine = setsOf(session.id).filter((x) => x.machineId === machineId && x.personId === personId);
  if (mine.length) return mine[mine.length - 1].weight;
  const last = lastTime(machineId, personId, session.id);
  if (last) return Math.max(...last.sets.map((x) => x.weight || 0));
  return step && step.w && step.w[personId] != null ? step.w[personId] : 0;
}

// ---------------------------------------------------------------- making things

export function newPerson(name) {
  return data.put({ id: uid(), kind: 'person', name, order: people().length });
}

export function startProgram(programId) {
  const p = data.get(programId);
  return data.put({
    id: uid(), kind: 'session', date: today(), startedAt: Date.now(), endedAt: 0, mode: 'program',
    programId: p.id, programName: p.name, machines: (p.steps || []).map((st) => st.machineId),
    people: pair().map((x) => x.id), w: {},
  });
}

export function startLive() {
  return data.put({
    id: uid(), kind: 'session', date: today(), startedAt: Date.now(), endedAt: 0, mode: 'live',
    programId: '', programName: '', machines: [], people: pair().map((x) => x.id), w: {},
  });
}

export function saveSet(sessionId, machineId, personId, n, weight, reps) {
  return data.put({ id: uid(), kind: 'set', sessionId, machineId, personId, n, weight: num(weight), reps: Math.round(num(reps)), at: Date.now() });
}

export function deleteSession(id) {
  for (const s of setsOf(id)) data.remove(s.id);
  data.remove(id);
}

// The step of the session's program for a machine (if any).
export function stepFor(session, machineId) {
  const p = session.programId ? data.get(session.programId) : null;
  return p ? (p.steps || []).find((st) => st.machineId === machineId) || null : null;
}

// A live session becomes a program: each machine with its number of sets,
// the most-used reps, and each person's heaviest weight.
export function programFromSession(sessionId, name, author = 'trainer') {
  const s = data.get(sessionId);
  const all = setsOf(sessionId);
  const steps = (s.machines || []).map((mid) => {
    const xs = all.filter((x) => x.machineId === mid);
    const ns = new Set(xs.map((x) => x.n));
    const reps = mode(xs.map((x) => x.reps)) || 10;
    const w = {};
    for (const x of xs) w[x.personId] = Math.max(w[x.personId] || 0, x.weight || 0);
    return { machineId: mid, sets: ns.size || 3, reps, w };
  });
  return data.put({ id: uid(), kind: 'program', name, author, steps, order: programs().length });
}

function mode(list) {
  const c = new Map();
  for (const v of list) c.set(v, (c.get(v) || 0) + 1);
  let best = null, n = 0;
  for (const [v, k] of c) if (k > n || (k === n && v > best)) { best = v; n = k; }
  return best;
}

// The program to suggest next: the one after the most recently trained
// program, in list order; the first one when none has been trained yet.
export function nextProgram() {
  const list = programs();
  if (!list.length) return null;
  const last = sessions().find((s) => s.mode === 'program' && s.endedAt && list.some((p) => p.id === s.programId));
  if (!last) return list[0];
  const i = list.findIndex((p) => p.id === last.programId);
  return list[(i + 1) % list.length];
}

// ---------------------------------------------------------------- the catalogue

// Machine ids made from the catalogue are fixed ('m-3016'), so adding the
// catalogue twice, or on two phones at once, never makes copies. They are
// saved as starting copies (put asDefault), so a phone that adds the
// catalogue before it has synced can never wipe the photos another device
// linked: the version on Drive always wins.
export const catalogItemId = (catalogId) => 'm-' + String(catalogId).toLowerCase().replace(/[^a-z0-9]+/g, '-');

export function addCatalog(list) {
  let added = 0;
  for (const c of list) {
    const id = catalogItemId(c.id);
    if (data.get(id)) continue;
    data.put({
      id, kind: 'machine', catalogId: c.id, code: /^\d/.test(c.id) ? c.id : '', name: c.name, category: c.category,
      brand: c.brand || '', note: c.note || '', howTo: c.howTo || '', credit: c.credit || '', photoFile: c.photoFile || '', photo: '',
    }, { asDefault: true });
    added++;
  }
  return added;
}
