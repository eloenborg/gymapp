#!/usr/bin/env node
// Checks the app before it is pushed. Plain Node, no dependencies.
// GitHub Actions runs this too, and refuses to publish when it fails.
//
//   node tests/run.mjs
//
// Prints one line per check and "N passed, 0 failed"; exits 1 on any failure.

import { readFileSync, readdirSync, writeFileSync, mkdtempSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.message || e).replace(/\n/g, '\n     ')); }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

function allFiles(dir = ROOT) {
  return readdirSync(dir).flatMap((name) => {
    if (name === '.git' || name === 'node_modules') return [];
    const p = join(dir, name);
    return statSync(p).isDirectory() ? allFiles(p) : [relative(ROOT, p).replace(/\\/g, '/')];
  });
}
const jsFiles = readdirSync(join(ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f);

// ---------- syntax and files ----------

await check('every js/*.js file parses as a module', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gym-'));
  for (const f of jsFiles) {
    const copy = join(tmp, f.replace(/\//g, '_') + '.mjs');
    writeFileSync(copy, read(f));
    try { execFileSync(process.execPath, ['--check', copy], { stdio: 'pipe' }); }
    catch (e) { throw new Error(f + ': ' + String(e.stderr || e.message).split('\n').slice(0, 5).join('\n')); }
  }
});

await check('sw.js and the gateway parse as scripts', () => {
  for (const f of ['sw.js', 'gateway/gateway.gs']) {
    try { new vm.Script(read(f), { filename: f }); } catch (e) { throw new Error(f + ': ' + e.message); }
  }
});

await check('the version is a whole number', () => {
  must(/^export const BUILD = \d+;$/m.test(read('js/version.js')), 'js/version.js must contain "export const BUILD = <number>;"');
});

await check('every file the page and manifest point to exists', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map((m) => m[1]);
  refs.push('data/catalog.json');
  const man = JSON.parse(read('manifest.webmanifest'));
  refs.push(...man.icons.map((i) => i.src));
  refs.push(...[...read('style.css').matchAll(/url\('([^')]+)'\)/g)].map((m) => m[1]));
  for (const r of refs) must(existsSync(join(ROOT, r)), 'missing: ' + r);
});

// ---------- public repo: no personal data, no secrets ----------

await check('the repo holds no data files or secrets', () => {
  const bad = allFiles().filter((f) => /(^|\/)(workspace[^/]*\.json|[^/]*-export\.json|\.env(\..*)?|[^/]*\.secret)$/.test(f) ||
    /^(gymapp-data|backups)\//.test(f));
  must(!bad.length, 'these must not be in the public repo: ' + bad.join(', '));
  for (const f of allFiles().filter((x) => /\.(js|mjs|gs|html|json|md|css|yml)$/.test(x))) {
    must(!/script\.google\.com\/macros\/s\/AKfy[\w-]{20,}/.test(read(f)), f + ' contains a real gateway address');
  }
});

await check('no machine photos in the repo (the Gym80 photos may not be published; they live on Drive)', () => {
  const pics = allFiles().filter((f) => /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(f) && !/^icon-\d+\.png$/.test(f));
  must(!pics.length, 'pictures in the repo: ' + pics.join(', '));
});

await check('the machine catalogue is valid: unique ids, known categories, no pictures inside', () => {
  const c = JSON.parse(read('data/catalog.json'));
  const ids = c.machines.map((m) => m.id);
  must(ids.length >= 50 && new Set(ids).size === ids.length, 'ids must be unique');
  const cats = ['Cardio', 'Functional', 'Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Glutes', 'Core'];
  for (const m of c.machines) {
    must(m.name && cats.includes(m.category), 'bad machine: ' + JSON.stringify(m));
    must(/^[\w.-]+\.jpe?g$/.test(m.photoFile || ''), 'photoFile must be a plain file name: ' + m.id);
    must(!m.howTo || /^https:\/\//.test(m.howTo), 'howTo must be https: ' + m.id);
  }
  must(!/base64|data:image/.test(read('data/catalog.json')), 'no picture data in the catalogue');
});

// ---------- the gateway (gateway/gateway.gs), against a fake Google ----------

const { loadGateway } = await import(pathToFileURL(join(ROOT, 'tests/fake-google.mjs')).href);

await check('the gateway asks Google for Drive (own files) only: no Gmail, no Calendar', () => {
  const m = JSON.parse(read('gateway/appsscript.json'));
  const want = [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/script.external_request',
  ];
  must(JSON.stringify([...m.oauthScopes].sort()) === JSON.stringify([...want].sort()),
    'scopes changed: ' + m.oauthScopes.join(', ') + '. This gateway is Drive-only by Ebbe\'s choice; agree any change with him first.');
  const src = read('gateway/gateway.gs');
  for (const svc of ['DriveApp', 'GmailApp', 'CalendarApp', 'MailApp', 'DocumentApp', 'SpreadsheetApp']) {
    must(!new RegExp('\\b' + svc + '\\.').test(src), svc + ' would ask Google for broader access');
  }
  must(!/gmail\.googleapis|calendar\/v3/.test(src), 'the gateway must not call Gmail or Calendar');
});

function freshGateway(opts) {
  const gw = loadGateway(join(ROOT, 'gateway/gateway.gs'), opts);
  gw.g.setup();
  return { gw, app: gw.props.get('APP_KEY'), claude: gw.props.get('CLAUDE_KEY') };
}
const item = (id, extra = {}) => ({ id, kind: 'entry', text: 'Sample ' + id, updatedAt: 1000, ...extra });

await check('gateway setup makes two different keys and one "Gym app data" folder, and is safe to run again', () => {
  const { gw, app, claude } = freshGateway();
  must(app && claude && app !== claude && app.length === 32, 'keys');
  gw.g.setup();
  must(gw.props.get('APP_KEY') === app, 'running setup again must keep the keys');
  const folders = [...gw.files.values()].filter((f) => f.mimeType === 'application/vnd.google-apps.folder');
  must(folders.length === 1 && folders[0].name === 'Gym app data', 'folders: ' + folders.map((f) => f.name));
});

await check('gateway: a wrong or missing key is refused; unknown actions are refused', () => {
  const { gw, app } = freshGateway();
  must(/Wrong key/.test(gw.post({ action: 'pull', key: 'nope' }).error), 'wrong key');
  must(/Wrong key/.test(gw.post({ action: 'pull' }).error), 'missing key');
  for (const action of ['mailSearch', 'events', 'calendars']) must(/may not/.test(gw.post({ action, key: app }).error), action);
});

await check('gateway: push then pull, with revisions; resending the same item changes nothing', () => {
  const { gw, app } = freshGateway();
  let r = gw.post({ action: 'push', key: app, since: 0, items: [item('a'), item('b')] });
  must(r.ok && r.rev === 2 && r.items.length === 2, JSON.stringify(r).slice(0, 200));
  r = gw.post({ action: 'push', key: app, since: 2, items: [item('a')] });
  must(r.rev === 2 && r.items.length === 0, 'same item again should not make a new revision');
  r = gw.post({ action: 'pull', key: app, since: 1 });
  must(r.items.length === 1 && r.items[0].id === 'b', 'pull since 1 should give only b');
});

await check('gateway: the newer change wins; an older one is refused', () => {
  const { gw, app, claude } = freshGateway();
  gw.post({ action: 'push', key: app, since: 0, items: [item('a', { updatedAt: 2000, text: 'new' })] });
  const r = gw.post({ action: 'push', key: claude, since: 1, items: [item('a', { updatedAt: 1500, text: 'old' })] });
  must(r.rejected === 1 && gw.workspace().items.a.text === 'new', JSON.stringify(r).slice(0, 200));
});

await check('gateway: the first write of each day saves a backup', () => {
  const { gw, app } = freshGateway();
  gw.post({ action: 'push', key: app, items: [item('a')] });
  gw.setNow(Date.parse('2026-01-06T09:00:00Z'));
  gw.post({ action: 'push', key: app, items: [item('b')] });
  const backups = [...gw.files.values()].filter((f) => /^workspace-\d{4}-\d\d-\d\d\.json$/.test(f.name));
  must(backups.length === 1, 'backups: ' + backups.map((f) => f.name));
});

await check('gateway: machine photos go into their own folder, and only those can be read back', () => {
  const { gw, app } = freshGateway();
  const data64 = Buffer.from('fake photo').toString('base64');
  const r = gw.post({ action: 'filePut', key: app, name: 'press.jpg', mimeType: 'image/jpeg', data: data64 });
  must(r.ok && r.file.id, JSON.stringify(r));
  const folder = [...gw.files.values()].find((f) => f.name === 'Machine photos');
  must(folder && gw.files.get(r.file.id).parents.includes(folder.id), 'photo should be in "Machine photos"');
  const back = gw.post({ action: 'fileGet', key: app, id: r.file.id });
  must(back.ok && Buffer.from(back.file.data, 'base64').toString() === 'fake photo', 'read back');
  gw.post({ action: 'push', key: app, items: [item('a')] });
  const ws = [...gw.files.values()].find((f) => f.name === 'workspace.json');
  must(!gw.post({ action: 'fileGet', key: app, id: ws.id }).ok, 'the data file must not be readable as a photo');
  must(!gw.post({ action: 'filePut', key: app, name: 'x.txt', mimeType: 'text/plain', data: data64 }).ok, 'only pictures');
});

// ---------- the app's data layer (js/data.js), against the fake gateway ----------

globalThis.localStorage = (() => { const m = new Map(); return {
  getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; })();
const data = await import(pathToFileURL(join(ROOT, 'js/data.js')).href);
const GW = 'https://script.google.com/macros/s/EXAMPLE/exec';
const fetchThrough = (gw) => async (url, opts) => ({ ok: true, text: async () => JSON.stringify(gw.post(JSON.parse(opts.body))) });

await check('data: works on the device alone, then connecting sends it up and takes what Drive has', async () => {
  data._reset();
  await data.loadData();
  data.put({ id: 'local1', kind: 'entry', text: 'Made before connecting' });
  must(!(await data.syncNow()) && data.sync.state === 'local', 'not connected: stays local');
  const { gw, app, claude } = freshGateway();
  gw.post({ action: 'push', key: claude, items: [item('fromclaude', { updatedAt: Date.now() })] });
  globalThis.fetch = fetchThrough(gw);
  data.setGatewayConfig({ url: GW, key: app });
  must(/Connected/.test(await data.testGateway()), 'test');
  must(await data.syncNow(), 'sync: ' + data.sync.error);
  must(data.pendingCount() === 0 && data.get('fromclaude') && gw.workspace().items.local1, 'both sides should have both items');
});

await check('data: the app refuses the Claude key', async () => {
  const { gw, claude } = freshGateway();
  globalThis.fetch = fetchThrough(gw);
  data.setGatewayConfig({ url: GW, key: claude });
  let msg = '';
  try { await data.testGateway(); } catch (e) { msg = e.message; }
  must(/Claude key/.test(msg), 'should refuse: ' + msg);
});

await check('data: the gateway key never ends up in the data', async () => {
  must(!JSON.stringify(data.all()).includes(data.gatewayConfig().key), 'key in data');
});

await check('data: a photo taken before connecting is kept on the device, then uploaded and relinked', async () => {
  data._reset();
  data.setGatewayConfig({ url: '', key: '' });
  await data.loadData();
  const ref = await data.savePhoto({ name: 'p.jpg', mimeType: 'image/jpeg', data: Buffer.from('img').toString('base64') });
  must(ref.startsWith('local-'), 'local id: ' + ref);
  data.put({ id: 'eq1', kind: 'equipment', name: 'Sample machine', photo: ref });
  must(/^data:image\/jpeg;base64,/.test(await data.photoURL(ref)), 'shown from the device copy');
  const { gw, app } = freshGateway();
  globalThis.fetch = fetchThrough(gw);
  data.setGatewayConfig({ url: GW, key: app });
  await data.syncNow();
  await data.syncNow();
  const now = data.get('eq1').photo;
  must(now && !now.startsWith('local-') && gw.files.has(now), 'relinked to the Drive file: ' + now);
  must(gw.workspace().items.eq1.photo === now, 'Drive copy points at the Drive file');
});

// ---------- the gym model (js/gym.js) ----------

const gym = await import(pathToFileURL(join(ROOT, 'js/gym.js')).href);
const catalog = JSON.parse(read('data/catalog.json')).machines;

async function freshModel() {
  data._reset();
  data.setGatewayConfig({ url: '', key: '' });
  await data.loadData();
  const a = gym.newPerson('Person A'), b = gym.newPerson('Person B');
  gym.addCatalog(catalog);
  return { a, b };
}

await check('gym: adding the catalogue twice makes no copies', async () => {
  await freshModel();
  must(gym.machines().length === catalog.length, 'machines: ' + gym.machines().length);
  must(gym.addCatalog(catalog) === 0 && gym.machines().length === catalog.length, 'second add should add nothing');
  must(data.get(gym.catalogItemId('3016')).name === catalog.find((m) => m.id === '3016').name, 'fixed ids');
});

await check('gym: adding the catalogue on a second phone never wipes photos linked on the first', async () => {
  const { gw, app } = freshGateway();
  globalThis.fetch = fetchThrough(gw);
  // Phone A: catalogue, photo linked, synced to Drive.
  await freshModel();
  data.setGatewayConfig({ url: GW, key: app });
  data.patch(gym.catalogItemId('3016'), { photo: 'drive-photo-1' });
  await data.syncNow();
  must(gw.workspace().items[gym.catalogItemId('3016')].photo === 'drive-photo-1', 'A linked the photo on Drive');
  // Phone B: adds the catalogue before it has synced, then connects.
  data._reset();
  data.setGatewayConfig({ url: '', key: '' });
  await data.loadData();
  gym.addCatalog(catalog);
  data.setGatewayConfig({ url: GW, key: app });
  await data.syncNow();
  await data.syncNow();
  must(gw.workspace().items[gym.catalogItemId('3016')].photo === 'drive-photo-1', 'Drive must keep the photo');
  must(data.get(gym.catalogItemId('3016')).photo === 'drive-photo-1', 'phone B must get the photo');
});

await check('gym: a program workout logs set dots per person and remembers weights for next time', async () => {
  const { a, b } = await freshModel();
  const m1 = gym.catalogItemId('3016'), m2 = gym.catalogItemId('3020');
  const p = data.put({ id: 'p1', kind: 'program', name: 'Sample day', author: 'trainer', steps: [
    { machineId: m1, sets: 3, reps: 10, w: { [a.id]: 40, [b.id]: 20 } }, { machineId: m2, sets: 3, reps: 12, w: {} }] });
  const s1 = gym.startProgram(p.id);
  must(s1.machines.length === 2 && s1.people.length === 2, 'session from program');
  must(gym.weightFor(s1, m1, a.id, p.steps[0]) === 40, 'start weight from the program');
  data.patch(s1.id, { w: { [m1]: { [a.id]: 42.5 } } });
  for (const n of [1, 2, 3]) gym.saveSet(s1.id, m1, a.id, n, 42.5, 10);
  gym.saveSet(s1.id, m1, b.id, 1, 20, 10);
  data.patch(s1.id, { endedAt: Date.now(), date: '2026-01-05' });
  const s2 = gym.startProgram(p.id);
  must(gym.weightFor(data.get(s2.id), m1, a.id, p.steps[0]) === 42.5, 'next time starts from last weight');
  must(gym.weightFor(data.get(s2.id), m1, b.id, p.steps[0]) === 20, 'B too');
  must(gym.lastTime(m1, a.id, s2.id).sets.length === 3, 'last time');
});

await check('gym: a live session becomes a program; the next program rotates', async () => {
  const { a, b } = await freshModel();
  const m1 = gym.catalogItemId('3030'), m2 = gym.catalogItemId('ROW');
  const s = gym.startLive();
  data.patch(s.id, { machines: [m1, m2] });
  gym.saveSet(s.id, m1, a.id, 1, 100, 8); gym.saveSet(s.id, m1, b.id, 1, 60, 8);
  gym.saveSet(s.id, m1, a.id, 2, 110, 10); gym.saveSet(s.id, m1, b.id, 2, 65, 10);
  gym.saveSet(s.id, m1, a.id, 3, 110, 10); gym.saveSet(s.id, m1, b.id, 3, 65, 10);
  const prog = gym.programFromSession(s.id, 'From the trainer');
  must(prog.steps[0].sets === 3 && prog.steps[0].reps === 10 && prog.steps[0].w[a.id] === 110 && prog.steps[0].w[b.id] === 65, JSON.stringify(prog.steps[0]));
  must(prog.steps.length === 2 && prog.author === 'trainer', 'both machines, by the trainer');
  const p2 = data.put({ id: 'p2', kind: 'program', name: 'Second', author: a.id, steps: [], order: 5 });
  must(gym.nextProgram().id === prog.id, 'first program first');
  const w = gym.startProgram(prog.id); data.patch(w.id, { endedAt: Date.now() });
  must(gym.nextProgram().id === p2.id, 'then the next one');
  must(gym.trend(m1, a.id).length === 1 && gym.trend(m1, a.id)[0].weight === 110, 'trend uses the heaviest set');
});

await check('gym: sets show by the measures the machine logs', async () => {
  await freshModel();
  const w = { measures: ['weight', 'reps'] }, d = { measures: ['weight', 'dist'] }, r = { measures: ['reps'] }, c = { measures: ['dist', 'secs'] };
  must(gym.measuresOf({ log: 'cardio' }).join() === 'dist,secs' && gym.measuresOf({}).join() === 'weight,reps', 'old log types still read');
  const pu = { measures: ['reps', 'bar'] }, ct = { measures: ['secs', 'dist', 'level'] };
  must(gym.fmtSet({ reps: 10, x: { bar: 8 } }, pu) === '10 reps · Bar height 8', gym.fmtSet({ reps: 10, x: { bar: 8 } }, pu));
  must(gym.fmtSet({ dist: 1000, secs: 300, x: { level: 6 } }, ct) === '1 km in 5:00 · Level 6', gym.fmtSet({ dist: 1000, secs: 300, x: { level: 6 } }, ct));
  must(gym.fmtSets([{ weight: 50, reps: 10 }], w) === '50×10 kg' && gym.fmtSets([{ weight: 50, reps: 10, x: { incline: 2 } }], { measures: ['weight', 'reps', 'incline'] }) === '50×10 · 2 %', 'kg only for plain weight sets');
  must(gym.target({ sets: 3, t: { reps: 10, bar: 8 } }, pu) === '3 × 10 reps · Bar height 8', gym.target({ sets: 3, t: { reps: 10, bar: 8 } }, pu));
  must(gym.fmtTrend([{ value: 4 }, { value: 6 }], { measures: ['level'] }) === 'Level 4 → 6', 'trend of a level');
  must(gym.fmtSet({ weight: 52.5, reps: 10 }, w) === '52,5×10', gym.fmtSet({ weight: 52.5, reps: 10 }, w));
  must(gym.fmtSet({ weight: 110, dist: 20 }, d) === '110 kg · 20 m', 'distance');
  must(gym.fmtSet({ reps: 12 }, r) === '12 reps', 'reps');
  must(gym.fmtSet({ dist: 300, secs: 65 }, c) === '300 m in 1:05', gym.fmtSet({ dist: 300, secs: 65 }, c));
  must(gym.fmtSet({ dist: 2100 }, c) === '2,1 km', 'km');
  must(gym.pace({ dist: 500, secs: 120 }) === '2:00 /500 m', 'pace');
  must(gym.parseTime('1:30') === 90 && gym.parseTime('45') === 45, 'time typed');
  must(gym.target({ sets: 3, dist: 20 }, d) === '3 × 20 m' && gym.target({ sets: 3, reps: 8 }, w) === '3 × 8 reps', 'targets');
});

await check('gym: settings are kept per person and machine', async () => {
  const { a, b } = await freshModel();
  const m = gym.catalogItemId('3001');
  data.patch(m, { settings: ['Back rest', 'Leg pad'] });
  gym.setSetting(m, a.id, 'Back rest', '4');
  gym.setSetting(m, b.id, 'Leg pad', 'C');
  must(gym.settingsLine(data.get(m), a.id) === 'Back rest 4 · Leg pad –', gym.settingsLine(data.get(m), a.id));
  must(gym.settingsLine(data.get(m), b.id) === 'Back rest – · Leg pad C', 'B');
  must(gym.settingsLine(data.get(gym.catalogItemId('3002')), a.id) === '', 'no settings, no line');
});

await check('gym: measures are saved on each set, and a custom one can be added', async () => {
  const { a } = await freshModel();
  const m = data.put({ id: gym.uid(), kind: 'machine', name: 'Test bench', category: 'Chest', measures: ['weight', 'reps', 'c-band', 'incline'], custom: { 'c-band': 'Band' } });
  const s = gym.startLive();
  gym.saveSetValues(s.id, m.id, a.id, 1, { weight: 20, reps: 8, 'c-band': 2, incline: 5 });
  const st = gym.setsOf(s.id)[0];
  must(st.weight === 20 && st.x['c-band'] === 2 && st.x.incline === 5, JSON.stringify(st));
  must(gym.fmtSet(st, data.get(m.id)) === '20×8 · Band 2 · 5 %', gym.fmtSet(st, data.get(m.id)));
  data.patch(st.id, gym.setPatch(st, { reps: 9, incline: 0 }));
  must(data.get(st.id).reps === 9 && data.get(st.id).x.incline === undefined && data.get(st.id).x['c-band'] === 2, 'edit keeps the rest');
  must(gym.valueFor(s, m.id, a.id, null, 'c-band') === 2, 'next set starts from the last');
  data.patch(s.id, { machines: [m.id] });
  const p = gym.programFromSession(s.id, 'P');
  must(p.steps[0].t['c-band'] === 2 && p.steps[0].t.reps === 9, JSON.stringify(p.steps[0]));
});

await check('gym: the measures fix turns bar height, level and damper into measures, once', async () => {
  const { a, b } = await freshModel();
  const push = data.put({ id: gym.uid(), kind: 'machine', name: 'Incline Push-ups', category: 'Chest', log: 'reps', settings: ['Bar height'] });
  const ab = data.put({ id: gym.uid(), kind: 'machine', name: 'Hip Abduction', category: 'Legs', settings: ['Start width'] });
  const row = gym.catalogItemId('ROW');
  data.patch(row, { measures: undefined, log: 'cardio', settings: ['Damper'] });
  gym.setSetting(push.id, b.id, 'Bar height', '8');
  gym.setSetting(row, a.id, 'Damper', '5');
  gym.setSetting(ab.id, a.id, 'Start width', '3');
  const s = gym.startLive();
  gym.saveSet(s.id, push.id, b.id, 1, 0, 10);
  gym.saveSet(s.id, push.id, a.id, 1, 0, 12);
  gym.saveSet(s.id, row, a.id, 1, 0, 0, { dist: 300, secs: 70 });
  must(gym.runMeasuresFix(), 'should run');
  must(data.get(push.id).measures.join() === 'reps,bar' && !data.get(push.id).settings.length, JSON.stringify(data.get(push.id)));
  must(data.get(row).measures.join() === 'dist,secs,damper', data.get(row).measures.join());
  must(data.get(ab.id).measures.join() === 'weight,reps' && data.get(ab.id).settings.join() === 'Start width', 'fit settings stay');
  const on = (id, p) => gym.setsOf(s.id).find((x) => x.machineId === id && x.personId === p);
  must(on(push.id, b.id).x.bar === 8 && !(on(push.id, a.id).x || {}).bar, 'bar height copied to B only');
  must(on(row, a.id).x.damper === 5, 'damper copied');
  must(!gym.runMeasuresFix(), 'runs only once');
});

await check('gym: the one-time fix after the trainer sessions renames machines and converts the logged sets once', async () => {
  const { a, b } = await freshModel();
  must(!gym.runTrainerFix(), 'nothing to fix on an empty device');
  const mk = (name, category) => data.put({ id: gym.uid(), kind: 'machine', name, category, photo: '' });
  const farmer = mk('Farmer Carry', 'Functional'), push = mk('Push ups', 'Arms'), ab = mk('Abduction', 'Legs'), cross = mk('Crosstrainer', 'Cardio');
  const s = gym.startLive();
  gym.saveSet(s.id, farmer.id, a.id, 1, 25, 5);
  gym.saveSet(s.id, gym.catalogItemId('ROW'), a.id, 1, 30, 1);
  gym.saveSet(s.id, gym.catalogItemId('SLEDPUSH'), a.id, 1, 110, 1);
  gym.saveSet(s.id, push.id, b.id, 1, 7.5, 10);
  gym.saveSet(s.id, push.id, a.id, 1, 0, 10);
  gym.saveSet(s.id, cross.id, a.id, 1, 0, 1);
  must(gym.runTrainerFix(), 'should run');
  must(data.get(ab.id).name === 'Hip Abduction (legs outward)', data.get(ab.id).name);
  must(data.get(push.id).name === 'Incline Push-ups' && gym.measuresOf(data.get(push.id)).join() === 'reps,bar', 'push-ups');
  must(gym.isCardio(data.get(cross.id)) && gym.isCardio(data.get(gym.catalogItemId('ROW'))), 'cardio');
  const on = (id) => gym.setsOf(s.id).filter((x) => x.machineId === id);
  must(on(farmer.id)[0].dist === 50 && on(farmer.id)[0].reps === 0 && on(farmer.id)[0].weight === 25, 'farmer: 25 kg, 50 m');
  const row = on(gym.catalogItemId('ROW'))[0];
  must(row.dist === 300 && !row.weight, 'rowing: 300 m');
  must(on(gym.catalogItemId('SLEDPUSH'))[0].weight === 110 && on(gym.catalogItemId('SLEDPUSH'))[0].reps === 0, 'sled');
  must(on(push.id).every((x) => !x.weight) && on(push.id).find((x) => x.personId === b.id).x.bar === 8, 'bar height 8 for B');
  must(!(on(push.id).find((x) => x.personId === a.id).x || {}).bar, 'A had no bar height');
  must(!gym.runTrainerFix(), 'runs only once');
});

await check('gym: the official-models fix swaps Abduction/Adduction names, links the models, and drops unused 3028/3029', async () => {
  const { a } = await freshModel();
  must(gym.machines().length === catalog.length && !data.get(gym.catalogItemId('3028')), 'catalogue has no 3028');
  const old = data.put({ id: gym.catalogItemId('3029'), kind: 'machine', name: 'Adduction Machine', category: 'Legs' });
  const ab = data.put({ id: gym.uid(), kind: 'machine', name: 'Hip Abduction (legs outward)', category: 'Glutes', settings: ['Start width'] });
  const ad = data.put({ id: gym.uid(), kind: 'machine', name: 'Hip Adduction (legs inward)', category: 'Legs', settings: ['Start width'] });
  const glute = data.put({ id: gym.uid(), kind: 'machine', name: 'Glute Drive', category: 'Glutes' });
  const s = gym.startLive();
  gym.saveSet(s.id, ab.id, a.id, 1, 125, 10);
  must(gym.runOfficialFix(), 'should run');
  must(data.get(ab.id).name === 'Hip Adduction (legs inward)' && data.get(ad.id).name === 'Hip Abduction (legs outward)', 'names swapped');
  must(data.get(ab.id).photoFile === 'g80_5011.jpg' && data.get(ad.id).photoFile === 'g80_5011.jpg', 'one picture for both');
  must(data.get(glute.id).brand === 'Nautilus' && data.get(glute.id).photoFile === 'nautilus_glute_drive.jpg', 'glute drive');
  must(!data.get(old.id) && gym.addCatalog(catalog) === 0 && !data.get(old.id), 'deleted and not seeded again');
  must(!gym.runOfficialFix(), 'runs only once');
});

await check('gym: the equipment fix gives the cardio and functional machines their maker and new photo names', async () => {
  await freshModel();
  const farmer = data.put({ id: gym.uid(), kind: 'machine', name: 'Farmer Carry', category: 'Functional' });
  const cross = data.put({ id: gym.uid(), kind: 'machine', name: 'Cross Trainer', category: 'Cardio' });
  must(gym.runEquipmentFix(), 'should run');
  const ski = data.get(gym.catalogItemId('SKI'));
  must(ski.brand === 'Concept2' && ski.photoFile === 'concept2_skierg_stand.jpg' && !ski.credit, 'ski');
  must(data.get(farmer.id).photoFile === 'crossmaxx_kettlebell.jpg' && data.get(cross.id).brand === 'Star Trac', 'farmer and cross trainer');
  must(catalog.find((c) => c.id === 'ROW').photoFile === gym.EQUIPMENT.ROW.photoFile, 'catalogue matches');
  must(!gym.runEquipmentFix(), 'runs only once');
});

await check('gym: the TRX fix gives every TRX exercise the same picture, and the SkiErg its stand picture', async () => {
  await freshModel();
  const row = data.put({ id: gym.uid(), kind: 'machine', name: 'TRX Row Pull', category: 'Back' });
  const mc = data.put({ id: gym.uid(), kind: 'machine', name: 'TRX Mountain Climber/Crunch', category: 'Core' });
  const other = data.put({ id: gym.uid(), kind: 'machine', name: 'Strax bench', category: 'Chest' });
  must(gym.runTrxFix(), 'should run');
  must(data.get(row.id).photoFile === 'trx_suspension_trainer.jpg' && data.get(mc.id).photoFile === 'trx_suspension_trainer.jpg', 'both TRX');
  must(!data.get(other.id).photoFile, 'only names starting with TRX');
  must(data.get(gym.catalogItemId('SKI')).photoFile === 'concept2_skierg_stand.jpg', 'ski');
  must(!gym.runTrxFix(), 'runs only once');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
