// Small helpers shared by the screens.

import * as data from './data.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function fmtDay(day, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Date(day + 'T12:00:00').toLocaleDateString(undefined, opts);
}

export function fmtDuration(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0');
}

// Only http(s) links are shown as links.
export const safeHref = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

// ---------------------------------------------------------------- the sheet
// One sheet at a time: a panel from the bottom (phone) or a dialog (computer).

export function openSheet(html, onOpen) {
  const el = $('#sheet');
  $('#sheet-body').innerHTML = html;
  el.hidden = false;
  document.body.classList.add('sheet-open');
  if (onOpen) onOpen($('#sheet-body'));
  const first = $('#sheet-body [autofocus]');
  if (first) setTimeout(() => first.focus(), 50);
}

export function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheet-body').innerHTML = '';
  document.body.classList.remove('sheet-open');
}

export const sheetOpen = () => !$('#sheet').hidden;

// ---------------------------------------------------------------- toast

let toastTimer = null;
export function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

// ---------------------------------------------------------------- photos

// Fills every <img data-photo="ref"> under root once the photo is available.
export function hydratePhotos(root = document) {
  for (const img of $$('img[data-photo]', root)) {
    const ref = img.dataset.photo;
    if (!ref || img.dataset.loaded === ref) continue;
    img.dataset.loaded = ref;
    data.photoURL(ref).then((url) => {
      if (url && img.dataset.photo === ref) { img.src = url; img.classList.add('ready'); }
    });
  }
}

export function photoTag(ref, cls = 'photo', alt = '') {
  return ref
    ? `<span class="${cls}"><img data-photo="${esc(ref)}" alt="${esc(alt)}"></span>`
    : `<span class="${cls} none" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 9h3v6H3zM18 9h3v6h-3zM6 10.5h2v3H6zM16 10.5h2v3h-2zM8 11.25h8v1.5H8z"/></svg></span>`;
}

// Reads a picked image file, scales it to at most `max` pixels on the long
// side, and returns { name, mimeType: 'image/jpeg', data (base64) }.
export function readPhoto(file, max = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', 0.82);
      resolve({ name: (file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', mimeType: 'image/jpeg', data: dataUrl.split(',')[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be read.')); };
    img.src = url;
  });
}
