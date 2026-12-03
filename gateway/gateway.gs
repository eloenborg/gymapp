/**
 * Gym app gateway. Google Apps Script, in Ebbe's own Google account.
 *
 * The only door between the gym app (and Claude's background runs) and
 * Ebbe's Google account. What it may touch is fixed by the scopes in
 * appsscript.json, and Google enforces them, not this code:
 *
 *   drive.file               only files and folders this script created: the
 *                            "Gym app data" folder and what is inside it.
 *                            Nothing else in Drive is visible to it.
 *   script.external_request  lets the script call the Drive API.
 *
 * No Gmail, no Calendar. Do not add them.
 *
 * Two keys, made by setup():
 *   APP_KEY     typed into the app on each device.
 *   CLAUDE_KEY  kept in the Claude environment settings only.
 * Both may read and write the data folder only. Two keys so that the app can
 * refuse the Claude key, and each can be told apart in the data ("by").
 *
 * The data: one file, workspace.json, in the data folder. It holds items,
 * each with an id, a kind and an updatedAt time. Writers send whole items;
 * the newer updatedAt wins, so the phone, the computer and Claude can all
 * write without overwriting each other's newer work. Every write gets a
 * revision number, so readers can ask for "everything since revision N".
 * The day's first write also saves a copy in the backups folder (kept 30 days).
 *
 * Photos of the gym's machines are saved as files in the "Machine photos"
 * folder inside the data folder. Both keys may add and read them; only files
 * in that folder can be read back.
 *
 * Setup: README.md, "Set up the data on Google Drive".
 * Nothing in this file is secret. The keys live in Script Properties.
 */

var FORMAT = 'gymapp-workspace';
var DATA_FOLDER_NAME = 'Gym app data';
var TIME_ZONE = 'Europe/Copenhagen';
var KEEP_BACKUP_DAYS = 30;
var MAX_ITEM_BYTES = 1000000;
var MAX_PER_HOUR = 1200;
var PHOTOS_FOLDER_NAME = 'Machine photos';
var MAX_FILE_BYTES = 8000000;

var DRIVE = 'https://www.googleapis.com/drive/v3';
var DRIVE_UP = 'https://www.googleapis.com/upload/drive/v3';

// Which actions each key may use.
var ALLOWED = {
  app: ['ping', 'pull', 'push', 'filePut', 'fileGet'],
  claude: ['ping', 'pull', 'push', 'filePut', 'fileGet']
};

// ---------------------------------------------------------------- web app

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var role = roleFor_(String(body.key || ''));
    if (!role) {
      Utilities.sleep(1500);   // slows down guessing
      throw new Error('Wrong key. Copy it again from the gateway (run setup() to see it).');
    }
    var action = String(body.action || '');
    if (ALLOWED[role].indexOf(action) < 0) throw new Error('This key may not do "' + action + '".');
    countThisHour_();
    out = ACTIONS[action](body, role);
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Opening the address in a browser shows this. It reveals nothing.
function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, gateway: 'gymapp' }))
    .setMimeType(ContentService.MimeType.JSON);
}

var ACTIONS = {
  ping: function (body, role) {
    var p = props_();
    return { role: role, folder: !!p.getProperty('FOLDER_ID') };
  },

  // { since } -> { rev, items: items written after revision `since` }
  pull: function (body) {
    var ws = readWorkspace_();
    return { rev: ws.rev, items: changedSince_(ws, Number(body.since) || 0) };
  },

  // { since, items: [whole items] } -> { rev, items: everything after `since`,
  //   including the accepted items with their new revisions, and the current
  //   version of any item that was older than what is stored }
  push: function (body, role) {
    var incoming = body.items;
    if (!Array.isArray(incoming)) throw new Error('push needs a list of items.');
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      var ws = readWorkspace_();
      var before = ws.rev;
      var r = mergeItems_(ws, incoming, role, Date.now());
      if (ws.rev !== before) {
        backupOncePerDay_();
        writeWorkspace_(ws);
      }
      var since = Number(body.since) || 0;
      var items = changedSince_(ws, since);
      r.rejected.forEach(function (it) { if (!(it.rev > since)) items.push(it); });
      return { rev: ws.rev, items: items, accepted: r.accepted, rejected: r.rejected.length };
    } finally {
      lock.releaseLock();
    }
  },

  // { name, mimeType, data (base64) } -> { file: { id, name, mimeType, size } }
  // Saves a photo in the "Machine photos" folder.
  filePut: function (body) {
    var mime = String(body.mimeType || '');
    if (!/^image\/(png|jpeg|webp|gif|heic|heif)$/.test(mime)) throw new Error('Only pictures (PNG, JPEG, WebP, GIF, HEIC) can be saved.');
    var bytes;
    try { bytes = Utilities.base64Decode(String(body.data || '')); } catch (e) { throw new Error('The picture could not be read.'); }
    if (!bytes.length) throw new Error('The picture was empty.');
    if (bytes.length > MAX_FILE_BYTES) throw new Error('That picture is too big (' + Math.round(bytes.length / 1e6) + ' MB; the limit is 8 MB).');
    var name = String(body.name || 'photo').replace(/[^\w .()-]+/g, '_').slice(0, 80) || 'photo';
    var folder = photosFolder_();
    var made = api_('post', DRIVE + '/files?fields=id', { name: name, mimeType: mime, parents: [folder] });
    api_('patch', DRIVE_UP + '/files/' + made.id + '?uploadType=media', bytes, mime);
    return { file: { id: made.id, name: name, mimeType: mime, size: bytes.length } };
  },

  // { id } -> { file: { id, name, mimeType, size, data (base64) } }
  // Only for files in the "Machine photos" folder.
  fileGet: function (body) {
    var id = String(body.id || '');
    if (!/^[\w-]{1,128}$/.test(id)) throw new Error('fileGet needs a file id.');
    var meta = api_('get', DRIVE + '/files/' + id + '?fields=id,name,mimeType,parents,trashed', null, null, true);
    if (!meta || meta.trashed || (meta.parents || []).indexOf(photosFolder_()) < 0) throw new Error('No such photo.');
    var res = UrlFetchApp.fetchAll([request_('get', DRIVE + '/files/' + id + '?alt=media')])[0];
    if (res.getResponseCode() >= 300) parse_(res);
    var bytes = res.getContent();
    return { file: { id: id, name: meta.name, mimeType: meta.mimeType, size: bytes.length, data: Utilities.base64Encode(bytes) } };
  }
};

// ------------------------------------------------------------------ setup

// Run once from the editor. Makes the keys and the data folder, and prints
// the keys. Safe to run again: it keeps what already exists.
function setup() {
  var p = props_();
  if (!p.getProperty('APP_KEY')) p.setProperty('APP_KEY', newKey_());
  if (!p.getProperty('CLAUDE_KEY')) p.setProperty('CLAUDE_KEY', newKey_());
  var folder = dataFolder_();
  Logger.log('Data folder: "' + DATA_FOLDER_NAME + '" in your Drive (id ' + folder + ').');
  Logger.log('APP KEY (paste into the gym app, Settings, on each device): ' + p.getProperty('APP_KEY'));
  Logger.log('CLAUDE KEY (paste into the Claude environment settings only, never into the app): ' + p.getProperty('CLAUDE_KEY'));
}

// Makes new keys. The old ones stop working at once.
function newKeysAndForgetOld() {
  var p = props_();
  p.deleteProperty('APP_KEY');
  p.deleteProperty('CLAUDE_KEY');
  setup();
}

// Optional check from the editor: reads the data file and says what is in it.
function testData() {
  var ws = readWorkspace_();
  var counts = {};
  Object.keys(ws.items).forEach(function (id) {
    var it = ws.items[id];
    if (!it.deleted) counts[it.kind] = (counts[it.kind] || 0) + 1;
  });
  Logger.log('Revision ' + ws.rev + '. Items: ' + JSON.stringify(counts));
}

// ------------------------------------------------------------- the data

function emptyWorkspace_() {
  return { format: FORMAT, v: 1, rev: 0, items: {} };
}

// Merges whole items into the workspace. The newer updatedAt wins; an equal
// time counts as the same write again (safe to resend). Returns the ids taken
// and the stored items that were newer than what was sent.
function mergeItems_(ws, incoming, role, now) {
  var accepted = [], rejected = [];
  incoming.forEach(function (it) {
    checkItem_(it);
    var cur = ws.items[it.id];
    if (cur && (Number(cur.updatedAt) || 0) > (Number(it.updatedAt) || 0)) { rejected.push(cur); return; }
    var copy = JSON.parse(JSON.stringify(it));
    delete copy.rev;
    if (cur && sameItem_(cur, copy)) { accepted.push(it.id); return; }
    copy.createdAt = cur ? cur.createdAt : (Number(copy.createdAt) || now);
    copy.createdBy = cur ? (cur.createdBy || role) : role;
    copy.by = role;
    ws.rev += 1;
    copy.rev = ws.rev;
    ws.items[it.id] = copy;
    accepted.push(it.id);
  });
  return { accepted: accepted, rejected: rejected };
}

function sameItem_(cur, next) {
  var a = JSON.parse(JSON.stringify(cur));
  delete a.rev; delete a.by; delete a.createdBy; delete a.createdAt;
  var b = JSON.parse(JSON.stringify(next));
  delete b.by; delete b.createdBy; delete b.createdAt;
  return stable_(a) === stable_(b);
}

function stable_(v) {
  if (Array.isArray(v)) return '[' + v.map(stable_).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable_(v[k]); }).join(',') + '}';
  }
  return JSON.stringify(v);
}

function checkItem_(it) {
  if (!it || typeof it !== 'object' || Array.isArray(it)) throw new Error('Each item must be an object.');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(it.id || ''))) throw new Error('An item has a missing or odd id.');
  if (!/^[a-z][a-z0-9_-]{0,31}$/.test(String(it.kind || ''))) throw new Error('Item ' + it.id + ' has a missing or odd kind.');
  if (!(Number(it.updatedAt) > 0)) throw new Error('Item ' + it.id + ' has no updatedAt time.');
  if (JSON.stringify(it).length > MAX_ITEM_BYTES) throw new Error('Item ' + it.id + ' is too big.');
}

function changedSince_(ws, since) {
  var out = [];
  Object.keys(ws.items).forEach(function (id) {
    if (ws.items[id].rev > since) out.push(ws.items[id]);
  });
  out.sort(function (a, b) { return a.rev - b.rev; });
  return out;
}

function readWorkspace_() {
  var id = workspaceFile_();
  if (!id) return emptyWorkspace_();
  var text = fetchText_(DRIVE + '/files/' + id + '?alt=media');
  var ws;
  try { ws = JSON.parse(text); } catch (e) { throw new Error('workspace.json in the data folder could not be read.'); }
  if (!ws || ws.format !== FORMAT) throw new Error('workspace.json in the data folder is not a gym app file.');
  if (!ws.items) ws.items = {};
  return ws;
}

function writeWorkspace_(ws) {
  var text = JSON.stringify(ws);
  var id = workspaceFile_();
  if (id) {
    api_('patch', DRIVE_UP + '/files/' + id + '?uploadType=media', text, 'application/json');
  } else {
    var made = createFile_('workspace.json', dataFolder_(), text);
    props_().setProperty('FILE_ID', made);
  }
}

// The workspace file's id, or '' when there is none yet.
function workspaceFile_() {
  var p = props_();
  var id = p.getProperty('FILE_ID') || '';
  if (id) return id;
  var found = findChild_(dataFolder_(), 'workspace.json');
  if (found) p.setProperty('FILE_ID', found);
  return found;
}

function dataFolder_() {
  var p = props_();
  var id = p.getProperty('FOLDER_ID');
  if (id) {
    var meta = api_('get', DRIVE + '/files/' + id + '?fields=id,trashed', null, null, true);
    if (meta && meta.id && !meta.trashed) return id;
    p.deleteProperty('FILE_ID');
    p.deleteProperty('BACKUP_FOLDER_ID');
    p.deleteProperty('PHOTOS_FOLDER_ID');
  }
  var made = api_('post', DRIVE + '/files?fields=id', { name: DATA_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' });
  p.setProperty('FOLDER_ID', made.id);
  return made.id;
}

function backupFolder_() {
  var p = props_();
  var id = p.getProperty('BACKUP_FOLDER_ID');
  if (id) return id;
  var folder = dataFolder_();
  id = findChild_(folder, 'backups');
  if (!id) {
    id = api_('post', DRIVE + '/files?fields=id', { name: 'backups', mimeType: 'application/vnd.google-apps.folder', parents: [folder] }).id;
  }
  p.setProperty('BACKUP_FOLDER_ID', id);
  return id;
}

// The day's first write copies the current file to backups/workspace-YYYY-MM-DD.json
// and deletes backups older than KEEP_BACKUP_DAYS.
function backupOncePerDay_() {
  var day = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
  var p = props_();
  if (p.getProperty('BACKUP_DAY') === day) return;
  var file = workspaceFile_();
  if (file) {
    var folder = backupFolder_();
    api_('post', DRIVE + '/files/' + file + '/copy?fields=id', { name: 'workspace-' + day + '.json', parents: [folder] });
    var old = new Date(Date.now() - KEEP_BACKUP_DAYS * 864e5).toISOString();
    var q = "'" + folder + "' in parents and trashed = false and createdTime < '" + old + "'";
    var list = api_('get', DRIVE + '/files?fields=files(id)&q=' + encodeURIComponent(q));
    (list.files || []).forEach(function (f) { api_('delete', DRIVE + '/files/' + f.id); });
  }
  p.setProperty('BACKUP_DAY', day);
}

function photosFolder_() {
  var p = props_();
  var id = p.getProperty('PHOTOS_FOLDER_ID');
  if (id) {
    var meta = api_('get', DRIVE + '/files/' + id + '?fields=id,trashed', null, null, true);
    if (meta && meta.id && !meta.trashed) return id;
  }
  var folder = dataFolder_();
  id = findChild_(folder, PHOTOS_FOLDER_NAME);
  if (!id) {
    id = api_('post', DRIVE + '/files?fields=id', { name: PHOTOS_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder', parents: [folder] }).id;
  }
  p.setProperty('PHOTOS_FOLDER_ID', id);
  return id;
}

function findChild_(folder, name) {
  var q = "'" + folder + "' in parents and name = '" + name + "' and trashed = false";
  var list = api_('get', DRIVE + '/files?fields=files(id)&q=' + encodeURIComponent(q));
  return (list.files && list.files[0] && list.files[0].id) || '';
}

function createFile_(name, folder, text) {
  var boundary = 'gymapp' + Date.now();
  var meta = JSON.stringify({ name: name, parents: [folder], mimeType: 'application/json' });
  var payload = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
    '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + text + '\r\n--' + boundary + '--';
  var made = api_('post', DRIVE_UP + '/files?uploadType=multipart&fields=id', payload, 'multipart/related; boundary=' + boundary);
  return made.id;
}

// ------------------------------------------------------------- plumbing

function props_() {
  return PropertiesService.getScriptProperties();
}

function roleFor_(key) {
  if (!key) return '';
  var p = props_();
  var app = p.getProperty('APP_KEY') || '';
  var claude = p.getProperty('CLAUDE_KEY') || '';
  if (!app || !claude) throw new Error('The gateway is not set up yet: run setup() in the script editor.');
  if (sameText_(key, claude)) return 'claude';
  if (sameText_(key, app)) return 'app';
  return '';
}

function request_(method, url, payload, contentType) {
  var r = { url: url, method: method, muteHttpExceptions: true,
            headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  if (payload !== null && payload !== undefined) {
    // a string or a byte array (a photo) goes as it is; anything else as JSON
    r.payload = (typeof payload === 'string' || Array.isArray(payload)) ? payload : JSON.stringify(payload);
    r.contentType = contentType || 'application/json';
  }
  return r;
}

// Calls a Google API with this script's own permissions. With soft=true a
// 404 returns null instead of failing.
function api_(method, url, payload, contentType, soft) {
  var res = UrlFetchApp.fetchAll([request_(method, url, payload, contentType)])[0];
  if (soft && res.getResponseCode() === 404) return null;
  return parse_(res);
}

function fetchText_(url) {
  var res = UrlFetchApp.fetchAll([request_('get', url)])[0];
  if (res.getResponseCode() >= 300) parse_(res);
  return res.getContentText();
}

function parse_(res) {
  var code = res.getResponseCode();
  var raw = res.getContentText() || '';
  var j = {};
  try { j = raw ? JSON.parse(raw) : {}; } catch (e) { j = {}; }
  if (code >= 200 && code < 300) return j;
  var said = (j.error && (j.error.message || j.error)) || raw.slice(0, 200);
  if (code === 403 && /insufficient|scope|permission/i.test(String(said))) {
    throw new Error('Google refused: the gateway has no permission for that (' + said + ').');
  }
  throw new Error('Google answered ' + code + ': ' + said);
}

function countThisHour_() {
  var cache = CacheService.getScriptCache();
  var key = 'calls-' + Math.floor(Date.now() / 3600000);
  var n = Number(cache.get(key) || 0);
  if (n >= MAX_PER_HOUR) throw new Error('The gateway already answered ' + MAX_PER_HOUR + ' calls this hour. Try again later.');
  cache.put(key, String(n + 1), 3700);
}

function sameText_(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// 32 characters from an alphabet without look-alikes.
function newKey_() {
  var abc = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  var out = '';
  while (out.length < 32) {
    var hex = Utilities.getUuid().replace(/-/g, '');
    for (var i = 0; i + 1 < hex.length && out.length < 32; i += 2) {
      if (i === 12 || i === 16) continue;          // a UUID's fixed version/variant digits
      var v = parseInt(hex.substr(i, 2), 16);
      if (v < 216) out += abc[v % abc.length];   // 216 = 4 × 54: no bias
    }
  }
  return out;
}
