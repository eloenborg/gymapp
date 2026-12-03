// Rest timers, one per person, at the bottom of both training screens.
//
// One box per person in their colour. Ready (the default): full, with a
// green edge. Tap it after a set: it empties and fills up again over the
// rest time (1:00 by default, changed in 15-second steps with the clock
// button and kept per device), counting down. When it is full again it gets
// the green edge, vibrates and beeps. Tapping a running timer asks, for 3
// seconds, whether to reset it or cancel the rest (so a stray tap does nothing).
// The boxes update themselves; the screen is not redrawn.

import * as gym from './gym.js';
import { esc, icon } from './ui.js';

const KEY = 'gymapp.rest';
const ends = new Map();       // personId -> end time (ms)
const rang = new Set();       // personIds whose finish has already beeped
let adjusting = null;         // personId whose rest time is being changed
const asking = new Map();     // personId -> timeout hiding its Reset / Cancel buttons
let timer = null;

function durations() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
const dur = (pid) => durations()[pid] || 60;
function setDur(pid, s) {
  const d = durations();
  d[pid] = Math.max(15, Math.min(600, s));
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* blocked */ }
}
const mmss = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

function state(pid) {
  const end = ends.get(pid);
  const left = end == null ? 0 : Math.ceil((end - Date.now()) / 1000);
  if (left > 0) return { run: true, left, pct: Math.max(0, Math.min(100, (1 - (end - Date.now()) / (dur(pid) * 1000)) * 100)) };
  return { run: false, left: 0, pct: 100 };
}

function parts(p) {
  const s = state(p.id);
  const time = mmss(s.run ? s.left : dur(p.id));
  return {
    cls: `rbox s${gym.slot(p.id)} ${s.run ? 'run' : 'ready'}`,
    time,
    clip: `inset(0 ${100 - s.pct}% 0 0)`,
    label: s.run ? `${p.name} resting, ${time} left. Tap to reset or cancel` : `${p.name} is ready. Tap to start ${time} rest`,
  };
}

export function render() {
  const ppl = gym.pair();
  if (!ppl.length) return '';
  let h = `<div class="rest">`;
  if (adjusting && ppl.some((p) => p.id === adjusting)) {
    h += `<div class="adjust"><span>Rest time for ${esc(gym.personName(adjusting))}</span>
      <button data-act="rest-dur" data-d="-15" aria-label="15 seconds shorter">−15</button>
      <b>${mmss(dur(adjusting))}</b>
      <button data-act="rest-dur" data-d="15" aria-label="15 seconds longer">+15</button></div>`;
  }
  h += `<div class="rest-grid">` + ppl.map((p) => {
    const b = parts(p);
    return `<div class="${b.cls}" id="rest-${p.id}">
      <span class="track"><span class="t">${b.time}</span></span>
      <span class="fill" style="clip-path:${b.clip}"><span class="t">${b.time}</span></span>
      <button class="main" data-act="rest-main" data-id="${p.id}" aria-label="${esc(b.label)}"></button>
      <button class="clock" data-act="rest-adjust" data-id="${p.id}" aria-label="Change ${esc(p.name)} rest time, now ${mmss(dur(p.id))}">${icon('clock', 20, 2.2)}</button></div>`;
  }).join('') + `</div></div>`;
  return h;
}

// Updates the boxes in place, four times a second, while a timer is running.
function tick() {
  let running = false;
  for (const p of gym.pair()) {
    const s = state(p.id);
    if (s.run) running = true;
    else if (ends.has(p.id) && !rang.has(p.id)) { rang.add(p.id); alarm(); }
    const el = document.getElementById('rest-' + p.id);
    if (!el) continue;
    const b = parts(p);
    el.className = b.cls;
    for (const t of el.querySelectorAll('.t')) t.textContent = b.time;
    el.querySelector('.fill').style.clipPath = b.clip;
    el.querySelector('.main').setAttribute('aria-label', b.label);
  }
  if (!running) { clearInterval(timer); timer = null; }
}

function startTicking() {
  if (!timer) timer = setInterval(tick, 250);
}

// ---------------------------------------------------------------- sound

let audio = null;
function unlockAudio() {
  // Browsers only allow sound after a tap, so the context is made on "Start rest".
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; }
}
function alarm() {
  if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
  if (!audio) return;
  try {
    const t = audio.currentTime;
    for (const [at, f] of [[0, 880], [0.22, 880], [0.44, 1320]]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.3, t + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.18);
      o.connect(g).connect(audio.destination);
      o.start(t + at);
      o.stop(t + at + 0.2);
    }
  } catch (e) { /* no sound, the screen still says Go! */ }
}

// ---------------------------------------------------------------- actions

function start(pid) {
  unlockAudio();
  ends.set(pid, Date.now() + dur(pid) * 1000);
  rang.delete(pid);
  startTicking();
  tick();
}

// Shows Reset / Cancel rest over the box for 3 seconds.
function ask(pid) {
  const box = document.getElementById('rest-' + pid);
  if (!box) return;
  hideAsk(pid);
  const name = esc(gym.personName(pid));
  box.insertAdjacentHTML('beforeend', `<div class="ask">
    <button data-act="rest-reset" data-id="${pid}" aria-label="Reset ${name} rest timer">Reset</button>
    <button data-act="rest-cancel" data-id="${pid}" aria-label="Cancel ${name} rest">Cancel</button></div>`);
  asking.set(pid, setTimeout(() => hideAsk(pid), 3000));
}

function hideAsk(pid) {
  clearTimeout(asking.get(pid));
  asking.delete(pid);
  const el = document.querySelector('#rest-' + CSS.escape(pid) + ' .ask');
  if (el) el.remove();
}

export const actions = {
  'rest-main'(el) {
    const pid = el.dataset.id;
    if (state(pid).run) { ask(pid); return false; }
    start(pid);
    return false;
  },
  'rest-reset'(el) { hideAsk(el.dataset.id); start(el.dataset.id); return false; },
  'rest-cancel'(el) {
    const pid = el.dataset.id;
    hideAsk(pid);
    ends.delete(pid);
    rang.add(pid);
    tick();
    return false;
  },
  'rest-adjust'(el) {
    adjusting = adjusting === el.dataset.id ? null : el.dataset.id;
  },
  'rest-dur'(el) {
    if (!adjusting) return false;
    setDur(adjusting, dur(adjusting) + Number(el.dataset.d));
  },
};

// After a redraw, keep the clocks moving.
export function after() {
  for (const p of gym.pair()) if (state(p.id).run) startTicking();
}
