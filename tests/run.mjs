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
    if (f === 'js/theme.js') continue;   // a plain script, checked below
    const copy = join(tmp, f.replace(/\//g, '_') + '.mjs');
    writeFileSync(copy, read(f));
    try { execFileSync(process.execPath, ['--check', copy], { stdio: 'pipe' }); }
    catch (e) { throw new Error(f + ': ' + String(e.stderr || e.message).split('\n').slice(0, 5).join('\n')); }
  }
});

await check('sw.js, js/theme.js and the gateway parse as scripts', () => {
  for (const f of ['sw.js', 'js/theme.js', 'gateway/gateway.gs']) {
    try { new vm.Script(read(f), { filename: f }); } catch (e) { throw new Error(f + ': ' + e.message); }
  }
});

await check('the version is a whole number', () => {
  must(/^export const BUILD = \d+;$/m.test(read('js/version.js')), 'js/version.js must contain "export const BUILD = <number>;"');
});

await check('every file the page and manifest point to exists', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map((m) => m[1]);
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

await check('gym: a session from a routine logs sets per person, remembers last time, and tracks progress', async () => {
  data._reset();
  data.setGatewayConfig({ url: '', key: '' });
  await data.loadData();
  const a = gym.newPerson('Person A'), b = gym.newPerson('Person B');
  const x = gym.newExercise('Sample press');
  const r = data.put({ id: 'r1', kind: 'routine', name: 'Sample routine', steps: [{ exerciseId: x.id, sets: 3, reps: 10, weight: 20, rest: 60 }] });
  const s1 = gym.startSession(r.id);
  must(s1.exercises[0] === x.id && s1.plan[x.id].reps === 10 && s1.people.length === 2, 'session from routine');
  gym.logSet(s1.id, x.id, a.id, { weight: '20', reps: 10 });
  gym.logSet(s1.id, x.id, a.id, { weight: '22,5', reps: 8 });
  gym.logSet(s1.id, x.id, b.id, { weight: 15, reps: 12 });
  data.patch(s1.id, { endedAt: Date.now(), date: '2026-01-05' });
  const s2 = gym.startSession(r.id);
  const last = gym.lastTime(x.id, a.id, s2.id);
  must(last && last.sets.length === 2 && last.sets[1].weight === 22.5, 'last time for A');
  gym.logSet(s2.id, x.id, a.id, { weight: 25, reps: 6 });
  const h = gym.exerciseHistory(x.id, a.id);
  must(h.length === 2 && h[0].best === 22.5 && h[1].best === 25, 'history: ' + JSON.stringify(h.map((p) => p.best)));
  must(Math.round(h[1].e1rm * 10) / 10 === 29.2, 'est 1RM ' + h[1].e1rm);
  must(gym.exerciseHistory(x.id, b.id).length === 1, 'B has one session');
  const saved = gym.routineFromSession(s1.id, 'Copy');
  must(saved.steps[0].sets === 2 && saved.steps[0].weight === 22.5, 'routine from session: ' + JSON.stringify(saved.steps[0]));
});

await check('gym: weeks in a row', () => {
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return gym.today(d); };
  must(gym.weekStreak([{ date: day(0) }, { date: day(7) }, { date: day(14) }]) === 3, 'three weeks');
  must(gym.weekStreak([{ date: day(0) }, { date: day(21) }]) === 1, 'a gap breaks it');
  must(gym.weekStreak([]) === 0, 'none');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
