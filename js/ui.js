// Small helpers shared by the screens: escaping, icons, the sheet, the
// toast, and machine photos.

import * as data from './data.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function fmtDay(day, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Date(day + 'T12:00:00').toLocaleDateString('en-GB', opts);
}

// Only http(s) links are used as links.
export const safeHref = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

// Icons from the design (24×24, stroke).
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/>',
  bookmark: '<path d="M6 4h12v16l-6-4-6 4z"/>',
  train: '<path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/>',
  log: '<path d="M4 19V9M10 19V5M16 19v-7M21 19H3"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
export function icon(name, size = 20, width = 2.4) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`;
}
export const playIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
export const gripIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';

// ---------------------------------------------------------------- the sheet
// One sheet at a time. opts.white: white (training) colours; opts.full: whole screen.

export function openSheet(html, opts = {}, onOpen) {
  const bg = $('#sheet');
  const el = $('#sheet-body');
  el.className = 'sheet' + (opts.white ? ' white' : '') + (opts.full ? ' full' : '');
  el.innerHTML = html;
  bg.hidden = false;
  document.body.classList.add('sheet-open');
  hydratePhotos(el);
  if (onOpen) onOpen(el);
  const first = el.querySelector('[autofocus]');
  if (first) setTimeout(() => first.focus(), 50);
}

export function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheet-body').innerHTML = '';
  document.body.classList.remove('sheet-open');
}

export const sheetOpen = () => !$('#sheet').hidden;

export function sheetHead(title) {
  return `<div class="sheet-head"><h2>${esc(title)}</h2><button class="close" data-close-sheet aria-label="Close">${icon('x', 18)}</button></div>`;
}

// ---------------------------------------------------------------- toast

let toastTimer = null;
export function toast(text, ms = 2600) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// ---------------------------------------------------------------- photos

// A machine's photo: <span class="ph ..."><img data-photo></span>, filled in
// by hydratePhotos once the picture is on the device (or fetched from Drive).
export function ph(machine, cls = '') {
  const ref = machine && machine.photo;
  return ref
    ? `<span class="ph ${cls}"><img data-photo="${esc(ref)}" alt=""></span>`
    : `<span class="ph none ${cls}"></span>`;
}

export function hydratePhotos(root = document) {
  for (const img of $$('img[data-photo]', root)) {
    const ref = img.dataset.photo;
    if (!ref || img.dataset.loaded === ref) continue;
    img.dataset.loaded = ref;
    data.photoURL(ref).then((url) => {
      if (url && img.dataset.photo === ref) {
        img.src = url;
        img.onload = () => img.classList.add('ready');
      }
    });
  }
}

// Reads a picked image file, scales it to at most `max` pixels on the long
// side, and returns { name, mimeType: 'image/jpeg', data (base64) }.
export function readPhoto(file, max = 1200) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', 0.85);
      resolve({ name: (file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', mimeType: 'image/jpeg', data: dataUrl.split(',')[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be read.')); };
    img.src = url;
  });
}
