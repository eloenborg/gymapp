// The app shell: screens (#log, #settings), the log list, and Settings.
// A placeholder: the real gym screens are built on top of this.

import * as data from './data.js';
import { BUILD } from './version.js';
import { registerServiceWorker, onlineBuild, forceUpdate } from './update.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------------------------------------------------------------- screens

function show() {
  const name = (location.hash || '#log').slice(1);
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 'screen-' + name;
  if (!document.getElementById('screen-' + name)) $('#screen-log').hidden = false;
  if (name === 'settings') drawSettings();
}

// ---------------------------------------------------------------- the log

function drawLog() {
  const entries = data.all('entry').sort((a, b) => (b.at || 0) - (a.at || 0));
  $('#log-list').innerHTML = entries.map((e) => `
    <li><span>${esc(e.text)}</span>
      <time>${new Date(e.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</time>
      <button type="button" class="quiet" data-del="${esc(e.id)}" aria-label="Delete">✕</button></li>`).join('');
  $('#log-empty').hidden = entries.length > 0;
}

$('#log-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const text = $('#log-text').value.trim();
  if (!text) return;
  data.put({ id: uid(), kind: 'entry', text, at: Date.now() });
  $('#log-text').value = '';
});

$('#log-list').addEventListener('click', (ev) => {
  const id = ev.target.dataset && ev.target.dataset.del;
  if (id) data.remove(id);
});

// ---------------------------------------------------------------- settings

function drawSettings() {
  const c = data.gatewayConfig();
  $('#gw-url').value = c.url || '';
  $('#gw-key').value = c.key || '';
  drawSync();
  $('#version').textContent = 'Version ' + BUILD + '.';
  onlineBuild().then((n) => {
    if (n && n > BUILD) $('#version').textContent = `Version ${BUILD}. Version ${n} is online: tap Force update.`;
  });
}

function drawSync() {
  const s = data.sync;
  const text = {
    local: 'Not connected. Your data is kept on this device only.',
    syncing: 'Saving to Google Drive…',
    synced: 'Connected. Your data is saved on Google Drive.',
    offline: 'Offline. Changes are kept here and sent when back online.',
    error: 'Problem: ' + s.error,
  }[s.state];
  $('#gw-status').textContent = text;
  $('#sync-dot').className = 'sync-dot ' + s.state;
  $('#sync-dot').title = text;
}

$('#gw-save').addEventListener('click', async () => {
  const url = $('#gw-url').value.trim();
  const key = $('#gw-key').value.trim();
  if (!data.validGatewayUrl(url)) { $('#gw-status').textContent = 'That is not a gateway address. It should start with https://script.google.com/macros/s/ and end in /exec.'; return; }
  data.setGatewayConfig({ url, key });
  $('#gw-status').textContent = 'Testing…';
  try {
    $('#gw-status').textContent = await data.testGateway();
    data.syncNow();
  } catch (e) {
    $('#gw-status').textContent = e.message;
  }
});

$('#gw-clear').addEventListener('click', () => {
  data.setGatewayConfig({ url: '', key: '' });
  data.syncNow();
  drawSettings();
});

$('#force-update').addEventListener('click', forceUpdate);

for (const b of document.querySelectorAll('[data-theme-set]')) {
  b.addEventListener('click', () => window.gymappTheme.set(b.dataset.themeSet));
}

// ---------------------------------------------------------------- start

document.addEventListener('gymapp:data', drawLog);
document.addEventListener('gymapp:sync', drawSync);
window.addEventListener('hashchange', show);

registerServiceWorker();
await data.loadData();
drawLog();
drawSync();
show();
data.startSync();
