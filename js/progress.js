// Progress: how often, how much, and how each exercise is going.

import * as gym from './gym.js';
import * as charts from './charts.js';
import { esc, fmtDay } from './ui.js';

let who = '';   // '' = everyone

function progressScreen() {
  const ppl = gym.people();
  if (who && !ppl.some((p) => p.id === who)) who = '';
  const list = gym.sessionsFor(who);
  const sets = gym.sets().filter((s) => !who || s.personId === who);
  const now = gym.today();

  let h = `<h1>Progress</h1>`;
  if (ppl.length > 1) {
    h += `<div class="chips"><button class="chip ${who ? '' : 'on'}" data-act="who" data-id="">Everyone</button>` +
      ppl.map((p) => `<button class="chip ${who === p.id ? 'on' : ''}" data-act="who" data-id="${p.id}"><i class="sw s${gym.personSlot(p.id)}"></i>${esc(p.name)}</button>`).join('') + `</div>`;
  }
  if (!list.length) return h + `<p class="muted">Log a session and your progress shows up here.</p>`;

  const month = now.slice(0, 7);
  const thisMonth = list.filter((s) => s.date.startsWith(month)).length;
  const streak = gym.weekStreak(list);
  const lastMonthDay = new Date(); lastMonthDay.setDate(lastMonthDay.getDate() - 30);
  const recent = list.filter((s) => s.date >= gym.today(lastMonthDay)).length;
  h += `<div class="tiles">
    <div class="tile"><b>${thisMonth}</b><span>sessions this month</span></div>
    <div class="tile"><b>${streak}</b><span>${streak === 1 ? 'week' : 'weeks'} in a row</span></div>
    <div class="tile"><b>${(recent / 30 * 7).toFixed(1).replace('.', ',')}</b><span>a week, last 30 days</span></div>
    <div class="tile"><b>${sets.length}</b><span>sets logged</span></div>
  </div>`;

  // sessions per week, last 16 weeks
  const perWeek = new Map();
  for (const s of list) perWeek.set(gym.weekOf(s.date), (perWeek.get(gym.weekOf(s.date)) || 0) + 1);
  const weeks = [];
  const d = gym.dayDate(gym.weekOf(now));
  d.setDate(d.getDate() - 15 * 7);
  for (let i = 0; i < 16; i++) {
    const wk = gym.today(d);
    const n = perWeek.get(wk) || 0;
    weeks.push({ label: fmtDay(wk, { day: 'numeric', month: 'short' }), value: n,
      tip: `Week of ${fmtDay(wk, { day: 'numeric', month: 'short' })}: ${n} ${n === 1 ? 'session' : 'sessions'}` });
    d.setDate(d.getDate() + 7);
  }
  h += `<h2>Sessions per week</h2><div class="chart-box">${charts.bars(weeks, { labelEvery: 3 })}</div>`;

  // gym days
  const perDay = new Map();
  for (const s of sets) {
    const ses = list.find((x) => x.id === s.sessionId);
    if (ses) perDay.set(ses.date, (perDay.get(ses.date) || 0) + 1);
  }
  for (const s of list) if (!perDay.has(s.date)) perDay.set(s.date, 0.5);
  h += `<h2>Gym days</h2><div class="chart-box scroll">${charts.calendar(perDay, {
    weeks: 26, todayDay: now,
    tipFor: (day, n) => `${fmtDay(day)}: ${n ? (n >= 1 ? Math.round(n) + ' sets' : 'session') : 'no session'}`,
  })}</div><p class="legend-q muted small">Darker = more sets that day.</p>`;

  // exercises
  const rows = gym.exercises().map((x) => {
    const hist = gym.exerciseHistory(x.id, who);
    const k = x.measure === 'time' ? 'seconds' : x.measure === 'reps' ? 'reps' : 'best';
    const vals = hist.map((r) => r[k]).filter((v) => v > 0);
    return { x, hist, vals, k };
  }).filter((r) => r.hist.length).sort((a, b) => b.hist.length - a.hist.length);
  if (rows.length) {
    h += `<h2>Exercises</h2><ul class="list">` + rows.map(({ x, hist, vals, k }) => {
      const unit = k === 'best' ? ' kg' : k === 'seconds' ? ' s' : ' reps';
      const first = vals[0], last = vals[vals.length - 1];
      const diff = vals.length > 1 ? last - first : 0;
      return `<li><a class="rowlink" href="#exercise/${x.id}"><span><strong>${esc(x.name)}</strong>
        <small class="muted">${hist.length} ${hist.length === 1 ? 'session' : 'sessions'}${last ? ' · now ' + String(last).replace('.', ',') + unit : ''}${diff ? ` · <b class="${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '▲ +' : '▼ '}${String(Math.round(diff * 10) / 10).replace('.', ',')}${unit}</b>` : ''}</small></span>
        ${charts.spark(vals, who ? gym.personSlot(who) : 'a')}</a></li>`;
    }).join('') + `</ul>`;
  }
  return h;
}

export const screens = {
  progress: {
    render: progressScreen,
    // the calendar opens at the latest weeks
    after(root) { const c = root.querySelector('.chart-box.scroll'); if (c) c.scrollLeft = c.scrollWidth; },
  },
};
export const actions = { who(el) { who = el.dataset.id; } };
