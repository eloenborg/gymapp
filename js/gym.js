// The gym model: what the items are, and the questions the screens ask of them.
//
// Item kinds (all synced through js/data.js, all on Ebbe's Drive):
//   person     { name, order }                       who trains (Ebbe, his wife, ...)
//   equipment  { name, notes, photo }                a machine or station in his gym; photo = Drive file id
//   exercise   { name, equipmentId, measure, muscles, notes }
//                measure: 'weight' (kg × reps) | 'reps' (bodyweight reps) | 'time' (seconds)
//   routine    { name, notes, source, steps: [{ exerciseId, sets, reps, weight, seconds, rest, note }] }
//   session    { date: 'YYYY-MM-DD', startedAt, endedAt, people: [ids], routineId,
//                exercises: [exerciseIds in order], plan: { exerciseId: step }, notes, trainer }
//   set        { sessionId, exerciseId, personId, weight, reps, seconds, at }
//
// Sets are items of their own, so two phones can log in the same session at
// once without overwriting each other.

import * as data from './data.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function today(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const dayDate = (day) => new Date(day + 'T12:00:00');

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));

// ---------------------------------------------------------------- lists

export const people = () => data.all('person').sort((a, b) => (a.order || 0) - (b.order || 0) || byName(a, b));
export const equipment = () => data.all('equipment').sort(byName);
export const exercises = () => data.all('exercise').sort(byName);
export const routines = () => data.all('routine').sort(byName);
export const sessions = () => data.all('session').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.startedAt || 0) - (a.startedAt || 0));
export const sets = () => data.all('set');

export const setsOf = (sessionId) => sets().filter((s) => s.sessionId === sessionId).sort((a, b) => (a.at || 0) - (b.at || 0));

export function activeSession() {
  return sessions().find((s) => !s.endedAt && s.date === today()) || null;
}

export function personName(id) {
  const p = data.get(id);
  return p ? p.name : 'Someone';
}

export function exerciseName(id) {
  const x = data.get(id);
  return x ? x.name : 'Deleted exercise';
}

// The device's own person ("I am ..." in Settings), else the first person.
const ME_KEY = 'gymapp.me';
export function me() {
  let id = '';
  try { id = localStorage.getItem(ME_KEY) || ''; } catch (e) { /* blocked */ }
  if (id && data.get(id)) return id;
  const first = people()[0];
  return first ? first.id : '';
}
export function setMe(id) {
  try { localStorage.setItem(ME_KEY, id); } catch (e) { /* blocked */ }
}

// Person colours: the first three people get fixed chart colours (validated
// for colour-blind separation); more people share a neutral one.
export function personSlot(id) {
  const i = people().findIndex((p) => p.id === id);
  return i >= 0 && i < 3 ? i + 1 : 0;
}

// ---------------------------------------------------------------- making things

export function newPerson(name) {
  return data.put({ id: uid(), kind: 'person', name, order: people().length });
}

export function newExercise(name, fields = {}) {
  return data.put({ id: uid(), kind: 'exercise', name, measure: 'weight', ...fields });
}

export function startSession(routineId) {
  const r = routineId ? data.get(routineId) : null;
  const people_ = people().map((p) => p.id);
  const plan = {};
  const exercises_ = [];
  if (r) for (const st of r.steps || []) {
    if (!exercises_.includes(st.exerciseId)) exercises_.push(st.exerciseId);
    plan[st.exerciseId] = st;
  }
  return data.put({
    id: uid(), kind: 'session', date: today(), startedAt: Date.now(), endedAt: 0,
    people: people_.length ? people_ : [], routineId: r ? r.id : '', routineName: r ? r.name : '',
    exercises: exercises_, plan, notes: '',
  });
}

export function addExerciseToSession(sessionId, exerciseId) {
  const s = data.get(sessionId);
  if (!s || (s.exercises || []).includes(exerciseId)) return;
  data.patch(sessionId, { exercises: [...(s.exercises || []), exerciseId] });
}

export function logSet(sessionId, exerciseId, personId, v) {
  return data.put({ id: uid(), kind: 'set', sessionId, exerciseId, personId,
    weight: num(v.weight), reps: num(v.reps), seconds: num(v.seconds), at: Date.now() });
}

export function deleteSession(id) {
  for (const s of setsOf(id)) data.remove(s.id);
  data.remove(id);
}

// A finished session becomes a routine: each exercise with the sets, reps and
// weight that were done (the first person's numbers, or the most common).
export function routineFromSession(sessionId, name) {
  const s = data.get(sessionId);
  const all = setsOf(sessionId);
  const steps = (s.exercises || []).map((exId) => {
    const xs = all.filter((x) => x.exerciseId === exId);
    const who = xs.length ? xs[0].personId : '';
    const mine = xs.filter((x) => x.personId === who);
    const top = mine.reduce((m, x) => (x.weight > (m ? m.weight : -1) ? x : m), null);
    return { exerciseId: exId, sets: mine.length || 3, reps: top ? top.reps : 10, weight: top ? top.weight : 0,
      seconds: top ? top.seconds : 0, rest: 90, note: '' };
  });
  return data.put({ id: uid(), kind: 'routine', name: name || 'Session ' + s.date, notes: s.notes || '', source: '', steps });
}

// ---------------------------------------------------------------- numbers

export function num(v) {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export const fmtKg = (w) => (w ? String(w).replace('.', ',') + ' kg' : 'BW');

export function fmtSet(st, measure) {
  if (measure === 'time') return (st.seconds || 0) + ' s' + (st.weight ? ' @ ' + fmtKg(st.weight) : '');
  if (measure === 'reps') return (st.reps || 0) + ' reps' + (st.weight ? ' + ' + fmtKg(st.weight) : '');
  return (st.reps || 0) + ' × ' + fmtKg(st.weight);
}

export function fmtTarget(step, measure) {
  if (!step) return '';
  const sets_ = step.sets ? step.sets + ' × ' : '';
  if (measure === 'time') return sets_ + (step.seconds || 30) + ' s' + (step.weight ? ' @ ' + fmtKg(step.weight) : '');
  if (measure === 'reps') return sets_ + (step.reps || 10) + ' reps';
  return sets_ + (step.reps || 10) + (step.weight ? ' @ ' + fmtKg(step.weight) : '');
}

// Estimated one-rep max (Epley). Only for weighted sets of 1-12 reps.
export const e1rm = (st) => (st.weight && st.reps && st.reps <= 12 ? st.weight * (1 + (st.reps - 1) / 30) : 0);

// What a person did on an exercise in their most recent earlier session.
export function lastTime(exerciseId, personId, beforeSessionId) {
  const before = beforeSessionId ? data.get(beforeSessionId) : null;
  for (const s of sessions()) {
    if (s.id === beforeSessionId) continue;
    if (before && (s.date > before.date || (s.date === before.date && (s.startedAt || 0) > (before.startedAt || 0)))) continue;
    const xs = setsOf(s.id).filter((x) => x.exerciseId === exerciseId && (!personId || x.personId === personId));
    if (xs.length) return { session: s, sets: xs };
  }
  return null;
}

// One point per session for an exercise and person: the heaviest set, the
// estimated 1RM, the total volume (kg × reps), the most reps, the longest time.
export function exerciseHistory(exerciseId, personId) {
  const bySession = new Map();
  for (const st of sets()) {
    if (st.exerciseId !== exerciseId || (personId && st.personId !== personId)) continue;
    if (!bySession.has(st.sessionId)) bySession.set(st.sessionId, []);
    bySession.get(st.sessionId).push(st);
  }
  const out = [];
  for (const [sid, xs] of bySession) {
    const s = data.get(sid);
    if (!s) continue;
    out.push({
      session: s, date: s.date, sets: xs,
      best: Math.max(0, ...xs.map((x) => x.weight || 0)),
      e1rm: Math.max(0, ...xs.map(e1rm)),
      volume: xs.reduce((t, x) => t + (x.weight || 0) * (x.reps || 0), 0),
      reps: Math.max(0, ...xs.map((x) => x.reps || 0)),
      seconds: Math.max(0, ...xs.map((x) => x.seconds || 0)),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Sessions a person took part in (a set logged, or listed in the session).
export function sessionsFor(personId) {
  if (!personId) return sessions();
  const withSets = new Set(sets().filter((x) => x.personId === personId).map((x) => x.sessionId));
  return sessions().filter((s) => withSets.has(s.id) || (s.people || []).includes(personId) && setsOf(s.id).length === 0);
}

// Monday of the week a day is in, as 'YYYY-MM-DD'.
export function weekOf(day) {
  const d = dayDate(day);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return today(d);
}

// Weeks in a row (ending this week or last week) with at least one session.
export function weekStreak(list) {
  const weeks = new Set(list.map((s) => weekOf(s.date)));
  let d = dayDate(weekOf(today()));
  if (!weeks.has(today(d))) d.setDate(d.getDate() - 7);
  let n = 0;
  while (weeks.has(today(d))) { n++; d.setDate(d.getDate() - 7); }
  return n;
}
