// Small SVG charts. No library: each function returns an SVG string.
//
// Colours come from CSS variables (style.css): --s1..--s3 for people (fixed
// order, validated for colour-blind separation in light and dark), --s0 for
// anyone past the third, --q0..--q4 for the one-hue "how much" ramp.
// Every mark carries data-tip; app.js shows it as a tooltip on hover or tap.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function ticks(max, n = 4) {
  const step = niceMax(max / n);
  const out = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

const fmt = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

// Bars: [{ label, value, tip }]. One series, so no legend.
export function bars(points, { height = 160, labelEvery = 1 } = {}) {
  const W = 440, H = height, L = 28, B = 22, T = 8;
  const max = niceMax(Math.max(1, ...points.map((p) => p.value)));
  const bw = (W - L) / points.length;
  const y = (v) => T + (H - T - B) * (1 - v / max);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  for (const t of ticks(max, max <= 4 ? max : 4)) {
    svg += `<line class="grid" x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`;
  }
  points.forEach((p, i) => {
    const x = L + i * bw, h = y(0) - y(p.value), w = Math.max(2, bw - 4);
    if (p.value > 0) {
      const r = Math.min(4, w / 2, h);
      // rounded top, square at the baseline
      svg += `<path class="bar" d="M${x + 2},${y(0)} v${-(h - r)} q0,${-r} ${r},${-r} h${w - 2 * r} q${r},0 ${r},${r} v${h - r} z"/>`;
    }
    svg += `<rect class="hit" x="${x}" y="${T}" width="${bw}" height="${H - T - B}" data-tip="${esc(p.tip)}"/>`;
    if (i % labelEvery === 0) svg += `<text class="axis" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(p.label)}</text>`;
  });
  return svg + '</svg>';
}

// Lines over time: series [{ name, slot, points: [{ date: 'YYYY-MM-DD', y, tip }] }].
// Two or more series get a legend above and a name at each line's end.
export function lines(series, { height = 200, unit = '' } = {}) {
  const W = 440, H = height, L = 36, R = series.length > 1 ? 56 : 12, B = 22, T = 14;
  const all = series.flatMap((s) => s.points);
  if (!all.length) return '<p class="muted">Nothing logged yet.</p>';
  const t = (d) => new Date(d + 'T12:00:00').getTime();
  let t0 = Math.min(...all.map((p) => t(p.date))), t1 = Math.max(...all.map((p) => t(p.date)));
  if (t1 - t0 < 7 * 864e5) { t0 -= 3 * 864e5; t1 += 3 * 864e5; }
  const max = niceMax(Math.max(...all.map((p) => p.y)) * 1.05);
  const x = (d) => L + (W - L - R) * (t(d) - t0) / (t1 - t0);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  let svg = '';
  if (series.length > 1) {
    svg += '<div class="legend">' + series.map((s) => `<span><i class="sw s${s.slot}"></i>${esc(s.name)}</span>`).join('') + '</div>';
  }
  svg += `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  for (const v of ticks(max)) {
    svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  const mfmt = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  svg += `<text class="axis" x="${L}" y="${H - 6}">${mfmt(t0)}</text><text class="axis" x="${W - R}" y="${H - 6}" text-anchor="end">${mfmt(t1)}</text>`;
  for (const s of series) {
    const pts = s.points;
    if (pts.length > 1) svg += `<polyline class="line s${s.slot}" points="${pts.map((p) => x(p.date) + ',' + y(p.y)).join(' ')}"/>`;
    for (const p of pts) {
      svg += `<circle class="dot s${s.slot}" cx="${x(p.date)}" cy="${y(p.y)}" r="4"/>`;
      svg += `<circle class="hit" cx="${x(p.date)}" cy="${y(p.y)}" r="14" data-tip="${esc(p.tip)}"/>`;
    }
    if (series.length > 1 && pts.length) {
      const last = pts[pts.length - 1];
      svg += `<text class="label" x="${x(last.date) + 8}" y="${y(last.y) + 4}">${esc(s.name)}</text>`;
    }
  }
  if (unit) svg += `<text class="axis" x="${L}" y="${T - 1}">${esc(unit)}</text>`;
  return svg + '</svg>';
}

// Days as squares, one column per week, Monday at the top. counts: Map(day -> n).
export function calendar(counts, { weeks = 26, todayDay, tipFor } = {}) {
  const size = 14, gap = 3, L = 22, T = 16;
  const end = new Date(todayDay + 'T12:00:00');
  const start = new Date(end);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - (weeks - 1) * 7);
  const W = L + weeks * (size + gap), H = T + 7 * (size + gap);
  const max = Math.max(1, ...counts.values());
  const level = (n) => (n <= 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const p2 = (n) => String(n).padStart(2, '0');
  let svg = `<svg class="chart cal" viewBox="0 0 ${W} ${H}" role="img">`;
  ['M', '', 'W', '', 'F', '', ''].forEach((d, i) => { if (d) svg += `<text class="axis" x="0" y="${T + i * (size + gap) + 11}">${d}</text>`; });
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + w * 7 + i);
      if (d > end) break;
      const day = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
      if (i === 0 && d.getMonth() !== lastMonth) {
        lastMonth = d.getMonth();
        svg += `<text class="axis" x="${L + w * (size + gap)}" y="11">${d.toLocaleDateString(undefined, { month: 'short' })}</text>`;
      }
      const n = counts.get(day) || 0;
      svg += `<rect class="q${level(n)}" x="${L + w * (size + gap)}" y="${T + i * (size + gap)}" width="${size}" height="${size}" rx="3" data-tip="${esc(tipFor(day, n))}"/>`;
    }
  }
  return svg + '</svg>';
}

// A tiny line with no axes, for lists.
export function spark(values, slot = 1) {
  if (values.length < 2) return '';
  const W = 90, H = 26, max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (W - 4) + 2},${H - 3 - ((v - min) / span) * (H - 6)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline class="line s${slot}" points="${pts}"/></svg>`;
}
