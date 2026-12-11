// The gym model: what the items are, and the questions the screens ask of them.
//
// Item kinds (all synced through js/data.js, all on Ebbe's Drive):
//   person   { name, order }                 who trains; the first two get the blue and orange colours
//   machine  { code, name, category, brand, note, howTo, photo, credit, catalogId,
//              measures: ['weight', 'reps', ...] (logged with every set, see MEASURES; the first is the main one),
//              custom: { 'c-key': 'Name' } (measures with a name of your own),
//              settings: ['Seat height', ...] (fit only; each person's values are a setup item) }
//              a machine or exercise at the gym. photo = Drive file id of its picture.
//   program  { name, author, steps: [{ machineId, sets, reps, w: { personId: kg } }] }
//              author = a person id, or 'trainer'
//   session  { date: 'YYYY-MM-DD', startedAt, endedAt, mode: 'program' | 'live',
//              programId, programName, machines: [ids in order], people: [ids],
//              w: { machineId: { personId: kg } } }   (today's weights, before a set is saved)
//   set      { sessionId, machineId, personId, n, weight, reps, dist (m), secs, x: { level, damper, bar, ... }, at }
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

// Measures: the numbers logged with every set, chosen per machine from this
// list (or a name of your own). They are what makes the exercise harder or
// easier. Settings (further down) only fit the machine to a person's body.
// A machine's first measure is its main number: the big one in a workout,
// and the one Log and progress follow.
export const MEASURES = {
  weight: { label: 'Weight', unit: 'kg', step: 2.5 },
  reps: { label: 'Reps', unit: 'reps', step: 1, whole: true },
  dist: { label: 'Distance', unit: 'm', step: 10 },
  secs: { label: 'Time', unit: '', step: 15, time: true },
  level: { label: 'Level', unit: '', step: 1 },
  damper: { label: 'Damper', unit: '', step: 1 },
  bar: { label: 'Bar height', unit: '', step: 1 },
  incline: { label: 'Incline', unit: '%', step: 0.5 },
  speed: { label: 'Speed', unit: 'km/h', step: 0.5 },
  cal: { label: 'Calories', unit: 'kcal', step: 5, whole: true },
};
// Set fields kept at the top of a set item; every other measure lives in set.x.
const CORE = ['weight', 'reps', 'dist', 'secs'];
export const customKey = (name) => 'c-' + String(name).trim().toLowerCase().replace(/[^a-z0-9æøå]+/g, '-').replace(/^-|-$/g, '');
export function info(f) {
  if (MEASURES[f]) return MEASURES[f];
  const m = data.all('machine').find((x) => (x.custom || {})[f]);
  return { label: (m && m.custom[f]) || f.replace(/^c-/, '').replace(/-/g, ' '), unit: '', step: 1 };
}

// Before measures, a machine had a "log" type; this maps the old types.
const FROM_LOG = { weight: ['weight', 'reps'], distance: ['weight', 'dist'], reps: ['reps'], cardio: ['dist', 'secs'] };
export const measuresOf = (m) => (m && Array.isArray(m.measures) && m.measures.length ? m.measures : FROM_LOG[(m && m.log) || 'weight'] || FROM_LOG.weight);
export const fieldsOf = measuresOf;
export const mainOf = (m) => measuresOf(m)[0];
export const stepOf = (m, f) => info(f).step;
export const isCardio = (m) => { const ms = measuresOf(m); return ms.includes('dist') && ms.includes('secs'); };

// A value of a set (or a program step's target) for a measure.
export const getV = (o, f) => (!o ? 0 : CORE.includes(f) ? o[f] || 0 : ((o.x || {})[f] || 0));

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
export const parseV = (f, v) => (info(f).time ? parseTime(v) : info(f).whole ? Math.round(num(v)) : num(v));
export const fmtDist = (m) => (m >= 1000 ? kg(Math.round(m / 10) / 100) + ' km' : kg(m) + ' m');
// A value as typed in a field: '52,5', '10', '1:05'.
export const fmtInput = (f, v) => (info(f).time ? mmss(v) : kg(v || 0));

// One measure with its unit: '52,5 kg', '10 reps', '300 m', '1:05', 'Bar height 8'.
export function fmtV(f, v) {
  if (f === 'dist') return fmtDist(v);
  if (f === 'secs') return mmss(v);
  const i = info(f);
  return i.unit ? `${kg(v)} ${i.unit}` : `${i.label} ${kg(v)}`;
}

// One set, as short as it can be: 50×10 · 110 kg · 20 m · 10 reps · Bar height 8.
export function fmtSet(st, m) {
  const ms = measuresOf(m);
  const parts = [];
  let rest = ms;
  if (ms.includes('weight') && ms.includes('reps')) {
    parts.push(kg(getV(st, 'weight')) + '×' + (getV(st, 'reps') || 0));
    rest = ms.filter((f) => f !== 'weight' && f !== 'reps');
  }
  if (rest.includes('dist') && rest.includes('secs') && getV(st, 'dist') && getV(st, 'secs')) {
    parts.push(fmtDist(getV(st, 'dist')) + ' in ' + mmss(getV(st, 'secs')));
    rest = rest.filter((f) => f !== 'dist' && f !== 'secs');
  }
  for (const f of rest) if (getV(st, f)) parts.push(fmtV(f, getV(st, f)));
  return parts.length ? parts.join(' · ') : 'done';
}
export const fmtSets = (xs, m) => {
  const ms = measuresOf(m);
  const kgAfter = ms.length === 2 && ms.includes('weight') && ms.includes('reps');
  return xs.map((x) => fmtSet(x, m)).join(' · ') + (kgAfter && xs.length ? ' kg' : '');
};

// Time per 500 m, for sets with both distance and time.
export const pace = (st) => (getV(st, 'dist') && getV(st, 'secs') ? mmss((getV(st, 'secs') / getV(st, 'dist')) * 500) + ' /500 m' : '');

// A trend as text: '50 → 52,5 → 55 kg', '200 → 300 m', 'Level 4 → 6'.
export function fmtTrend(t, m) {
  const f = mainOf(m);
  if (!t.length) return '–';
  const vals = t.map((z) => (f === 'secs' ? mmss(z.value) : kg(z.value))).join(' → ');
  const i = info(f);
  return f === 'dist' ? vals + ' m' : i.unit ? vals + ' ' + i.unit : i.time ? vals : i.label + ' ' + vals;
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
// A program step's target: '3 × 10 reps', '3 × 20 m', '500 m in 2:00 · Level 5'.
// Steps keep targets for every measure but weight in step.t (older steps:
// step.reps / step.dist / step.secs); start weights per person are step.w.
export const stepV = (step, f) => (!step ? 0 : (step.t || {})[f] ?? step[f] ?? 0);

export function target(step, m) {
  if (!step) return '';
  const ms = measuresOf(m).filter((f) => f !== 'weight');
  const parts = ms.map((f) => (stepV(step, f) ? fmtV(f, stepV(step, f)) : '')).filter(Boolean);
  if (ms[0] === 'reps' && stepV(step, 'reps')) parts[0] = stepV(step, 'reps') + ' reps';
  const sets = step.sets || 3;
  return parts.length ? `${sets} × ${parts.join(' · ')}` : `${sets} sets`;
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
    const v = getV(st, f);
    const cur = out.get(s.id);
    if (!cur || v > cur.value) out.set(s.id, { date: s.date, value: v, weight: st.weight || 0 });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// The value to show for one measure (default: the machine's main one) for a
// person on a machine in a session. The main number: today's (if changed),
// else the last set saved today, else last time's best, else the program's
// starting weight. Other measures: the program's target, else last time's.
export function valueFor(session, machineId, personId, step, field) {
  const m = data.get(machineId);
  const f = field || mainOf(m);
  const main = f === mainOf(m);
  const today_ = ((session.w || {})[machineId] || {})[personId];
  if (main && today_ != null) return today_;
  const mine = setsOf(session.id).filter((x) => x.machineId === machineId && x.personId === personId);
  if (mine.length && getV(mine[mine.length - 1], f)) return getV(mine[mine.length - 1], f);
  if (!main && f !== 'weight' && stepV(step, f)) return stepV(step, f);
  const last = lastTime(machineId, personId, session.id);
  if (last) return main ? Math.max(...last.sets.map((x) => getV(x, f))) : getV(last.sets[last.sets.length - 1], f);
  if (f === 'weight') return step && step.w && step.w[personId] != null ? step.w[personId] : 0;
  if (stepV(step, f)) return stepV(step, f);
  return { reps: 10, dist: isCardio(m) ? 500 : 20 }[f] || 0;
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
  const x = {};
  for (const [k, v] of Object.entries(extra)) if (!CORE.includes(k) && num(v)) x[k] = num(v);
  return data.put({ id: uid(), kind: 'set', sessionId, machineId, personId, n, weight: num(weight), reps: Math.round(num(reps)),
    dist: num(extra.dist), secs: Math.round(num(extra.secs)), ...(Object.keys(x).length ? { x } : {}), at: Date.now() });
}

// Saves a set from { weight, reps, dist, secs, level, bar, ... }.
export function saveSetValues(sessionId, machineId, personId, n, v) {
  const { weight, reps, ...extra } = v;
  return saveSet(sessionId, machineId, personId, n, weight, reps, extra);
}

// The fields to patch on a set for new values { reps: 8, bar: 7, ... }.
export function setPatch(st, v) {
  const out = {}, x = { ...(st.x || {}) };
  for (const [k, val] of Object.entries(v)) {
    if (CORE.includes(k)) out[k] = val;
    else if (val) x[k] = val; else delete x[k];
  }
  return { ...out, x };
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
    const t = {};
    for (const f of measuresOf(data.get(mid))) if (f !== 'weight') { const v = mode(xs.map((x) => getV(x, f))); if (v) t[f] = v; }
    return { machineId: mid, sets: ns.size || 3, reps, w, t };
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
    if (data.known(id)) continue;   // there already, or deleted on purpose
    data.put({
      id, kind: 'machine', catalogId: c.id, code: /^\d/.test(c.id) ? c.id : '', name: c.name, category: c.category,
      brand: c.brand || '', note: c.note || '', howTo: c.howTo || '', credit: c.credit || '', photoFile: c.photoFile || '', photo: '',
      measures: c.measures || ['weight', 'reps'], settings: c.settings || [],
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
    ['Push ups', { name: 'Incline Push-ups', category: 'Chest', measures: ['reps', 'bar'] }],
    ['TRX Mountain Climber/Crunch', { category: 'Core', measures: ['reps'] }],
    ['Crosstrainer', { name: 'Cross Trainer', category: 'Cardio', measures: ['secs', 'dist', 'level'] }],
    ['Farmer Carry', { category: 'Functional', measures: ['weight', 'dist'] }],
  ];
  const found = {};
  for (const [from, patch] of renames) {
    const m = byName(from);
    if (m) { found[from] = m.id; data.patch(m.id, patch); }
  }
  if (!Object.keys(found).length) return false;   // this device has no data yet

  const catalog = {
    ROW: { measures: ['dist', 'secs', 'damper'] }, SKI: { measures: ['dist', 'secs', 'damper'] }, AIRBIKE: { measures: ['secs', 'cal'] },
    SLEDPUSH: { measures: ['weight', 'dist'] }, SLEDPULL: { measures: ['weight', 'dist'] }, PCRUNCH: { measures: ['reps'] },
  };
  for (const [cid, patch] of Object.entries(catalog)) {
    const m = data.get(catalogItemId(cid));
    if (m && !m.measures && (!m.log || m.log === 'weight')) data.patch(m.id, patch);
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
    data.patch(x.id, { weight: 0, x: { ...(x.x || {}), bar: x.weight === 7.5 ? 8 : x.weight } });
  }
  data.put({ id: FIX_TRAINER, kind: 'fix', at: Date.now() });
  return true;
}

// 9 Dec 2026, agreed with Ebbe: what makes an exercise harder is logged with
// every set (a measure); settings are only for fitting the machine to a body.
// Machines get their list of measures from the old "log" type, and the
// settings that change how hard it is (bar height, level, damper) become
// measures, with each person's value copied onto their sets.
export const FIX_MEASURES = 'fix-2026-12-measures';
const TO_MEASURE = { 'Bar height': 'bar', Level: 'level', Damper: 'damper' };

export function runMeasuresFix() {
  if (data.get(FIX_MEASURES)) return false;
  const ms = machines();
  if (!ms.length) return false;
  for (const m of ms) {
    let measures = [...measuresOf(m)];
    const settings = [...(m.settings || [])];
    for (const [name, key] of Object.entries(TO_MEASURE)) {
      const i = settings.indexOf(name);
      if (i < 0) continue;
      settings.splice(i, 1);
      if (!measures.includes(key)) measures.push(key);
      for (const st of sets().filter((x) => x.machineId === m.id)) {
        const v = num(setupOf(m.id, st.personId)[name]);
        if (v && !getV(st, key)) data.patch(st.id, { x: { ...(st.x || {}), [key]: v } });
      }
    }
    const patch = {};
    if (JSON.stringify(m.measures) !== JSON.stringify(measures)) patch.measures = measures;
    if (JSON.stringify(m.settings || []) !== JSON.stringify(settings)) patch.settings = settings;
    if (Object.keys(patch).length) data.patch(m.id, patch);
  }
  data.put({ id: FIX_MEASURES, kind: 'fix', at: Date.now() });
  return true;
}

// 9 Dec 2026, agreed with Ebbe: the machines he photographed are matched to
// the maker's model, with its page as the how-to link and a photo file name,
// so the official pictures can be added in Settings > Add photos.
// Abduction and Adduction were named the wrong way round: the names (and
// with them the start-width settings' meaning) are swapped, so each one's
// logged numbers sit under the right name. Both show the same picture: it is
// one machine at the gym (gym80 5011). The catalogue's separate Abduction and
// Adduction machines (3028, 3029), which the gym does not have, are removed
// if nothing was logged on them.
export const FIX_OFFICIAL = 'fix-2026-12-official-models';

export function runOfficialFix() {
  if (data.get(FIX_OFFICIAL)) return false;
  if (!machines().length) return false;
  const byName = (n) => machines().find((m) => m.name.trim().toLowerCase() === n.toLowerCase());
  const g80 = (code) => `https://gym80.de/en/product/${code}/`;
  const ab = byName('Hip Abduction (legs outward)'), ad = byName('Hip Adduction (legs inward)');
  if (ab && ad) {
    data.patch(ab.id, { name: ad.name, category: ad.category });
    data.patch(ad.id, { name: ab.name, category: ab.category });
  }
  const combo = { brand: 'gym80 Innovation', code: '5011', howTo: g80('5011'), photoFile: 'g80_5011.jpg', note: 'One machine at the gym (5011 Abduction and Adduction Combo): turn the pads for in or out.' };
  const models = [
    ['Glute Drive', { brand: 'Nautilus', code: 'NP-L1131', howTo: 'https://www.corehandf.com/products/nautilus-plate-loaded-glute-drive', photoFile: 'nautilus_glute_drive.jpg' }],
    ['Hip Abduction (legs outward)', combo],
    ['Hip Adduction (legs inward)', combo],
    ['Plate-Loaded Lat Pulldown', { brand: 'gym80 Pure Kraft', code: '4311', howTo: g80('4311'), photoFile: 'g80_4311.jpg' }],
    ['Plate-Loaded Chest Press', { brand: 'gym80 Pure Kraft', code: '4328', howTo: g80('4328'), photoFile: 'g80_4328.jpg' }],
    ['Kneeling Cable Pulldown', { brand: 'gym80', code: '4170', howTo: g80('4170'), photoFile: 'g80_4170.jpg', note: 'Cable tower; the model (8-station tower 4170) is a best guess.' }],
  ];
  for (const [name, patch] of models) { const m = byName(name); if (m) data.patch(m.id, patch); }
  for (const cid of ['3028', '3029']) {
    const id = catalogItemId(cid);
    const used = sets().some((x) => x.machineId === id) || programs().some((p) => (p.steps || []).some((s) => s.machineId === id));
    if (data.get(id) && !used) data.remove(id);
  }
  data.put({ id: FIX_OFFICIAL, kind: 'fix', at: Date.now() });
  return true;
}

// 11 Dec 2026, from Ebbe: the gym's cardio and functional equipment by
// maker, with official pictures to add in Settings > Add photos. The file
// names are new, so old downloads with the catalogue's names don't clash.
export const FIX_EQUIPMENT = 'fix-2026-12-equipment-photos';
const LIFEMAXX = 'https://www.lifemaxx.com/en/';
export const EQUIPMENT = {
  ROW: { brand: 'StairMaster', note: 'HIIT Rower', howTo: 'https://www.corehandf.com/products/throwdown-hiit-rower', photoFile: 'stairmaster_hiit_rower.jpg', credit: '' },
  SKI: { brand: 'Concept2', note: 'SkiErg', howTo: 'https://www.concept2.com/ergs/skierg', photoFile: 'concept2_skierg_stand.jpg', credit: '' },
  SLAM: { brand: 'LMX.', note: 'LMX slam balls', howTo: LIFEMAXX + 'lmx1242-lmxr-enduro-slam-ball-6-20kg.html', photoFile: 'lmx_slam_ball.jpg' },
  WALL: { brand: 'Crossmaxx', note: 'Crossmaxx wall ball, 6 kg', howTo: LIFEMAXX + 'lmx1244-crossmaxxr-pro-wall-ball-2-12kg.html', photoFile: 'crossmaxx_wall_ball.jpg' },
  SLEDPUSH: { photoFile: 'power_sled_push.jpg' },
  SLEDPULL: { photoFile: 'power_sled_pull.jpg' },
};

export function runEquipmentFix() {
  if (data.get(FIX_EQUIPMENT)) return false;
  if (!machines().length) return false;
  for (const [cid, patch] of Object.entries(EQUIPMENT)) if (data.get(catalogItemId(cid))) data.patch(catalogItemId(cid), patch);
  const byName = (n) => machines().find((m) => m.name.trim().toLowerCase() === n.toLowerCase());
  const farmer = byName('Farmer Carry'), cross = byName('Cross Trainer');
  if (farmer) data.patch(farmer.id, { brand: 'Crossmaxx', note: 'Crossmaxx kettlebells', howTo: LIFEMAXX + 'lmx93-crossmaxxr-powdercoated-kettlebell-4-40kg.html', photoFile: 'crossmaxx_kettlebell.jpg' });
  if (cross) data.patch(cross.id, { brand: 'Star Trac', code: '8RDE', note: '8 Series Rear Drive Elliptical', howTo: 'https://www.corehandf.com/products/star-trac-8rde', photoFile: 'startrac_8rde.jpg' });
  data.put({ id: FIX_EQUIPMENT, kind: 'fix', at: Date.now() });
  return true;
}

// 11 Dec 2026, from Ebbe: the TRX exercises show the black and yellow TRX
// straps (one picture for all of them), and the SkiErg picture shows the
// whole machine on its floor stand.
export const FIX_TRX = 'fix-2026-12-trx-ski-photos';

export function runTrxFix() {
  if (data.get(FIX_TRX)) return false;
  if (!machines().length) return false;
  for (const m of machines().filter((x) => /^trx\b/i.test(x.name.trim()))) {
    data.patch(m.id, { brand: 'TRX', note: m.note || 'TRX Suspension Trainer', howTo: m.howTo || 'https://www.trxtraining.com/products/pro', photoFile: 'trx_suspension_trainer.jpg' });
  }
  if (data.get(catalogItemId('SKI'))) data.patch(catalogItemId('SKI'), { photoFile: 'concept2_skierg_stand.jpg' });
  data.put({ id: FIX_TRX, kind: 'fix', at: Date.now() });
  return true;
}
