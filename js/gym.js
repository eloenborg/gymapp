// The gym model: what the items are, and the questions the screens ask of them.
//
// Item kinds (all synced through js/data.js, all on Ebbe's Drive):
//   person   { name, order }                 who trains; the first two get the blue and orange colours
//   machine  { code, name, category, brand, note, howTo, photo, credit, catalogId,
//              log: 'weight' | 'distance' | 'reps' | 'cardio' (what a set records, see LOGS),
//              settings: ['Seat height', ...] (names; each person's values are a setup item) }
//              a machine or exercise at the gym. photo = Drive file id of its picture.
//   program  { name, author, steps: [{ machineId, sets, reps, w: { personId: kg } }] }
//              author = a person id, or 'trainer'
//   session  { date: 'YYYY-MM-DD', startedAt, endedAt, mode: 'program' | 'live',
//              programId, programName, machines: [ids in order], people: [ids],
//              w: { machineId: { personId: kg } } }   (today's weights, before a set is saved)
//   set      { sessionId, machineId, personId, n, weight, reps, dist (m), secs, at }
//   setup    { id: 'setup-<machineId>-<personId>', machineId, personId, values: { 'Seat height': '4' } }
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

// ---------------------------------------------------------------- what a set records

// "Logged as": the fields a machine's sets have. weight is the default.
export const LOGS = {
  weight: { label: 'kg × reps', fields: ['weight', 'reps'], main: 'weight' },
  distance: { label: 'kg + metres', fields: ['weight', 'dist'], main: 'weight' },
  reps: { label: 'Reps only', fields: ['reps'], main: 'reps' },
  cardio: { label: 'Distance + time', fields: ['dist', 'secs'], main: 'dist' },
};
export const FIELD = {
  weight: { label: 'kg', unit: 'kg', step: 2.5 },
  reps: { label: 'reps', unit: 'reps', step: 1 },
  dist: { label: 'metres', unit: 'm', step: 10 },
  secs: { label: 'time', unit: '', step: 15 },
};
export const logOf = (m) => (m && LOGS[m.log] ? m.log : 'weight');
export const fieldsOf = (m) => LOGS[logOf(m)].fields;
export const mainOf = (m) => LOGS[logOf(m)].main;
export const stepOf = (m, f) => (f === 'dist' && logOf(m) === 'cardio' ? 50 : FIELD[f].step);

export function mmss(secs) {
  const s = Math.round(secs || 0);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
// '1:30', '1.30', '90' -> seconds
export function parseTime(v) {
  const t = String(v ?? '').trim().replace(',', '.');
  const m = /^(\d+)[:.](\d{1,2})$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return num(t);
}
export const fmtDist = (m) => (m >= 1000 ? kg(Math.round(m / 10) / 100) + ' km' : kg(m) + ' m');

// One field's value for showing: '52,5' (kg), '10', '300 m', '1:05'.
export const fmtField = (f, v) => (f === 'secs' ? mmss(v) : f === 'dist' ? fmtDist(v || 0) : kg(v || 0));

// One set, as short as it can be: 50×10 · 110 kg · 20 m · 10 reps · 300 m in 1:05.
export function fmtSet(st, m) {
  const log = logOf(m);
  if (log === 'distance') return (st.weight ? kg(st.weight) + ' kg · ' : '') + (st.dist ? fmtDist(st.dist) : '– m');
  if (log === 'reps') return (st.reps || 0) + ' reps' + (st.weight ? ' + ' + kg(st.weight) + ' kg' : '');
  if (log === 'cardio') {
    const parts = [st.dist ? fmtDist(st.dist) : '', st.secs ? mmss(st.secs) : ''].filter(Boolean);
    return parts.length ? parts.join(' in ') : 'done';
  }
  return kg(st.weight) + '×' + (st.reps || 0);
}
export const fmtSets = (xs, m) => xs.map((x) => fmtSet(x, m)).join(' · ') + (logOf(m) === 'weight' && xs.length ? ' kg' : '');

// Time per 500 m, for cardio sets with both distance and time.
export const pace = (st) => (st.dist && st.secs ? mmss((st.secs / st.dist) * 500) + ' /500 m' : '');

// A trend as text: '50 → 52,5 → 55 kg', '200 → 300 m'.
export function fmtTrend(t, m) {
  const f = mainOf(m);
  if (!t.length) return '–';
  if (f === 'dist') return t.map((z) => kg(z.value)).join(' → ') + ' m';
  return t.map((z) => kg(z.value)).join(' → ') + (f === 'weight' ? ' kg' : ' reps');
}

// ---------------------------------------------------------------- settings per machine

export const setupId = (machineId, personId) => 'setup-' + machineId + '-' + personId;
export const setupOf = (machineId, personId) => (data.get(setupId(machineId, personId)) || {}).values || {};
export function setSetting(machineId, personId, name, value) {
  const id = setupId(machineId, personId);
  const values = { ...setupOf(machineId, personId), [name]: String(value ?? '').trim() };
  if (!values[name]) delete values[name];
  return data.put({ id, kind: 'setup', machineId, personId, values });
}
// 'Seat 4 · Leg pad 6' for a person on a machine; '' when it has no settings.
export function settingsLine(m, personId) {
  const names = (m && m.settings) || [];
  if (!names.length) return '';
  const v = setupOf(m.id, personId);
  return names.map((n) => `${n} ${v[n] || '–'}`).join(' · ');
}

// ---------------------------------------------------------------- numbers

export function num(v) {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
export const kg = (n) => (n % 1 ? String(Math.round(n * 10) / 10).replace('.', ',') : String(n || 0));
// A program step's target: '3 × 10 reps', '3 × 20 m', '300 m in 1:30'.
export function target(step, m) {
  if (!step) return '';
  const log = logOf(m), sets = step.sets || 3;
  if (log === 'distance') return `${sets} × ${fmtDist(step.dist || 20)}`;
  if (log === 'cardio') return [step.dist ? fmtDist(step.dist) : '', step.secs ? mmss(step.secs) : ''].filter(Boolean).join(' in ') || `${sets} rounds`;
  return `${sets} × ${step.reps || 10} reps`;
}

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

// The best of the machine's main number (kg, reps or metres) per session for
// one person, oldest first: [{ date, value, weight }].
export function trend(machineId, personId) {
  const f = mainOf(data.get(machineId));
  const out = new Map();
  for (const st of sets()) {
    if (st.machineId !== machineId || st.personId !== personId) continue;
    const s = data.get(st.sessionId);
    if (!s) continue;
    const v = st[f] || 0;
    const cur = out.get(s.id);
    if (!cur || v > cur.value) out.set(s.id, { date: s.date, value: v, weight: st.weight || 0 });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const STEP_KEY = { reps: 'reps', dist: 'dist', secs: 'secs' };

// The value to show for one field (default: the machine's main number) for a
// person on a machine in a session. The main number: today's (if changed),
// else the last set saved today, else last time's best, else the program's
// starting weight. Other fields: the program's target, else last time's.
export function valueFor(session, machineId, personId, step, field) {
  const m = data.get(machineId);
  const f = field || mainOf(m);
  const main = f === mainOf(m);
  const today_ = ((session.w || {})[machineId] || {})[personId];
  if (main && today_ != null) return today_;
  const mine = setsOf(session.id).filter((x) => x.machineId === machineId && x.personId === personId);
  if (mine.length && mine[mine.length - 1][f]) return mine[mine.length - 1][f];
  if (!main && step && step[STEP_KEY[f]]) return step[STEP_KEY[f]];
  const last = lastTime(machineId, personId, session.id);
  if (last) return main ? Math.max(...last.sets.map((x) => x[f] || 0)) : last.sets[last.sets.length - 1][f] || 0;
  if (f === 'weight') return step && step.w && step.w[personId] != null ? step.w[personId] : 0;
  return { reps: 10, dist: logOf(m) === 'cardio' ? 500 : 20, secs: 0 }[f] || 0;
}
export const weightFor = (session, machineId, personId, step) => valueFor(session, machineId, personId, step);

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

export function saveSet(sessionId, machineId, personId, n, weight, reps, extra = {}) {
  return data.put({ id: uid(), kind: 'set', sessionId, machineId, personId, n, weight: num(weight), reps: Math.round(num(reps)),
    dist: num(extra.dist), secs: Math.round(num(extra.secs)), at: Date.now() });
}

// Saves a set with every field the machine logs, from { weight, reps, dist, secs }.
export function saveSetValues(sessionId, machineId, personId, n, v) {
  return saveSet(sessionId, machineId, personId, n, v.weight, v.reps, { dist: v.dist, secs: v.secs });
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
    const dist = mode(xs.map((x) => x.dist || 0)) || 0, secs = mode(xs.map((x) => x.secs || 0)) || 0;
    return { machineId: mid, sets: ns.size || 3, reps, w, ...(dist ? { dist } : {}), ...(secs ? { secs } : {}) };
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
      log: c.log || 'weight', settings: c.settings || [],
    }, { asDefault: true });
    added++;
  }
  return added;
}

// ---------------------------------------------------------------- one-time fixes

// After the first two trainer sessions (4 and 7 Dec 2026), agreed with Ebbe:
// rename the machines added at the gym, set how each one logs, add the
// settings named, and convert the sets logged before distance and time
// existed. Runs once, on the first device that has the data; an item marks
// it done for every device. Returns true when it changed something.
export const FIX_TRAINER = 'fix-2026-12-trainer-sessions';

export function runTrainerFix() {
  if (data.get(FIX_TRAINER)) return false;
  const byName = (n) => machines().find((m) => m.name.trim().toLowerCase() === n.toLowerCase());
  const renames = [
    ['Glute Drive (by Nautilus)', { name: 'Glute Drive', category: 'Glutes', brand: 'Nautilus' }],
    // Two machines in the app, though it is one machine at the gym.
    ['Abduction', { name: 'Hip Abduction (legs outward)', category: 'Glutes', settings: ['Start width'] }],
    ['Adduction', { name: 'Hip Adduction (legs inward)', category: 'Legs', settings: ['Start width'] }],
    ['Cable to chest pull', { name: 'Kneeling Cable Pulldown', category: 'Back', settings: ['Pulley height'] }],
    ['Plate Loaded Chest Pull', { name: 'Plate-Loaded Lat Pulldown', category: 'Back' }],
    ['Chest push', { name: 'Plate-Loaded Chest Press', category: 'Chest' }],
    ['Push ups', { name: 'Incline Push-ups', category: 'Chest', log: 'reps', settings: ['Bar height'] }],
    ['TRX Mountain Climber/Crunch', { category: 'Core', log: 'reps' }],
    ['Crosstrainer', { name: 'Cross Trainer', category: 'Cardio', log: 'cardio', settings: ['Level'] }],
    ['Farmer Carry', { category: 'Functional', log: 'distance' }],
  ];
  const found = {};
  for (const [from, patch] of renames) {
    const m = byName(from);
    if (m) { found[from] = m.id; data.patch(m.id, patch); }
  }
  if (!Object.keys(found).length) return false;   // this device has no data yet

  const catalog = {
    ROW: { log: 'cardio', settings: ['Damper'] }, SKI: { log: 'cardio', settings: ['Damper'] }, AIRBIKE: { log: 'cardio' },
    SLEDPUSH: { log: 'distance' }, SLEDPULL: { log: 'distance' }, PCRUNCH: { log: 'reps' },
  };
  for (const [cid, patch] of Object.entries(catalog)) {
    const m = data.get(catalogItemId(cid));
    if (m && (!m.log || m.log === 'weight')) data.patch(m.id, patch);
  }

  const setsOn = (id) => (id ? sets().filter((x) => x.machineId === id) : []);
  // Farmer Carry "25 × 5": 25 kg in each hand, 5 = 50 metres.
  for (const x of setsOn(found['Farmer Carry'])) if (!x.dist && x.reps) data.patch(x.id, { dist: x.reps * 10, reps: 0 });
  // Rowing "30 × 1": 300 metres, one set.
  for (const x of setsOn(catalogItemId('ROW'))) if (!x.dist && x.weight) data.patch(x.id, { dist: x.weight * 10, weight: 0, reps: 0 });
  // Sled Push "110 × 1": 110 kg, one set; the distance was not logged.
  for (const x of setsOn(catalogItemId('SLEDPUSH'))) if (x.reps === 1) data.patch(x.id, { reps: 0 });
  // Cross trainer "0 × 1": done, no numbers.
  for (const x of setsOn(found['Crosstrainer'])) if (!x.weight && x.reps === 1) data.patch(x.id, { reps: 0 });
  // Push-ups: the "kg" was the bar height; 7,5 meant the bar sat at 8.
  for (const x of setsOn(found['Push ups'])) {
    if (!x.weight) continue;
    setSetting(found['Push ups'], x.personId, 'Bar height', x.weight === 7.5 ? '8' : kg(x.weight));
    data.patch(x.id, { weight: 0 });
  }
  data.put({ id: FIX_TRAINER, kind: 'fix', at: Date.now() });
  return true;
}
