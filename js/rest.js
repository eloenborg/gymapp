// Rest timers, one per person, at the bottom of both training screens.
//
// Tap "Start rest" after a set: it counts down (1:00 by default, changed in
// 15-second steps with the clock button and kept per device), then turns
// green with "Go!", vibrates and beeps. Tap a running timer to stop it, a
// green one to clear it. The clock updates itself; the screen is not redrawn.

import * as gym from './gym.js';
import { esc, icon } from './ui.js';

const KEY = 'gymapp.rest';
const ends = new Map();       // personId -> end time (ms)
const rang = new Set();       // personIds whose "Go!" has already beeped
let adjusting = null;         // personId whose rest time is being changed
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
  if (end == null) return { mode: 'ready', left: 0, pct: 0 };
  const left = Math.ceil((end - Date.now()) / 1000);
  if (left > 0) return { mode: 'run', left, pct: Math.max(0, Math.min(100, (1 - (end - Date.now()) / (dur(pid) * 1000)) * 100)) };
  return { mode: 'go', left: 0, pct: 0 };
}

function boxParts(p) {
  const s = state(p.id);
  return {
    cls: 'rbox' + (s.mode === 'go' ? ' go' : ''),
    line: s.mode === 'ready' ? `${p.name} · rest ${mmss(dur(p.id))}` : s.mode === 'run' ? `${p.name} · resting` : `${p.name} · rested`,
    big: s.mode === 'ready' ? 'Start rest' : s.mode === 'run' ? mmss(s.left) : 'Go!',
    bigCls: 'big' + (s.mode === 'ready' ? ' small' : ''),
    pct: s.pct,
    label: s.mode === 'ready' ? `Start ${p.name} rest timer, ${mmss(dur(p.id))}` : s.mode === 'run' ? `Stop ${p.name} rest timer, ${mmss(s.left)} left` : `${p.name} is ready for the next set. Tap to clear`,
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
    const b = boxParts(p);
    const c = 'c' + gym.slot(p.id);
    return `<div class="${b.cls}" id="rest-${p.id}">
      <button class="main" data-act="rest-main" data-id="${p.id}" aria-label="${esc(b.label)}">
        <span class="ln ${c}">${esc(b.line)}</span><span class="${b.bigCls}">${esc(b.big)}</span></button>
      <button class="clock" data-act="rest-adjust" data-id="${p.id}" aria-label="Change ${esc(p.name)} rest time, now ${mmss(dur(p.id))}">${icon('clock', 20, 2.2)}</button>
      <span class="bar ${c}" style="width:${b.pct}%"></span></div>`;
  }).join('') + `</div></div>`;
  return h;
}

// Updates the boxes in place, four times a second, while a timer is running.
function tick() {
  let running = false;
  for (const p of gym.pair()) {
    const el = document.getElementById('rest-' + p.id);
    const s = state(p.id);
    if (s.mode === 'run') running = true;
    if (s.mode === 'go' && !rang.has(p.id)) { rang.add(p.id); alarm(); }
    if (!el) continue;
    const b = boxParts(p);
    el.className = b.cls;
    el.querySelector('.ln').textContent = b.line;
    const big = el.querySelector('.main > span:last-child');
    big.textContent = b.big;
    big.className = b.bigCls;
    el.querySelector('.main').setAttribute('aria-label', b.label);
    el.querySelector('.bar').style.width = b.pct + '%';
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

export const actions = {
  'rest-main'(el) {
    const pid = el.dataset.id;
    const s = state(pid);
    if (s.mode === 'ready') { unlockAudio(); ends.set(pid, Date.now() + dur(pid) * 1000); rang.delete(pid); startTicking(); }
    else ends.delete(pid);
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
  for (const p of gym.pair()) if (state(p.id).mode === 'run') startTicking();
}
