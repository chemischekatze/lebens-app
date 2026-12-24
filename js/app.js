import { store, save, DEMO, DEMO_ONLY, KEY_PLAIN, KEY_ENC, isEncrypted, loadPlain, unlock, enableLock, disableLock, newState, wipeAll, exportBackup, importBackup, requestPersistence } from './store.js';
import * as L from './logic.js';
import { FOODS, CATS, LONGEVITY_ITEMS, HABIT_PRESETS, AREAS, SHIFTS, FOOD_CHIPS, WORK_GOALS, RECIPE_ART, ART_WORDS } from './data.js';
import { analyzeFoodPhoto, fetchNews, aiRecipe, imageToBase64 } from './ai.js';
import { buildDemoState } from './demo.js';
import { geocode, fetchWeather, weatherTips, wmo } from './weather.js';

const { today, addDays, fmtDate, fmtShort, weekday, WD, WD_LONG, MONTHS, uid, clamp } = L;

/* ---------- Helfer ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = () => store.state;
const main = () => $('#main');
const pct = (a, b) => (b ? clamp(Math.round((a / b) * 100), 0, 100) : 0);
const bar = (p, cls = '') => `<div class="bar ${cls}"><i style="width:${clamp(+p || 0, 0, 100)}%"></i></div>`;
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
const n1 = (v) => (Math.round((+v || 0) * 10) / 10).toLocaleString('de-DE');
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

const ui = {
  wbRange: '30', calMonth: null, selDate: null, foodDate: null, sportDate: null, wbDate: null, workWeek: null,
  foodSeg: 'tagebuch', sportSeg: 'plan', mealDraft: null, mealSeed: 0, mealDays: 3,
  busy: {}, foodResult: null, aiRecipe: null, newsError: '', foodQuery: '',
};
function resetDates() {
  const t = today();
  ui.selDate = ui.selDate || t; ui.foodDate = ui.foodDate || t; ui.sportDate = ui.sportDate || t; ui.wbDate = ui.wbDate || t;
  ui.calMonth = ui.calMonth || t.slice(0, 7); ui.workWeek = ui.workWeek || L.weekStart(t);
}

function toast(msg, ms = 2600) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function commit(rerender = true) { save(); if (rerender) render(); }

function openSheet(html, replace = false) {
  const cur = replace && $('#sheet .sheet'); if (cur) { const y = cur.scrollTop; cur.innerHTML = `<div class="grab"></div>${html}`; cur.scrollTop = y; return; }
  closeSheet();
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) closeSheet(); });
  document.body.appendChild(bg);
  const first = bg.querySelector('input:not([type=checkbox]):not([type=file]), textarea');
  if (first && !first.dataset.noautofocus) setTimeout(() => first.focus(), 250);
}
function closeSheet() { $('#sheet')?.remove(); }

function spark(values) {
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v !== null && v !== undefined && v !== '' && !isNaN(+v));
  if (pts.length < 2) return '<p class="muted small">Noch zu wenige Daten für einen Verlauf.</p>';
  const vs = pts.map(([, v]) => +v); const mn = Math.min(...vs); const mx = Math.max(...vs); const span = mx - mn || 1;
  const W = 300, H = 60, n = values.length - 1 || 1;
  const xy = pts.map(([i, v]) => [(i / n) * (W - 8) + 4, H - 6 - ((+v - mn) / span) * (H - 12)]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}"/><circle cx="${last[0]}" cy="${last[1]}" r="3"/></svg>
  <div class="row between small muted"><span>min ${n1(mn)}</span><span>aktuell ${n1(vs[vs.length - 1])}</span><span>max ${n1(mx)}</span></div>`;
}


/* ---------- Diagramme (SVG) ---------- */
let chartId = 0;
// series: Array von Zahlen oder [{ v: [...], color, dash, fill, w }]; dates: gleiche Länge
function chart(dates, series, o = {}) {
  const S0 = Array.isArray(series[0]) || (series[0] && series[0].v) ? series : [series];
  const ser = S0.map((x, i) => (Array.isArray(x) ? { v: x, color: i ? '#f5f5f7' : (o.color || 'var(--accent)'), fill: i === 0 && o.type !== 'bar' } : { fill: false, ...x }));
  const nums = ser.flatMap((x) => x.v).filter((v) => v !== null && v !== undefined && !isNaN(+v)).map(Number);
  if (nums.filter(Boolean).length < 2) return '<p class="muted small">Noch zu wenige Daten für dieses Diagramm.</p>';
  const W = 340, H = o.h || 140, L0 = 30, R0 = 8, T0 = 10, B0 = 20;
  let mn = o.min ?? Math.min(...nums, o.band?.lo ?? Infinity, o.target ?? Infinity), mx = o.max ?? Math.max(...nums, o.band?.hi ?? -Infinity, o.target ?? -Infinity);
  if (o.type === 'bar' && o.min === undefined) mn = Math.min(0, mn);
  const pad = (mx - mn) * 0.08 || 1; if (o.min === undefined && o.type !== 'bar') mn -= pad; if (o.max === undefined) mx += pad;
  const n = dates.length; const cw = (W - L0 - R0) / n;
  const X = (i) => L0 + cw * i + cw / 2; const Y = (v) => T0 + (1 - (v - mn) / (mx - mn || 1)) * (H - T0 - B0);
  const id = 'g' + (++chartId); const fmt = o.fmt || ((v) => (Math.abs(v) >= 1000 ? Math.round(v / 100) / 10 + 'k' : n1(Math.round(v * 10) / 10)));
  let svg = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ser[0].color}" stop-opacity=".45"/><stop offset="1" stop-color="${ser[0].color}" stop-opacity="0"/></linearGradient></defs>`;
  for (let k = 0; k <= 3; k++) { const v = mn + ((mx - mn) * k) / 3; const y = Y(v); svg += `<line x1="${L0}" x2="${W - R0}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="grid"/><text x="${L0 - 4}" y="${(y + 3).toFixed(1)}" class="yl">${fmt(v)}</text>`; }
  if (o.band) svg += `<rect x="${L0}" width="${W - L0 - R0}" y="${Y(o.band.hi).toFixed(1)}" height="${(Y(o.band.lo) - Y(o.band.hi)).toFixed(1)}" fill="rgba(48,209,88,.12)"/>`;
  if (o.target !== undefined) svg += `<line x1="${L0}" x2="${W - R0}" y1="${Y(o.target).toFixed(1)}" y2="${Y(o.target).toFixed(1)}" class="target"/>`;
  for (const s of ser) {
    if (o.type === 'bar') {
      s.v.forEach((v, i) => { if (v === null || v === undefined || isNaN(+v)) return; const y = Y(Math.max(+v, mn)); const y0 = Y(Math.max(0, mn)); svg += `<rect x="${(X(i) - cw * 0.36).toFixed(1)}" width="${(cw * 0.72).toFixed(1)}" y="${Math.min(y, y0).toFixed(1)}" height="${Math.max(1, Math.abs(y0 - y)).toFixed(1)}" rx="${Math.min(3, cw * 0.3).toFixed(1)}" fill="${o.colorFn ? o.colorFn(+v) : s.color}"/>`; });
      continue;
    }
    let d = '', pen = false, first = null, last = null;
    s.v.forEach((v, i) => { if (v === null || v === undefined || v === '' || isNaN(+v)) { pen = false; return; } const p = [X(i), Y(+v)]; d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`; pen = true; if (!first) first = p; last = p; });
    if (s.fill && first) svg += `<path d="${d}L${last[0].toFixed(1)},${H - B0}L${first[0].toFixed(1)},${H - B0}Z" fill="url(#${id})" stroke="none"/>`;
    svg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2.2}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="4 4" opacity=".8"' : ''}/>`;
    if (last && !s.dash) svg += `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="6" fill="${s.color}" opacity=".25"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2" fill="${s.color}"/>`;
  }
  const xi = [0, Math.floor((n - 1) / 2), n - 1];
  xi.forEach((i, k) => { svg += `<text x="${X(i).toFixed(1)}" y="${H - 5}" class="xl" text-anchor="${k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}">${fmtShort(dates[i]).slice(0, 6)}</text>`; });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${svg}</svg>`;
}
// Gestapelte Balken: rows = [[a,b,c], ...], colors pro Ebene
function stackChart(labels, rows, colors, o = {}) {
  if (rows.filter((r) => r && r.some((x) => x > 0)).length < 2) return '<p class="muted small">Noch zu wenige Daten für dieses Diagramm.</p>';
  const W = 340, H = o.h || 140, L0 = 30, R0 = 8, T0 = 10, B0 = 20;
  const mx = (o.max || Math.max(...rows.map((r) => (r || []).reduce((a, b) => a + (+b || 0), 0)))) * 1.08 || 1;
  const n = rows.length; const cw = (W - L0 - R0) / n; const Y = (v) => T0 + (1 - v / mx) * (H - T0 - B0);
  let svg = '';
  for (let k = 0; k <= 3; k++) { const v = (mx * k) / 3; svg += `<line x1="${L0}" x2="${W - R0}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grid"/><text x="${L0 - 4}" y="${(Y(v) + 3).toFixed(1)}" class="yl">${n1(Math.round(v * 10) / 10)}</text>`; }
  rows.forEach((r, i) => { let acc = 0; (r || []).forEach((v, j) => { v = +v || 0; if (v <= 0) return; const y1 = Y(acc), y2 = Y(acc + v); svg += `<rect x="${(L0 + cw * i + cw * 0.14).toFixed(1)}" width="${(cw * 0.72).toFixed(1)}" y="${y2.toFixed(1)}" height="${Math.max(0.5, y1 - y2 - 0.6).toFixed(1)}" fill="${colors[j]}" rx="1.5"/>`; acc += v; }); });
  const xi = [0, Math.floor((n - 1) / 2), n - 1];
  xi.forEach((i, k) => { svg += `<text x="${(L0 + cw * i + cw / 2).toFixed(1)}" y="${H - 5}" class="xl" text-anchor="${k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}">${esc(labels[i])}</text>`; });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${svg}</svg>`;
}
const legend = (items) => `<div class="legend">${items.map(([c, l]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join('')}</div>`;
// Kennzahl mit Trend gegenüber dem Durchschnitt davor
function stat(label, vals, o = {}) {
  const xs = vals.filter((v) => v !== null && v !== undefined && !isNaN(+v)).map(Number);
  if (!xs.length) return `<div class="kpi"><span>${esc(label)}</span><b>–</b></div>`;
  const cur = xs[xs.length - 1]; const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  const dlt = cur - avg; const good = o.lowerBetter ? dlt < 0 : dlt > 0; const f = o.fmt || ((v) => n1(Math.round(v * 10) / 10));
  return `<div class="kpi"><span>${esc(label)}</span><b>${f(cur)}<small>${o.unit ? ' ' + esc(o.unit) : ''}</small></b><em class="${Math.abs(dlt) < (o.eps ?? 0.05 * Math.abs(avg)) ? '' : good ? 'up' : 'down'}">${dlt >= 0 ? '▲' : '▼'} Ø ${f(avg)}</em></div>`;
}
function chartCard(title, value, sub, body, extra = '') {
  return `<div class="card"><div class="row between"><div><h2 style="margin:0">${title}</h2>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>${value !== '' ? `<div class="cval">${value}</div>` : ''}</div>${body}${extra}</div>`;
}

// Prozent-Ring: p = 0–100
function ring(p, label = '', { size = 64, color = 'var(--accent)', sub = '', info = '' } = {}) {
  p = clamp(Math.round(+p || 0), 0, 100);
  if (info) return `<button class="ringbox ringbtn" data-act="ringInfo" data-k="${info}" aria-label="${esc(label)}: ${p} %, Details"><div class="pring" style="--p:${p};--s:${size}px;--c:${color}"><b>${p}<small>%</small></b></div>${label ? `<span>${esc(label)} <i>ⓘ</i></span>` : ''}${sub ? `<em>${esc(sub)}</em>` : ''}</button>`;
  return `<div class="ringbox"><div class="pring" style="--p:${p};--s:${size}px;--c:${color}"><b>${p}<small>%</small></b></div>${label ? `<span>${esc(label)}</span>` : ''}${sub ? `<em>${esc(sub)}</em>` : ''}</div>`;
}
// Eigenes Emblem (bewusst kein Marken-Logo): drei Ringe für Schwimmen, Rad, Laufen + 140.6
function emblem(size = 56) {
  return `<svg class="emblem" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="48" fill="#0b0b0c" stroke="#2a2a2e" stroke-width="2"/>
    <circle cx="50" cy="50" r="41" fill="none" stroke="#ff3b30" stroke-width="6" stroke-linecap="round" stroke-dasharray="220 258" transform="rotate(-90 50 50)"/>
    <circle cx="50" cy="50" r="33" fill="none" stroke="#ff9f0a" stroke-width="6" stroke-linecap="round" stroke-dasharray="160 207" transform="rotate(-90 50 50)"/>
    <circle cx="50" cy="50" r="25" fill="none" stroke="#f5f5f7" stroke-width="6" stroke-linecap="round" stroke-dasharray="105 157" transform="rotate(-90 50 50)"/>
    <text x="50" y="54" text-anchor="middle" font-size="10.5" font-weight="800" fill="#f5f5f7" font-family="-apple-system,Helvetica,Arial,sans-serif">140.6</text></svg>`;
}

const ICONS = {
  heute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  kalender: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  sport: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="15" cy="4.5" r="2"/><path d="M7 21l3-6 3 2v4M6 12l3-4 4 1 3 3 3 1M10 15l-1-4"/></svg>',
  essen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 3v8a2 2 0 002 2h0a2 2 0 002-2V3M7 13v8M16 21V3c-2 1-3 4-3 8h3"/></svg>',
  mehr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
};
const TABS = [['heute', 'Heute'], ['kalender', 'Kalender'], ['sport', 'Sport'], ['essen', 'Ernährung'], ['mehr', 'Mehr']];
const MORE = [
  ['ziele', '🎯', 'Ziele 2027'], ['wellbeing', '💚', 'Wellbeing'], ['habits', '🔁', 'Gewohnheiten'],
  ['arbeit', '🩺', 'Arbeit'], ['business', '🚀', 'Business'], ['news', '📰', 'News'],
  ['challenges', '🏆', 'Challenges'], ['verletzungen', '🩹', 'Verletzungen'], ['bericht', '📄', 'Bericht (PDF)'], ['einkauf', '🛒', 'Einkaufsliste'], ['einstellungen', '⚙️', 'Einstellungen'], ['datenschutz', '🔒', 'Datenschutz'],
];
const PARENT = { ziele: 'mehr', wellbeing: 'mehr', habits: 'mehr', arbeit: 'mehr', business: 'mehr', news: 'mehr', einkauf: 'essen', einstellungen: 'mehr', datenschutz: 'mehr', bericht: 'mehr', challenges: 'mehr', verletzungen: 'mehr', join: 'mehr' };

/* ---------- Gemeinsame Bausteine ---------- */
function taskItem(t, date) {
  const done = L.taskDone(t, date);
  const rec = { daily: 'täglich', weekdays: 'Mo–Fr', weekly: 'wöchentlich', monthly: 'monatlich' }[t.recur] || '';
  return `<li class="item ${done ? 'done' : ''}">
    <button class="check ${done ? 'on' : ''}" data-act="toggleTask" data-id="${t.id}" data-date="${date}" aria-label="Erledigt">${done ? '✓' : ''}</button>
    <div class="t" data-act="toggleTask" data-id="${t.id}" data-date="${date}"><div class="title">${esc(t.title)}</div>
    <div class="small muted">${esc(AREAS[t.area] || '')}${t.time ? ' · ' + esc(t.time) : ''}${rec ? ' · ↻ ' + rec : ''}${t.date !== date && t.recur === 'none' ? ' · <span class="pill bad">überfällig seit ' + fmtShort(t.date) + '</span>' : ''}</div></div><button class="ghost small" data-act="editTask" data-id="${t.id}" aria-label="Bearbeiten">✎</button></li>`;
}

function sessionBlock(date, s, i, withLog = true) {
  const log = S().trainingLog?.[date]?.[i] || {};
  const sp = L.SPORTS[s.sport] || L.SPORTS.mob;
  const canCheck = s.sport !== 'rest';
  return `<div class="session ${log.done ? 'done' : ''}">
    <div class="row">
      ${canCheck ? `<button class="check ${log.done ? 'on' : ''}" data-act="toggleSession" data-date="${date}" data-i="${i}" aria-label="Einheit erledigt">${log.done ? '✓' : ''}</button>` : ''}
      <div class="grow"><div class="title">${sp.icon} ${esc(s.title)}</div>
      <div class="small muted">${s.min ? s.min + ' min' : ''}${s.key ? ' · <span class="pill blue">Schlüsseleinheit</span>' : ''}${log.done && (log.rpe || log.min) ? ` · erledigt${log.min ? ' ' + log.min + ' min' : ''}${log.rpe ? ' · RPE ' + log.rpe : ''}` : ''}</div></div>
      ${withLog && canCheck ? `<button class="ghost small" data-act="logSession" data-date="${date}" data-i="${i}">Details</button>` : ''}
    </div>
    <div class="desc">${esc(s.desc)}</div></div>`;
}

function macroBars(t, s) {
  const row = (label, v, target, unit, cls) => `<div class="macro"><div class="row between"><span>${label}</span><span class="muted">${v} / ${target} ${unit}</span></div>${bar(pct(v, target), cls)}</div>`;
  return row('Kalorien', s.kcal, t.kcal, 'kcal', s.kcal > t.kcal * 1.1 ? 'warn' : '')
    + row('Protein', s.p, t.protein, 'g', 'good')
    + row('Kohlenhydrate', s.c, t.carbs, 'g', 'orange')
    + row('Fett', s.f, t.fat, 'g', 'warn')
    + row('Ballaststoffe', s.fib, t.fiber, 'g', 'good');
}

function shiftSelect(date, act = 'setShift') {
  const cur = S().shifts[date] || 'frei';
  return `<select data-change="${act}" data-date="${date}" aria-label="Dienst">${Object.entries(SHIFTS).map(([k, v]) => opt(k, v.label, cur)).join('')}</select>`;
}

function dayNav(kind, date) {
  return `<div class="row between" style="margin-bottom:8px">
    <button class="secondary small" data-act="dayNav" data-kind="${kind}" data-d="-1" aria-label="Vorheriger Tag">‹</button>
    <div class="center"><b>${fmtDate(date)}</b>${date === today() ? ' <span class="pill blue">heute</span>' : ''}</div>
    <button class="secondary small" data-act="dayNav" data-kind="${kind}" data-d="1" aria-label="Nächster Tag">›</button></div>
    ${date !== today() ? `<div class="center"><button class="ghost small" data-act="dayNav" data-kind="${kind}" data-d="0">Zu heute</button></div>` : ''}`;
}

function autoValue(kind) {
  const s = S();
  if (kind === 'trainingHours') return L.totalTrainingHours(s);
  if (kind === 'longevityDays') return Object.keys(s.longevity || {}).filter((d) => L.longevityScore(s, d) >= 80).length;
  if (kind === 'cmePoints') return (s.work?.cme || []).reduce((a, c) => a + (+c.points || 0), 0);
  if (kind === 'businessHours') return Math.round(Object.values(s.business.hours || {}).reduce((a, b) => a + (+b || 0), 0) * 10) / 10;
  return 0;
}
function goalsPct(s) { const gs = (s.goals || []).map((g) => L.goalProgress(goalWithAuto(g))); return { pct: gs.length ? Math.round(gs.reduce((a, b) => a + b, 0) / gs.length) : 0, n: gs.length, list: gs }; }
function goalWithAuto(g) { return { ...g, krs: (g.krs || []).map((k) => (k.auto ? { ...k, current: autoValue(k.auto) } : k)) }; }

/* ---------- Views ---------- */
const views = {};

views.heute = () => {
  const s = S(); const t = today(); const p = s.profile;
  const prog = L.dayProgress(s, t);
  const plan = L.planForDate(s, t);
  if (prog.pct === 100 && prog.total && ui.party !== t) { ui.party = t; setTimeout(confetti, 120); }
  const rd = L.readiness(s, t);
  const tasks = L.tasksForDate(s, t); const overdue = L.overdueTasks(s, t);
  const tg = L.nutritionTargets(s, t); const fs = L.sumFood(s.foodLog[t]);
  const recs = L.recommendations(s, t).slice(0, 4);
  const h = new Date().getHours();
  const greet = h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : 'Guten Abend';
  const dtr = L.daysBetween(t, p.raceDate);
  return `
  <div class="kicker">${fmtDate(t)}${plan.shift !== 'frei' ? ' · ' + esc(SHIFTS[plan.shift]?.label) : ''}</div>
  <h1>${greet}${p.name ? ', ' + esc(p.name) : ''}</h1>
  <div class="hero">
    <div class="row">
      ${emblem(64)}
      <div class="grow">
        <div class="kicker red">${esc(p.raceName || 'Wettkampf')}</div>
        ${L.isYmd(p.raceDate) && dtr >= 0 ? `<div class="countdown">${dtr === 0 ? 'RACE DAY' : dtr + '<small> Tage</small>'}</div>` : '<div class="countdown"><small>Datum in den Einstellungen</small></div>'}
        <div class="small muted">${esc(plan.phase.name)}</div>
      </div>
    </div>
    <div class="rings">
      ${(() => { const wk = L.weekTraining(s, t); const ns = L.nutritionScore(s, t); const gp = goalsPct(s);
        return ring(prog.pct, 'Heute', { size: 76, sub: `${prog.done}/${prog.total}`, info: 'heute' })
          + ring(wk.pct, 'Training Woche', { size: 76, color: 'var(--accent2)', sub: `${n1(Math.round(wk.done / 6) / 10)}/${n1(Math.round(wk.planned / 6) / 10)} h`, info: 'training' })
          + ring(ns.pct, 'Ernährung', { size: 76, color: 'var(--good)', sub: `${ns.kcal.toLocaleString('de-DE')} kcal`, info: 'essen' })
          + ring(gp.pct, 'Ziele 2027', { size: 76, color: '#f5f5f7', sub: `${gp.n} Ziele`, info: 'ziele' }); })()}
    </div>
    <div class="quote">„${esc(L.quoteOfDay(t))}“</div>
    <div class="small muted">Tipp auf einen Ring zeigt, was dahintersteckt und was bis 100 % fehlt.</div>
  </div>

  ${weatherCard(s, plan)}
  ${insightOfDay(s, t)}
  ${bedtimeCard(s, t, true)}
  ${challengeMini(s, t)}
  <div class="card"><div class="row between"><b>Dienst heute</b><div style="width:55%">${shiftSelect(t)}</div></div></div>

  <div class="card">
    <div class="row between"><h2>Erholung</h2><a class="small" href="#/wellbeing">${s.demoGarmin ? '⌚ Garmin · ' + esc(s.demoGarmin.lastSync) : 'Check-in'} →</a></div>
    ${rd ? `<div class="row">${ring(rd.score, '', { size: 64, color: rd.level === 'gruen' ? 'var(--good)' : rd.level === 'gelb' ? 'var(--warn)' : 'var(--bad)' })}<div class="grow"><span class="pill ${rd.level === 'gruen' ? 'good' : rd.level === 'gelb' ? 'warn' : 'bad'}">Readiness</span><div class="small">${esc(rd.text)}</div></div></div>`
      : `<p class="muted">Noch kein Check-in heute.</p><button class="block" data-act="go" data-to="wellbeing">Morgen-Check-in (30 Sek.)</button>`}
    ${rd ? healthTiles(s, t) : ''}
  </div>

  <div class="card">
    <div class="row between"><h2>Training</h2><a class="small" href="#/sport">Plan →</a></div>
    ${plan.note ? `<div class="banner">${esc(plan.note)}</div>` : ''}
    ${rd && rd.level === 'rot' && plan.sessions.some((x) => x.key) ? '<div class="banner warn">Readiness niedrig: Schlüsseleinheit heute nur locker oder verschieben.</div>' : ''}
    ${plan.sessions.map((x, i) => sessionBlock(t, x, i)).join('')}
  </div>

  <div class="card">
    <div class="row between"><h2>Aufgaben</h2><button class="ghost small" data-act="addTask" data-date="${t}">+ Neu</button></div>
    <ul class="list">${overdue.map((x) => taskItem(x, x.date)).join('')}${tasks.map((x) => taskItem(x, t)).join('') || (overdue.length ? '' : '<li class="muted">Keine Aufgaben für heute.</li>')}</ul>
    <form data-form="quickTask" class="row mt"><input name="title" placeholder="Schnell hinzufügen …" autocomplete="off" data-noautofocus="1"><button class="small" aria-label="Hinzufügen">+</button></form>
  </div>

  ${s.habits.length ? `<div class="card"><div class="row between"><h2>Gewohnheiten</h2><a class="small" href="#/habits">alle →</a></div>
    <ul class="list">${s.habits.map((hb) => { const d = (hb.doneDates || []).includes(t); return `<li class="item ${d ? 'done' : ''}"><button class="check ${d ? 'on' : ''}" data-act="toggleHabit" data-id="${hb.id}" data-date="${t}" aria-label="Erledigt">${d ? '✓' : ''}</button><div class="t" data-act="toggleHabit" data-id="${hb.id}" data-date="${t}"><div class="title">${esc(hb.name)}</div><div class="small muted">🔥 ${L.habitStreak(hb, t)} Tage</div></div></li>`; }).join('')}</ul></div>`
    : `<div class="card"><h2>Gewohnheiten</h2><p class="muted">Noch keine Gewohnheiten. Starte mit 1–2 kleinen.</p><button class="secondary block" data-act="go" data-to="habits">Gewohnheiten einrichten</button></div>`}

  <div class="card">
    <div class="row between"><h2>Ernährung</h2><a class="small" href="#/essen">Tagebuch →</a></div>
    ${macroBars(tg, fs)}
    <div class="row between small"><span>Longevity-Score heute</span><b>${L.longevityScore(s, t)} %</b></div>
    ${waterRow(s, t, tg)}
    <div class="btnrow"><button class="secondary" data-act="addFood">+ Essen</button><label class="btn secondary">📷 Foto<input type="file" accept="image/*" capture="environment" class="hidden" data-change="foodPhoto"></label></div>
  </div>

  <div class="card"><h2>Empfehlungen</h2>${recs.map((r) => `<div class="rec ${r.lvl}">${esc(r.txt)}</div>`).join('')}</div>

  <div class="card"><div class="row between"><h2>Ziele 2027</h2><a class="small" href="#/ziele">alle →</a></div>
    ${s.goals.length ? `<div class="rings goals">${s.goals.map((g) => ring(L.goalProgress(goalWithAuto(g)), g.title, { size: 64, color: 'var(--good)' })).join('')}</div>` : '<p class="muted">Noch keine Ziele.</p>'}
  </div>`;
};

views.kalender = () => {
  const s = S(); const t = today();
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = `${ui.calMonth}-01`;
  const start = addDays(first, -weekday(first));
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    if (i >= 35 && d.slice(0, 7) !== ui.calMonth) break;
    const sh = s.shifts[d]; const shi = sh && SHIFTS[sh]?.short ? `<span class="sh" style="background:${SHIFTS[sh].color}">${SHIFTS[sh].short}</span>` : '';
    const tc = L.tasksForDate(s, d); const open = tc.filter((x) => !L.taskDone(x, d)).length;
    const tm = L.trainingMinutes(s, d);
    cells += `<button class="${d.slice(0, 7) !== ui.calMonth ? 'other' : ''} ${d === t ? 'today' : ''} ${d === ui.selDate ? 'sel' : ''}" data-act="calSel" data-date="${d}">
      <span>${+d.slice(8)}</span><span class="dots">${shi}${tm >= 30 ? '<i class="dot t"></i>' : ''}${open ? '<i class="dot"></i>' : ''}</span></button>`;
  }
  const d = ui.selDate; const plan = L.planForDate(s, d);
  const tasks = L.tasksForDate(s, d);
  return `<h1>Kalender</h1>
  <div class="card">
    <div class="row between"><button class="secondary small" data-act="calMonth" data-d="-1" aria-label="Vormonat">‹</button><b>${MONTHS[m - 1]} ${y}</b><button class="secondary small" data-act="calMonth" data-d="1" aria-label="Nächster Monat">›</button></div>
    <div class="cal mt">${WD.map((w) => `<div class="h">${w}</div>`).join('')}${cells}</div>
    <div class="small muted mt"><i class="dot t"></i> Training · <i class="dot"></i> offene Aufgaben · farbig = Dienst</div>
  </div>
  <div class="card">
    <h2>${fmtDate(d)}</h2>
    <label>Dienst</label>${shiftSelect(d)}
    <h3>Training <span class="pill">${esc(plan.phase.name)}</span></h3>
    ${plan.note ? `<div class="banner">${esc(plan.note)}</div>` : ''}
    ${plan.sessions.map((x, i) => sessionBlock(d, x, i)).join('')}
    <div class="row between"><h3>Aufgaben</h3><button class="ghost small" data-act="addTask" data-date="${d}">+ Aufgabe</button></div>
    <ul class="list">${tasks.map((x) => taskItem(x, d)).join('') || '<li class="muted">Keine Aufgaben.</li>'}</ul>
    <div class="row between mt small"><span>Ernährung</span><span class="muted">${L.sumFood(s.foodLog[d]).kcal} / ${L.nutritionTargets(s, d).kcal} kcal</span></div>
  </div>`;
};

views.sport = () => {
  const seg = ui.sportSeg;
  return `<h1>Sport · Ironman</h1>
  <div class="seg">${[['plan', 'Plan'], ['woche', 'Woche'], ['tools', 'Tools'], ['stats', 'Statistik']].map(([k, l]) => `<button class="${seg === k ? 'on' : ''}" data-act="seg" data-k="sportSeg" data-v="${k}">${l}</button>`).join('')}</div>
  ${({ plan: sportPlan, woche: sportWeek, tools: sportTools, stats: sportStats })[seg]()}`;
};

const ALARM_SHORTCUT = 'IronLife Wecker';
function alarmUrl(time) { return `shortcuts://run-shortcut?name=${encodeURIComponent(ALARM_SHORTCUT)}&input=text&text=${encodeURIComponent(time)}`; }
function bedtimeCard(s, t, compact = false) {
  const b = L.bedtimeAdvice(s, t); if (!b) return '';
  const big = b.mode === 'night' ? `${b.nap}` : b.bed;
  const lbl = b.mode === 'night' ? 'Vorschlaf morgen' : b.mode === 'postNight' ? 'Schlafen bis' : b.mode === 'onCall' ? 'Heute im Dienst' : 'Heute ins Bett';
  return `<div class="card bed"><div class="row between"><h2 style="margin:0">🌙 Schlafenszeit</h2><span class="small muted">${b.mode === 'free' ? 'morgen frei' : b.mode === 'work' ? 'morgen Dienst' : ''}</span></div>
    <div class="bedrow"><div><div class="kicker">${lbl}</div><div class="bedbig">${b.mode === 'postNight' ? b.wake : b.mode === 'onCall' ? '🏥' : big}</div></div>
      ${b.mode === 'work' || b.mode === 'free' ? `<div class="bedside"><div>⏰ Wecker <b>${b.wake}</b></div>${b.shiftStart ? `<div>🏥 Dienst <b>${b.shiftStart}</b></div>` : ''}<div>💤 Schlafziel <b>${Math.floor(b.need / 60)}:${String(b.need % 60).padStart(2, '0')} h</b></div></div>` : ''}</div>
    ${/^\d{2}:\d{2}$/.test(b.wake || '') ? `<div class="btnrow"><a class="btn grow" href="${alarmUrl(b.wake)}">⏰ Wecker ${b.wake} stellen</a><button class="ghost small" data-act="alarmHelp">Einrichten</button></div>` : ''}
    ${b.mode === 'work' || b.mode === 'free' ? '' : `<p class="small">${esc(b.text)}</p>`}
    ${!compact && b.windDown ? `<p class="small">📵 Ab <b>${b.windDown}</b> runterfahren: Bildschirm aus, Licht dimmen, kein Koffein mehr nach 14 Uhr.</p>` : ''}
    ${!compact && b.reasons.length ? `<details class="small"><summary>Warum diese Zeit?</summary><ul>${b.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}<li>8 h Grundbedarf + 15 min zum Einschlafen</li></ul></details>` : ''}
    ${compact ? '' : '<p class="small muted">Dienstzeiten änderst du unter Einstellungen → Dienstzeiten.</p>'}</div>`;
}

function feelCard(s, d) {
  const adj = s.trainingAdjust?.[d]; const w = s.wellbeing?.[d] || {}; const rd = L.readiness(s, d);
  const v = { stress: adj?.stress ?? (w.stress ? w.stress * 2 : 5), energy: adj?.energy ?? (w.energy ? w.energy * 2 : 6), soreness: adj?.soreness ?? (w.soreness ? w.soreness * 2 : 4), fatigue: adj?.fatigue ?? (w.fatigue ? w.fatigue * 2 : (w.energy ? 12 - w.energy * 2 : 4)) };
  const sug = L.feelSuggestion(v, rd?.score);
  const idx = (f) => Math.max(0, L.ADJUST_STEPS.findIndex(([x]) => Math.abs(x - f) < 0.001));
  const cur = adj ? idx(+adj.factor) : idx(sug.factor);
  const sl = (k, label, lo, hi) => `<div class="wi"><div class="row between"><label for="fe-${k}">${label}</label><b id="fe-${k}-v">${v[k]}/10</b></div><input type="range" id="fe-${k}" min="1" max="10" step="1" value="${v[k]}" data-input="feel"><div class="row between small muted"><span>${lo}</span><span>${hi}</span></div></div>`;
  return `<div class="card feel"><div class="row between"><h2 style="margin:0">Wie fühlst du dich?</h2><span class="small muted">${d === today() ? 'heute' : fmtShort(d)}</span></div>
    ${sl('stress', '😤 Stress', 'entspannt', 'sehr hoch')}${sl('energy', '⚡ Energie', 'leer', 'voller Energie')}${sl('soreness', '🦵 Muskelkater', 'keiner', 'stark')}${sl('fatigue', '😴 Müdigkeit', 'hellwach', 'sehr müde')}
    <div class="feelsug" id="fe-sug"><b>Empfehlung: ${esc(L.ADJUST_STEPS[idx(sug.factor)][1])}</b><div class="small">${esc(sug.text)}</div>${rd ? `<div class="small muted">inkl. Readiness ${rd.score}</div>` : ''}</div>
    <div class="wi"><div class="row between"><label for="fe-level">🎚️ Trainingsniveau</label><b id="fe-level-v">${esc(L.ADJUST_STEPS[cur][1])}${L.ADJUST_STEPS[cur][0] > 0 ? ' · ' + Math.round(L.ADJUST_STEPS[cur][0] * 100) + ' %' : ''}</b></div>
      <input type="range" id="fe-level" min="0" max="${L.ADJUST_STEPS.length - 1}" step="1" value="${cur}" data-input="feelLevel"><div class="row between small muted"><span>Ruhetag</span><span>Wie geplant</span><span>Mehr</span></div></div>
    <div class="btnrow"><button class="secondary" data-act="feelSuggest">Empfehlung übernehmen</button><button data-act="feelSave" data-date="${d}">Plan anpassen</button></div>
    ${adj ? `<button class="ghost small" data-act="feelReset" data-date="${d}">↺ Originalplan wiederherstellen</button>` : ''}</div>`;
}

function sportPlan() {
  const s = S(); const d = ui.sportDate; const plan = L.planForDate(s, d); const rd = L.readiness(s, d);
  const swapped = s.trainingSwaps?.[d];
  const wk = L.weekTraining(s, d); const c4 = L.trainingCompliance(s, today(), 28);
  return `<div class="card"><div class="rings">${ring(wk.pct, 'Diese Woche', { size: 80, sub: `${Math.round(wk.done / 6) / 10} / ${Math.round(wk.planned / 6) / 10} h` })}${ring(c4.pct, 'Letzte 4 Wochen', { size: 80, color: 'var(--accent2)' })}${ring(L.seasonProgress(s, today()), 'Saison', { size: 80, color: '#f5f5f7' })}</div></div>
  ${injuryMini(s, d)}
  ${feelCard(s, d)}
  <div class="card">${dayNav('sport', d)}
    <div class="row wrap"><span class="pill blue">${esc(plan.phase.name)}</span>${plan.adjusted !== undefined ? `<span class="pill ${plan.adjusted < 1 ? 'warn' : 'good'}">Niveau ${plan.adjusted <= 0 ? 'Ruhetag' : Math.round(plan.adjusted * 100) + ' %'}</span>` : ''}${plan.phase.wk ? `<span class="pill">noch ${plan.phase.wk} ${plan.phase.wk === 1 ? 'Woche' : 'Wochen'}</span>` : ''}${plan.shift !== 'frei' ? `<span class="pill warn">${esc(SHIFTS[plan.shift]?.label)}</span>` : ''}${swapped ? `<span class="pill">getauscht mit ${fmtShort(swapped)}</span>` : ''}</div>
    ${plan.note ? `<div class="banner">${esc(plan.note)}</div>` : ''}
    ${rd ? `<div class="banner ${rd.level === 'rot' ? 'warn' : ''}">Readiness ${rd.score}: ${esc(rd.text)}</div>` : ''}
    ${plan.sessions.map((x, i) => sessionBlock(d, x, i)).join('')}
    <div class="btnrow"><button class="secondary" data-act="swapSheet" data-date="${d}">⇄ Tag tauschen</button><label class="grow"></label></div>
    <p class="small muted">Dienst eintragen passt den Plan automatisch an. Mit „Tag tauschen“ verschiebst du z. B. die lange Radeinheit auf deinen freien Tag.</p>
  </div>
  <div class="card"><h2>Grundprinzipien</h2>
    <ul class="small">
      <li>~80 % locker (Z1–2), ~20 % intensiv. Lockere Einheiten wirklich locker.</li>
      <li>Schlüsseleinheiten: lange Radeinheit, langer Lauf, ein Intervalltag. Lieber andere Einheiten streichen als diese.</li>
      <li>Jede 4. Woche Entlastung (–35 %). Krank = kein Training (Halsregel: unter dem Hals → Pause).</li>
      <li>Training während langer Einheiten = Ernährungstraining: 60–90 g KH/h üben.</li>
      <li>Kraft 1–2×/Woche reduziert Verletzungsrisiko – gerade bei wenig Zeit.</li>
    </ul></div>`;
}

function sportWeek() {
  const s = S(); const ws = L.weekStart(ui.sportDate); let tot = 0, done = 0;
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i); const plan = L.planForDate(s, d); const log = s.trainingLog[d] || {};
    const mins = plan.sessions.filter((x) => x.sport !== 'rest').reduce((a, x) => a + x.min, 0); tot += mins;
    plan.sessions.forEach((x, j) => { if (log[j]?.done) done += +log[j].min || x.min; });
    rows.push(`<li class="item" data-act="gotoSportDay" data-date="${d}"><div class="t"><div class="title">${WD_LONG[i]} ${fmtShort(d)} ${s.shifts[d] && s.shifts[d] !== 'frei' ? `<span class="pill warn">${esc(SHIFTS[s.shifts[d]]?.label)}</span>` : ''}</div>
      <div class="small muted">${plan.sessions.map((x, j) => `${log[j]?.done ? '✅' : L.SPORTS[x.sport]?.icon || ''} ${esc(x.title)}${x.min ? ' ' + x.min + '′' : ''}`).join(' · ')}</div></div><span class="muted">›</span></li>`);
  }
  return `<div class="card"><div class="row between"><button class="secondary small" data-act="dayNav" data-kind="sport" data-d="-7" aria-label="Vorwoche">‹</button><b>Woche ab ${fmtShort(ws)}</b><button class="secondary small" data-act="dayNav" data-kind="sport" data-d="7" aria-label="Nächste Woche">›</button></div>
    <div class="row between mt"><span>Geplant: <b>${Math.floor(tot / 60)} h ${tot % 60} min</b></span><span>Erledigt: <b>${Math.floor(done / 60)} h ${done % 60} min</b></span></div>${bar(pct(done, tot), 'good')}
    <ul class="list mt">${rows.join('')}</ul></div>`;
}

function sportTools() {
  const s = S(); const p = s.profile; const z = L.hrZones(p);
  const f = ui.fuel || (ui.fuel = { bike: 6, run: 4.5 });
  const rf = L.raceFueling(p.weightKg, +f.bike, +f.run);
  const st = ui.split || (ui.split = { swim: '2:00', bike: 30, run: '6:00', t: 12 });
  const pace = (str) => { const m = String(str).match(/^(\d+):(\d{1,2})$/); return m ? +m[1] + +m[2] / 60 : (+String(str).replace(',', '.') || 0); };
  const swimMin = pace(st.swim) * 38; const bikeMin = (+st.bike > 0 ? 180 / +st.bike : 0) * 60; const runMin = pace(st.run) * 42.195; const totMin = swimMin + bikeMin + runMin + (+st.t || 0);
  const hm = (m) => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')} h`;
  return `<div class="card"><h2>Herzfrequenz-Zonen</h2><p class="small muted">Karvonen-Methode aus Max-Puls ${esc(p.maxHr)} und Ruhepuls ${esc(p.restHr)} (in den Einstellungen anpassbar). Ein Laktat-/Leistungstest ist genauer.</p>
    <table class="zones">${z.map(([n, a, b]) => `<tr><td>${n}</td><td style="text-align:right"><b>${a}–${b}</b> bpm</td></tr>`).join('')}</table></div>
  <div class="card"><h2>Zielzeit-Rechner</h2>
    <form data-form="split" class="grid2">
      <div><label>Schwimmen min/100 m</label><input name="swim" value="${esc(st.swim)}" inputmode="decimal"></div>
      <div><label>Rad km/h</label><input name="bike" value="${esc(st.bike)}" inputmode="decimal"></div>
      <div><label>Laufen min/km</label><input name="run" value="${esc(st.run)}" inputmode="decimal"></div>
      <div><label>Wechsel gesamt (min)</label><input name="t" value="${esc(st.t)}" inputmode="numeric"></div>
      <button class="secondary" style="grid-column:1/-1">Berechnen</button></form>
    <div class="kv mt"><span>Schwimmen 3,8 km</span><b>${hm(swimMin)}</b><span>Rad 180 km</span><b>${hm(bikeMin)}</b><span>Laufen 42,2 km</span><b>${hm(runMin)}</b><span>Gesamt</span><b>${hm(totMin)}</b></div>
    <p class="small muted">Zielschluss bei IRONMAN-Rennen ist üblicherweise nach 17 Stunden.</p></div>
  <div class="card"><h2>Renn-Verpflegung</h2>
    <form data-form="fuel" class="grid2"><div><label>Erwartete Radzeit (h)</label><input name="bike" value="${esc(f.bike)}" inputmode="decimal"></div><div><label>Erwartete Laufzeit (h)</label><input name="run" value="${esc(f.run)}" inputmode="decimal"></div><button class="secondary" style="grid-column:1/-1">Berechnen</button></form>
    <div class="kv mt">
      <span>Rad: Kohlenhydrate</span><b>${rf.bike.carbs} g (${rf.carbsH} g/h)</b>
      <span>Rad: Flüssigkeit</span><b>≈ ${n1(rf.bike.fluid * 1)} l (0,5–1 l/h nach Hitze)</b>
      <span>Rad: Natrium</span><b>≈ ${rf.bike.sodium} mg</b>
      <span>Lauf: Kohlenhydrate</span><b>${rf.run.carbs} g (60 g/h)</b>
      <span>Carb-Loading (2 Tage vorher)</span><b>${rf.carbLoad[0]}–${rf.carbLoad[1]} g KH/Tag</b>
      <span>Frühstück (3 h vor Start)</span><b>≈ ${rf.breakfast} g KH</b>
    </div>
    <p class="small muted">Richtwerte – im Training ausprobieren („Nothing new on race day“). Natriumbedarf individuell (Schweißtest).</p></div>
  <div class="card"><h2>Klagenfurt-Spezifisch</h2><ul class="small">
    <li>Schwimmen im Wörthersee – Freiwasser mit Neo regelmäßig ab dem Frühjahr üben, Orientierung (Sighting) trainieren.</li>
    <li>Radstrecke ist hügelig: Anstiege im Sitzen mit gleichmäßiger Leistung üben, Abfahrten sicher fahren.</li>
    <li>Rennen im Frühsommer: Hitzeakklimatisation 2–3 Wochen vorher (z. B. Sauna nach dem Training, Mittagshitze-Einheiten kurz & locker).</li>
    <li>Aktuelles Datum und Details immer auf der offiziellen Veranstaltungsseite prüfen.</li></ul></div>`;
}

function sportStats() {
  const s = S(); const t = today();
  const c = L.trainingCompliance(s, t, 28);
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const ws = addDays(L.weekStart(t), -7 * w); let pl = 0, dn = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i); const plan = L.planForDate(s, d).sessions; const log = s.trainingLog[d] || {};
      plan.forEach((x, j) => { if (!['rest', 'mob'].includes(x.sport)) pl += x.min; if (log[j]?.done) dn += +log[j].min || x.min; });
    }
    weeks.push({ ws, pl, dn });
  }
  const mx = Math.max(60, ...weeks.map((w) => Math.max(w.pl, w.dn)));
  const ls = L.loadSeries(s, t, 90); const lsd = ls.map((x) => x.d); const now = ls[ls.length - 1];
  const vb = L.volumeBySport(s, t, 12); const tot = vb.reduce((a, w) => ({ swim: a.swim + w.swim, bike: a.bike + w.bike, run: a.run + w.run, strength: a.strength + w.strength }), { swim: 0, bike: 0, run: 0, strength: 0 });
  const form = now.tsb > 5 ? ['Frisch', 'good'] : now.tsb >= -10 ? ['Ausgeglichen', 'good'] : now.tsb >= -25 ? ['Produktiver Aufbau', 'warn'] : ['Überlastungsrisiko', 'bad'];
  return `<div class="card"><div class="rings">${ring(c.pct, '4 Wochen', { size: 80, sub: `${Math.round(c.done / 60)} / ${Math.round(c.planned / 60)} h` })}${ring(L.seasonProgress(s, t), 'Saison', { size: 80, color: '#f5f5f7' })}${ring(Math.min(100, Math.round((now.ctl / 60) * 100)), 'Fitness', { size: 80, color: 'var(--accent2)', sub: `CTL ${Math.round(now.ctl)}` })}</div></div>
  ${whatIfCard(s)}
  ${L.currentVo2(s) ? performanceCard(s, true) : '<div class="card"><h2>Rennzeit-Prognosen</h2><p class="small muted">Trag deine VO2max (Garmin) im Check-in oder im Profil ein, dazu FTP und Schwimm-CSS – dann rechnet die App 5 km bis Ironman hoch.</p></div>'}
  ${chartCard('Fitness · Ermüdung · Form', `<span class="pill ${form[1]}">${form[0]}</span>`, `Fitness ${Math.round(now.ctl)} · Ermüdung ${Math.round(now.atl)} · Form ${now.tsb > 0 ? '+' : ''}${Math.round(now.tsb)}`, chart(lsd, [{ v: ls.map((x) => x.ctl), color: '#ff9f0a', fill: true }, { v: ls.map((x) => x.atl), color: '#ff375f', w: 1.6 }, { v: ls.map((x) => x.tsb), color: '#64d2ff', dash: true, w: 1.6 }], { h: 160 }), legend([['#ff9f0a', 'Fitness (42 T.)'], ['#ff375f', 'Ermüdung (7 T.)'], ['#64d2ff', 'Form']]) + '<p class="small muted">Belastung = Minuten × Anstrengung (RPE). Form über +5 = frisch, −10 bis +5 = ausgeglichen, −10 bis −25 = produktiver Aufbau, unter −25 = Pause einplanen. Zum Rennen hin soll die Form positiv werden.</p>')}
  ${chartCard('Tägliche Belastung', '', '90 Tage', chart(lsd, ls.map((x) => x.load || null), { type: 'bar', color: '#ff3b30', h: 110, min: 0 }))}
  ${chartCard('Umfang nach Sportart', `${n1(Math.round((tot.swim + tot.bike + tot.run + tot.strength) * 10) / 10)}<small> h</small>`, 'letzte 12 Wochen, Stunden pro Woche', stackChart(vb.map((w) => fmtShort(w.ws).slice(0, 6)), vb.map((w) => [w.swim, w.bike, w.run, w.strength]), ['#64d2ff', '#ff9f0a', '#ff3b30', '#8e8e93']), legend([['#64d2ff', 'Schwimmen ' + n1(Math.round(tot.swim)) + ' h'], ['#ff9f0a', 'Rad ' + n1(Math.round(tot.bike)) + ' h'], ['#ff3b30', 'Laufen ' + n1(Math.round(tot.run)) + ' h'], ['#8e8e93', 'Kraft ' + n1(Math.round(tot.strength)) + ' h']]))}
  <div class="card"><h2>Geplant vs. erledigt</h2><div class="weekbars">${weeks.map((w) => `<div><i style="height:${Math.round((w.dn / mx) * 70)}px"></i><span>${n1(w.dn / 60)}</span><span>${fmtShort(w.ws).slice(0, 5)}</span></div>`).join('')}</div><p class="small muted">Erledigte Stunden pro Woche (Montag = Datum).</p></div>
  <div class="card"><div class="kv"><span>Trainingsstunden gesamt (erfasst)</span><b>${n1(L.totalTrainingHours(s))} h</b><span>Saison-Fortschritt bis Rennen</span><b>${L.seasonProgress(s, t)} %</b></div>${bar(L.seasonProgress(s, t))}</div>`;
}

views.essen = () => {
  const seg = ui.foodSeg;
  return `<h1>Ernährung</h1>
  <div class="seg">${[['tagebuch', 'Tagebuch'], ['planer', 'Essensplan'], ['longevity', 'Longevity']].map(([k, l]) => `<button class="${seg === k ? 'on' : ''}" data-act="seg" data-k="foodSeg" data-v="${k}">${l}</button>`).join('')}<button data-act="go" data-to="einkauf">🛒 Einkauf</button></div>
  ${({ tagebuch: foodDiary, planer: foodPlanner, longevity: foodLongevity })[seg]()}`;
};

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { toast('🎉 Alles erledigt – starker Tag!'); return; }
  const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  const cols = ['#ff3b30', '#ff9f0a', '#30d158', '#0a84ff', '#ffd60a', '#bf5af2', '#f5f5f7'];
  box.innerHTML = Array.from({ length: 70 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-delay:${Math.random() * 0.5}s;animation-duration:${1.6 + Math.random() * 1.4}s;transform:rotate(${Math.random() * 360}deg)"></i>`).join('');
  document.body.appendChild(box); setTimeout(() => box.remove(), 3600);
  toast('🎉 Alles erledigt – starker Tag!', 3000);
}

function waterRow(s, t, tg) {
  const n = Math.max(6, Math.min(16, Math.round((tg.water || 2.5) / 0.25))); const have = s.water?.[t] || 0;
  const wp = pct(have * 0.25, tg.water || 2.5);
  return `<div class="water"><div class="row">${ring(wp, '', { size: 58, color: '#32ade6' })}<div class="grow"><div class="row between"><b>💧 Trinkwasser</b><b>${n1(have * 0.25)} / ${n1(tg.water)} l</b></div>
    <div class="small muted">${wp >= 100 ? 'Ziel erreicht – stark! 🎉' : `noch ${n1(Math.max(0, Math.round((tg.water - have * 0.25) * 10) / 10))} l · Ziel passt sich deinem Training an`}</div>
    <div class="row wrap mt"><button class="secondary small" data-act="waterAdd" data-n="1">+ 250 ml</button><button class="secondary small" data-act="waterAdd" data-n="2">+ 0,5 l</button><button class="ghost small" data-act="waterAdd" data-n="-1" aria-label="ein Glas weniger">−</button></div></div></div>
    <div class="glasses">${Array.from({ length: n }, (_, i) => `<button class="glass ${i < have ? 'on' : ''}" data-act="water" data-n="${i + 1}" aria-label="${i + 1} Gläser"></button>`).join('')}</div></div>`;
}

function prefsCard(s) {
  const p = s.profile; const likes = L.prefList(p.likes), no = L.prefList(p.exclude);
  const has = (x) => [...likes, ...no].some((y) => y.toLowerCase() === x.toLowerCase());
  const chips = (arr, kind) => arr.map((x) => `<span class="chip ${kind}">${esc(x)}<button data-act="prefDel" data-kind="${kind}" data-v="${esc(x)}" aria-label="${esc(x)} entfernen">✕</button></span>`).join('') || '<span class="small muted">noch nichts</span>';
  return `<div class="card prefs"><h2>Mein Geschmack</h2><p class="small muted">Die App merkt sich das: Lieblingszutaten kommen öfter in deine Vorschläge, „Mag ich nicht“ und Allergien fliegen komplett raus.</p>
    <h3>❤️ Mag ich</h3><div class="chips">${chips(likes, 'like')}</div>
    <h3>🚫 Mag ich nicht / Allergie</h3><div class="chips">${chips(no, 'nope')}</div>
    <form data-form="pref" class="row mt"><input name="v" placeholder="Lebensmittel eintippen …" class="grow" data-noautofocus="1" maxlength="40"><button class="small" name="kind" value="like" aria-label="Mag ich">❤️</button><button class="small secondary" name="kind" value="nope" aria-label="Mag ich nicht">🚫</button></form>
    <details class="mt" ${ui.prefsOpen ? 'open' : ''}><summary class="small">Schnellauswahl (antippen: 1× ❤️, 2× 🚫, 3× weg)</summary><div class="chips mt">${FOOD_CHIPS.map((x) => `<button class="chip pick ${likes.some((y) => y.toLowerCase() === x.toLowerCase()) ? 'like' : no.some((y) => y.toLowerCase() === x.toLowerCase()) ? 'nope' : ''}" data-act="prefCycle" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div></details></div>`;
}

function foodTrends(s) {
  const t = today(); const dates = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const rows = dates.map((d) => { const e = s.foodLog[d] || []; return e.length ? { ...L.sumFood(e), tg: L.nutritionTargets(s, d) } : null; });
  const done = rows.slice(0, 13).filter(Boolean); if (done.length < 3) return '';
  const av = (f) => Math.round(done.reduce((a, r) => a + r[f], 0) / done.length);
  const hit = done.filter((r) => r.p >= r.tg.protein * 0.9).length;
  const mac = { p: av('p') * 4, c: av('c') * 4, f: av('f') * 9 }; const sum = mac.p + mac.c + mac.f || 1;
  return chartCard('Kalorien · 14 Tage', `${av('kcal').toLocaleString('de-DE')}<small> kcal Ø</small>`, `Ziel an Trainingstagen höher · heute läuft noch`, chart(dates, rows.map((r) => (r ? r.kcal : null)), { type: 'bar', color: '#ff3b30', target: L.nutritionTargets(s, t).kcal, colorFn: (v) => '#ff3b30' }) + legend([['#ff3b30', 'gegessen'], ['#f5f5f7', 'Ziel heute']]))
  + chartCard('Protein · 14 Tage', `${av('p')}<small> g Ø</small>`, `Ziel an ${hit} von ${done.length} Tagen erreicht (≥ 90 %)`, chart(dates, rows.map((r) => (r ? r.p : null)), { type: 'bar', target: L.nutritionTargets(s, t).protein, colorFn: (v) => (v >= L.nutritionTargets(s, t).protein * 0.9 ? '#30d158' : '#2c6e3f') }))
  + `<div class="card"><h2>Makro-Verteilung Ø</h2><div class="macrobar"><i style="width:${(mac.c / sum) * 100}%;background:#ff9f0a"></i><i style="width:${(mac.p / sum) * 100}%;background:#30d158"></i><i style="width:${(mac.f / sum) * 100}%;background:#ffd60a"></i></div>
    ${legend([['#ff9f0a', `Kohlenhydrate ${Math.round((mac.c / sum) * 100)} %`], ['#30d158', `Protein ${Math.round((mac.p / sum) * 100)} %`], ['#ffd60a', `Fett ${Math.round((mac.f / sum) * 100)} %`]])}
    <p class="small muted">Für Langdistanz-Training sind ~50–60 % Kohlenhydrate, 20–25 % Protein und 20–30 % Fett ein guter Rahmen.</p></div>`;
}

function foodDiary() {
  const s = S(); const d = ui.foodDate; const tg = L.nutritionTargets(s, d); const entries = s.foodLog[d] || []; const fs = L.sumFood(entries);
  const planDay = s.mealPlan?.days?.find((x) => x.date === d);
  return `<div class="card">${dayNav('food', d)}
    <div class="rings">${ring(pct(fs.kcal, tg.kcal), 'Kalorien', { size: 72, sub: fs.kcal + ' kcal' })}${ring(pct(fs.p, tg.protein), 'Protein', { size: 72, color: 'var(--good)', sub: fs.p + ' g' })}${ring(pct(fs.c, tg.carbs), 'Kohlenhydr.', { size: 72, color: 'var(--accent2)', sub: fs.c + ' g' })}${ring(L.longevityScore(s, d), 'Longevity', { size: 72, color: '#64d2ff' })}${ring(pct((s.water?.[d] || 0) * 0.25, tg.water), 'Wasser', { size: 72, color: '#32ade6', sub: n1((s.water?.[d] || 0) * 0.25) + ' l' })}</div>${d === today() ? waterRow(s, d, tg) : ''}
    <div class="small muted">Ziel heute: ${tg.kcal} kcal · ${tg.carbsPerKg} g KH/kg · Training ${tg.trainMin} min · Wasser ≈ ${n1(tg.water)} l</div>
    ${macroBars(tg, fs)}</div>
  <div class="card"><div class="row between"><h2>Mahlzeiten</h2></div>
    <ul class="list">${entries.map((e, i) => `<li class="item"><div class="t"><div class="title">${esc(e.name)}</div><div class="small muted">${e.grams ? esc(e.grams) + ' g · ' : ''}${e.kcal} kcal · P ${e.p} · KH ${e.c} · F ${e.f}${e.src === 'ki' ? ' · <span class="pill blue">KI</span>' : ''}</div></div><button class="ghost small" data-act="delFood" data-i="${i}" aria-label="Löschen">✕</button></li>`).join('') || '<li class="muted">Noch nichts erfasst.</li>'}</ul>
    <div class="btnrow"><button data-act="addFood">+ Lebensmittel</button>
    <label class="btn secondary">📷 Foto (KI)<input type="file" accept="image/*" capture="environment" class="hidden" data-change="foodPhoto"></label>
    <button class="secondary" data-act="manualFood">✎ Manuell</button></div>
    ${ui.busy.photo ? '<p class="muted">KI analysiert dein Foto …</p>' : ''}
  </div>
  ${planDay ? `<div class="card"><h2>Aus deinem Essensplan</h2><ul class="list">${planDay.meals.map((id) => { const r = L.findRecipe(s, id); if (!r) return ''; const m = L.recipeMacros(r); return `<li class="item"><div class="t" data-act="showRecipe" data-id="${esc(id)}"><div class="title">${esc(r.name)}</div><div class="small muted">${m.kcal} kcal · P ${m.p} g</div></div><button class="small secondary" data-act="eatRecipe" data-id="${esc(id)}">gegessen</button></li>`; }).join('')}</ul></div>` : ''}
  ${foodTrends(s)}
  <p class="small muted center">Nährwerte sind Richtwerte. KI-Schätzungen aus Fotos können um 20–30 % abweichen.</p>`;
}

const ART_COLORS = { fr: ['#3a2a5e', '#8b5cf6'], mi: ['#123524', '#22c55e'], ab: ['#4a1a14', '#f97316'], sn: ['#1a2f3f', '#14b8a6'] };
function cravingsCard(s) {
  const items = L.activeCravings(s); const miss = L.unmatchedCravings(s);
  const sugg = ['Curry', 'Pasta', 'Lachs', 'Bowl', 'Hähnchen', 'Linsen', 'Eier', 'Scharf', 'Süßkartoffel', 'Salat'].filter((x) => !items.some((y) => y.toLowerCase() === x.toLowerCase()));
  return `<div class="card crave"><h2>😋 Worauf hast du diese Woche Lust?</h2><p class="small muted">Zutat oder Gericht – kommt garantiert in deinen Plan, wenn es ein passendes Rezept gibt. Gilt bis Sonntag.</p>
    <form data-form="crave" class="row"><input name="c" maxlength="30" placeholder="z. B. Curry, Lachs, Nudeln …" class="grow" data-noautofocus="1"><button class="small">+</button></form>
    ${items.length ? `<div class="chips mt">${items.map((x) => `<span class="chip like">${esc(x)}<button data-act="craveDel" data-v="${esc(x)}" aria-label="${esc(x)} entfernen">✕</button></span>`).join('')}</div>` : ''}
    <div class="chips mt">${sugg.slice(0, 7).map((x) => `<button class="chip pick" data-act="craveAdd" data-v="${esc(x)}">+ ${esc(x)}</button>`).join('')}</div>
    ${miss.map((x) => `<div class="banner mt">Für „${esc(x)}“ habe ich noch kein Rezept. <button class="small secondary" data-act="craveAi" data-v="${esc(x)}" ${ui.busy.recipe ? 'disabled' : ''}>✨ KI-Rezept erstellen</button></div>`).join('')}</div>`;
}

function foodPlanner() {
  const s = S(); const p = s.profile; const draft = ui.mealDraft;
  const planCard = (days, isDraft) => days.map((day, di) => {
    const tot = day.meals.reduce((a, id) => { const r = L.findRecipe(s, id); const m = r ? L.recipeMacros(r) : { kcal: 0, p: 0 }; a.kcal += m.kcal; a.p += m.p; return a; }, { kcal: 0, p: 0 });
    return `<div class="card"><div class="row between"><b>${fmtDate(day.date)}</b>${day.highDay ? '<span class="pill warn">Trainingstag: mehr KH</span>' : ''}</div>
      <ul class="list">${day.meals.map((id, mi) => { const r = L.findRecipe(s, id); if (!r) return ''; const m = L.recipeMacros(r); const cm = L.cravingMatch(r, L.activeCravings(s)); return `<li class="item"><div class="t" data-act="showRecipe" data-id="${esc(id)}"><div class="title">${L.likedRecipe(s, r) ? '❤️ ' : ''}${esc(r.name)}</div><div class="small muted">${m.kcal} kcal · P ${m.p} · KH ${m.c} · F ${m.f} · ${r.min} min</div>${cm.length ? `<span class="pill good">😋 ${esc(cm[0])}</span>` : ''}</div>${isDraft ? `<button class="ghost small" data-act="reroll" data-di="${di}" data-mi="${mi}" aria-label="Anderes Rezept">↻</button>` : ''}</li>`; }).join('')}</ul>
      <div class="small muted">Summe ${tot.kcal} kcal · ${tot.p} g Protein · Ziel ≈ ${day.targetKcal} kcal</div>${day.targetKcal - tot.kcal > 250 ? `<div class="small">➕ Es fehlen ≈ ${day.targetKcal - tot.kcal} kcal: Portionen größer machen, Brot/Obst/Nüsse ergänzen${day.highDay ? ' – an Trainingstagen v. a. Kohlenhydrate (+ Sportgetränk/Gels während der Einheit)' : ''}.</div>` : ''}</div>`;
  }).join('');
  return `${cravingsCard(s)}${prefsCard(s)}<div class="card"><h2>Essensplan erstellen</h2>
    <form data-form="prefs">
      <div class="grid2"><div><label>Ernährungsform</label><select name="diet">${['omnivor', 'pescetarisch', 'vegetarisch', 'vegan'].map((x) => opt(x, x[0].toUpperCase() + x.slice(1), p.diet)).join('')}</select></div>
      <div><label>Ziel</label><select name="goalMode">${opt('halten', 'Gewicht halten', p.goalMode)}${opt('leicht_ab', 'Leicht abnehmen', p.goalMode)}${opt('aufbau', 'Muskelaufbau', p.goalMode)}</select></div></div>
      <div class="grid2"><div><label>Snacks pro Tag</label><select name="snacks">${[0, 1, 2, 3].map((x) => opt(x, x, p.snacks)).join('')}</select></div>
      <div><label>Tage planen</label><select name="days">${[1, 2, 3, 4, 5, 6, 7].map((x) => opt(x, x + (x === 1 ? ' Tag' : ' Tage'), ui.mealDays)).join('')}</select></div></div>
      <button class="block mt">Vorschläge erstellen</button></form>
    <p class="small muted">Die Vorschläge richten sich nach deinem Trainingsplan: vor/an langen Einheiten mehr Kohlenhydrate, sonst Fokus auf Gemüse, Protein und Ballaststoffe.</p></div>
  ${draft ? `<h3>Vorschlag</h3>${planCard(draft, true)}<button class="block" data-act="acceptPlan">✓ Akzeptieren → Einkaufsliste</button><div class="btnrow"><button class="secondary grow" data-act="rerollAll">↻ Alle neu</button><button class="secondary grow" data-act="discardPlan">Verwerfen</button></div>` : ''}
  ${!draft && s.mealPlan ? `<h3>Aktueller Plan</h3>${planCard(s.mealPlan.days, false)}<div class="btnrow"><button class="secondary" data-act="go" data-to="einkauf">🛒 Einkaufsliste öffnen</button><button class="secondary" data-act="clearPlan">Plan löschen</button></div>` : ''}
  <div class="card"><h2>KI-Rezeptidee</h2><p class="small muted">Beschreibe, worauf du Lust hast – die KI erstellt ein passendes Rezept (online, mit API-Key).</p>
    <form data-form="aiRecipe" class="row"><input name="wish" placeholder="z. B. schnelles Abendessen mit Linsen" data-noautofocus="1"><button class="small" ${ui.busy.recipe ? 'disabled' : ''}>${ui.busy.recipe ? '…' : 'Los'}</button></form>
    ${s.customRecipes.length ? `<h3>Gespeicherte Rezepte</h3><ul class="list">${s.customRecipes.map((r) => `<li class="item"><div class="t" data-act="showRecipe" data-id="${esc(r.id)}"><div class="title">${esc(r.name)}</div><div class="small muted">${L.recipeMacros(r).kcal} kcal · P ${L.recipeMacros(r).p} g</div></div><button class="ghost small" data-act="delRecipe" data-id="${esc(r.id)}" aria-label="Löschen">✕</button></li>`).join('')}</ul>` : ''}</div>`;
}

function foodLongevity() {
  const s = S(); const d = ui.foodDate; const l = s.longevity[d] || {};
  return `<div class="card">${dayNav('food', d)}<div class="row between"><h2>Longevity-Check</h2><b>${L.longevityScore(s, d)} %</b></div>${bar(L.longevityScore(s, d), 'good')}
    <ul class="list mt">${LONGEVITY_ITEMS.map(([k, label, kind]) => kind === 'counter'
      ? `<li class="item"><div class="t"><div class="title">${esc(label)}</div></div><div class="counter"><button class="secondary" data-act="lvCount" data-k="${k}" data-d="-1" aria-label="weniger">−</button><b>${+l[k] || 0}</b><button class="secondary" data-act="lvCount" data-k="${k}" data-d="1" aria-label="mehr">+</button></div></li>`
      : `<li class="item ${l[k] ? 'done' : ''}"><button class="check ${l[k] ? 'on' : ''}" data-act="lvToggle" data-k="${k}" aria-label="Erledigt">${l[k] ? '✓' : ''}</button><div class="t"><div class="title">${esc(label)}</div></div></li>`).join('')}</ul></div>
  <div class="card"><h2>Was die Evidenz sagt</h2><ul class="small">
    <li><b>Ernährungsmuster vor Einzelstoffen:</b> Mediterrane bzw. pflanzenbetonte Kost ist in Kohorten und RCTs (z. B. PREDIMED) mit weniger Herz-Kreislauf-Ereignissen verbunden.</li>
    <li><b>Ballaststoffe 30–35 g/Tag+</b> (Vollkorn, Hülsenfrüchte, Gemüse) – assoziiert mit niedrigerer Gesamtmortalität.</li>
    <li><b>Protein:</b> Für Ausdauersportler 1,6–2,0 g/kg/Tag, verteilt auf 3–4 Mahlzeiten (je ~0,3–0,4 g/kg) – wichtig für Muskelerhalt im Alter.</li>
    <li><b>Omega-3:</b> 1–2× pro Woche fetter Seefisch oder Algenöl.</li>
    <li><b>Hochverarbeitete Lebensmittel und Alkohol</b> so gering wie möglich – für Alkohol gibt es keine gesundheitlich sichere Menge.</li>
    <li><b>Kein Energiedefizit in harten Trainingsphasen</b> (Risiko RED-S: Leistung ↓, Infekte ↑, Knochengesundheit ↓).</li>
    <li><b>Zeitfenster-Essen:</b> Daten für Longevity beim Menschen noch uneindeutig – mit Ironman-Training nicht auf Kosten der Energiezufuhr umsetzen.</li>
  </ul><p class="small muted">Keine medizinische Beratung. Blutwerte (z. B. Ferritin, Vitamin D, B12, Lipide, HbA1c) regelmäßig ärztlich prüfen.</p></div>`;
}

views.einkauf = () => {
  const s = S(); const plan = s.mealPlan; const sh = s.shopping;
  const maxDays = plan?.days?.length || 0;
  const days = clamp(+sh.days || maxDays, 1, Math.max(1, maxDays));
  const items = [...(plan ? L.buildShopping(s, plan.days, +sh.persons || 1, days) : []), ...sh.items.map((x) => ({ ...x, cat: x.cat || 'sonst', manual: true }))];
  const groups = {};
  for (const it of items) (groups[it.cat] = groups[it.cat] || []).push(it);
  const open = items.filter((x) => !sh.checked[x.id]).length;
  return `<h1>Einkaufsliste</h1>
  <div class="card">
    ${plan ? `<div class="grid2"><div><label>Personen</label><select data-change="shopPersons">${[1, 2, 3, 4, 5, 6].map((x) => opt(x, x + (x === 1 ? ' Person' : ' Personen'), sh.persons)).join('')}</select></div>
    <div><label>Für wie viele Tage</label><select data-change="shopDays">${Array.from({ length: maxDays }, (_, i) => i + 1).map((x) => opt(x, x + (x === 1 ? ' Tag' : ' Tage'), days)).join('')}</select></div></div>
    <p class="small muted">Aus deinem Essensplan ab ${fmtShort(plan.days[0].date)}. Noch ${open} Artikel offen.</p>`
      : '<p class="muted">Noch kein Essensplan akzeptiert. Erstelle einen unter Ernährung → Essensplan – die Einkaufsliste entsteht dann automatisch.</p><button class="secondary" data-act="planerGo">Zum Essensplan</button>'}
  </div>
  ${Object.keys(CATS).filter((c) => groups[c]).map((c) => `<div class="card"><h2>${esc(CATS[c])}</h2><ul class="list">${groups[c].map((it) => { const on = !!sh.checked[it.id]; return `<li class="item ${on ? 'done' : ''}"><button class="check ${on ? 'on' : ''}" data-act="shopToggle" data-id="${esc(it.id)}" aria-label="Abhaken">${on ? '✓' : ''}</button><div class="t"><div class="title">${esc(it.name)}</div><div class="small muted">${esc(it.qty || '')}</div></div>${it.manual ? `<button class="ghost small" data-act="shopDel" data-id="${esc(it.id)}" aria-label="Löschen">✕</button>` : ''}</li>`; }).join('')}</ul></div>`).join('')}
  <div class="card"><form data-form="shopAdd" class="row"><input name="name" placeholder="Eigener Artikel …" data-noautofocus="1"><input name="qty" placeholder="Menge" style="width:30%" data-noautofocus="1"><button class="small" aria-label="Hinzufügen">+</button></form>
  <div class="btnrow"><button class="secondary small" data-act="shopUncheck">Häkchen zurücksetzen</button><button class="secondary small" data-act="shopClearManual">Eigene Artikel löschen</button></div></div>`;
};

views.mehr = () => `<h1>Mehr</h1><div class="tiles">${MORE.filter(([r]) => r !== 'business').map(([r, i, l]) => `<a class="tile" href="#/${r}"><span>${i}</span>${l}</a>`).join('')}</div>
  <div class="card mt"><h2>Sport & Arbeit vereinen</h2><ul class="small">
    <li><b>Dienstplan zuerst:</b> Trag deine Dienste im Kalender ein – der Trainingsplan passt sich automatisch an (Nacht/24 h → frei, danach nur locker, Arbeitstage gekürzt).</li>
    <li><b>Minimum-Plan:</b> In stressigen Wochen nur die 3 Schlüsseleinheiten (lang Rad, lang Lauf, 1× Intervalle) – das reicht, um auf Kurs zu bleiben.</li>
    <li><b>Pendeln = Training:</b> Mit dem Rad oder laufend zur Klinik sammelst du Grundlagenminuten ohne Extrazeit.</li>
    <li><b>Sonntags-Planung (15 min):</b> Dienste, Training, Business-Block und Meal-Prep für die Woche festlegen.</li>
    <li><b>Dienst-Box:</b> Vorgekochtes (Chili, Dal, Quinoa-Salat) verhindert Kantinen- und Automatenessen.</li>
  </ul></div>`;

views.ziele = () => {
  const s = S();
  return `<h1>Ziele 2027</h1><p class="sub">Ziele mit messbaren Schlüsselergebnissen. Automatisch verknüpfte Werte (🔗) aktualisieren sich selbst.</p>
  ${s.goals.map((g0) => { const g = goalWithAuto(g0); const gp = L.goalProgress(g); return `<div class="card">
    <div class="row">${ring(gp, '', { size: 70, color: 'var(--good)' })}<div class="grow"><h2>${esc(g.title)}</h2><div class="small muted">${esc(AREAS[g.area] || '')}${g.deadline ? ' · bis ' + fmtShort(g.deadline) + g.deadline.slice(0, 4) : ''}</div></div><button class="ghost small" data-act="editGoal" data-id="${g.id}">Bearbeiten</button></div>
    <ul class="list mt">${g.krs.map((k) => `<li class="item"><div class="t"><div class="title">${k.auto ? '🔗 ' : ''}${esc(k.title)}</div><div class="small muted">${n1(k.current)} / ${n1(k.target)} ${esc(k.unit)}</div>${bar(pct(+k.current, +k.target))}</div>
      ${k.auto ? '' : `<button class="secondary small" data-act="krStep" data-g="${g.id}" data-k="${k.id}" data-d="-1" aria-label="weniger">−</button><button class="secondary small" data-act="krStep" data-g="${g.id}" data-k="${k.id}" data-d="1" aria-label="mehr">+</button><button class="ghost small" data-act="krSet" data-g="${g.id}" data-k="${k.id}">✎</button>`}</li>`).join('')}</ul></div>`; }).join('')}
  <button class="block" data-act="editGoal" data-id="">+ Neues Ziel</button>
  ${(() => { const a = L.achievements(s); const got = a.filter((x) => x.done).length; return `<div class="card mt"><div class="row between"><h2>Erfolge</h2><b>${got} / ${a.length}</b></div>${bar(pct(got, a.length), 'good')}<div class="badges">${a.map((x) => `<div class="badge ${x.done ? 'on' : ''}" title="${esc(x.desc)}"><span>${x.icon}</span><b>${esc(x.title)}</b><em>${esc(x.desc)}</em></div>`).join('')}</div></div>`; })()}
  <div class="card mt"><h2>So erreichst du 2027 deine Ziele</h2><ul class="small">
    <li>Jedes Ziel braucht einen <b>nächsten konkreten Schritt</b> als Aufgabe im Kalender.</li>
    <li>Monatlicher Review (1. des Monats): Was lief? Was ändere ich? Welche Zahl bewegt sich nicht?</li>
    <li>Maximal 3–4 große Ziele parallel – sonst verlierst du Fokus.</li></ul>
    <button class="secondary block" data-act="monthlyReview">Monats-Review als Aufgabe anlegen</button></div>`;
};


/* ---------- Health-Dashboard (Garmin-Werte) ---------- */
const lvlColor = (v) => (v >= 70 ? 'var(--good)' : v >= 40 ? 'var(--accent2)' : 'var(--bad)');
function healthDashboard(s) {
  const N = +ui.wbRange || 30; const t = today();
  const dates = Array.from({ length: N }, (_, i) => addDays(t, i - N + 1));
  const get = (f) => dates.map((d) => { const v = s.wellbeing[d]?.[f]; return v === undefined || v === null || v === '' ? null : +v; });
  const avg = (a) => { const x = a.filter((v) => v !== null); return x.length ? x.reduce((p, q) => p + q, 0) / x.length : null; };
  const last = (a) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] !== null) return a[i]; return null; };
  const f0 = (v) => (v === null ? '–' : Math.round(v).toLocaleString('de-DE'));
  const sleep = get('sleepH'), deep = get('sleepDeep'), rem = get('sleepRem'), score = get('sleepScore');
  const hrv = get('hrv'), rhr = get('rhr'), bb = get('bodyBattery'), st = get('stressGarmin'), steps = get('steps'), wt = get('weight'), vo2 = get('vo2max'), tr = get('trainingReadiness'), resp = get('respiration'), spo2 = get('spo2');
  const base = L.hrvBaseline(s, t); const h7 = avg(hrv.slice(-7));
  const hrvStatus = base && h7 !== null ? (h7 >= base.lo && h7 <= base.hi ? ['Ausgeglichen', 'good'] : h7 < base.lo ? ['Niedrig', 'warn'] : ['Über Basis', 'good']) : null;
  if (![sleep, hrv, rhr, bb, steps, tr].some((a) => a.filter((v) => v !== null).length >= 2)) return '<div class="card"><h2>Verlauf</h2><p class="muted">Sobald ein paar Tage Werte da sind (Check-in oder Import), erscheinen hier deine Diagramme.</p></div>';
  const lightRows = dates.map((d, i) => (sleep[i] ? [deep[i] || 0, rem[i] || 0, Math.max(0, sleep[i] - (deep[i] || 0) - (rem[i] || 0))] : null));
  const lbl = dates.map((d) => fmtShort(d).slice(0, 6));
  const vo2now = L.currentVo2(s, t);
  return `<div class="row between mt"><h2 style="margin:0 2px">Health-Statistiken</h2><div class="seg mini">${[['7', '7 T'], ['30', '30 T'], ['90', '90 T']].map(([k, l]) => `<button class="${String(N) === k ? 'on' : ''}" data-act="seg" data-k="wbRange" data-v="${k}">${l}</button>`).join('')}</div></div>
  <div class="kpis">
    ${stat('Readiness', tr, { eps: 3 })}${stat('HRV', hrv, { unit: 'ms', eps: 2 })}${stat('Ruhepuls', rhr, { unit: 'bpm', lowerBetter: true, eps: 1 })}${stat('Schlaf', sleep, { unit: 'h', eps: 0.2 })}
    ${stat('Body Battery', bb, { eps: 3 })}${stat('Stress', st, { lowerBetter: true, eps: 2 })}${stat('Schritte', steps, { fmt: f0, eps: 500 })}${stat('VO2max', vo2, { eps: 0.2 })}
  </div>
  ${tr.some((v) => v !== null) ? chartCard('Training Readiness', `<b style="color:${lvlColor(last(tr))}">${f0(last(tr))}</b>`, `Ø ${f0(avg(tr))} · grün ≥ 70, orange 40–69, rot < 40`, chart(dates, tr, { type: 'bar', min: 0, max: 100, colorFn: lvlColor })) : ''}
  ${chartCard('HRV-Status', `${f0(last(hrv))}<small> ms</small>`, `${hrvStatus ? `<span class="pill ${hrvStatus[1]}">${hrvStatus[0]}</span> ` : ''}7-Tage-Ø ${f0(h7)} ms${base ? ` · Basis ${base.lo}–${base.hi} ms` : ''}`, chart(dates, [{ v: hrv, color: '#30d158', fill: true }, { v: L.rolling(hrv, 7), color: '#f5f5f7', dash: true, w: 1.6 }], { band: base || undefined }), legend([['#30d158', 'Nacht-HRV'], ['#f5f5f7', '7-Tage-Ø'], ['rgba(48,209,88,.35)', 'Basisbereich']]))}
  ${chartCard('Schlaf', `${n1(Math.round((avg(sleep) || 0) * 10) / 10)}<small> h Ø</small>`, `Score Ø ${f0(avg(score))} · Tiefschlaf Ø ${n1(Math.round((avg(deep) || 0) * 10) / 10)} h · REM Ø ${n1(Math.round((avg(rem) || 0) * 10) / 10)} h`, stackChart(lbl, lightRows, ['#5e5ce6', '#bf5af2', '#64d2ff']), legend([['#5e5ce6', 'Tief'], ['#bf5af2', 'REM'], ['#64d2ff', 'Leicht']]) + (score.some((v) => v !== null) ? `<h3>Schlaf-Score</h3>${chart(dates, score, { color: '#bf5af2', min: 0, max: 100, h: 100 })}` : ''))}
  ${chartCard('Body Battery', `${f0(last(bb))}`, `morgens · Ø ${f0(avg(bb))}`, chart(dates, bb, { color: '#0a84ff', min: 0, max: 100 }))}
  ${st.some((v) => v !== null) ? chartCard('Stress', `${f0(last(st))}`, `Tages-Ø · 0–25 ruhig, 26–50 niedrig, 51–75 mittel`, chart(dates, st, { type: 'bar', min: 0, max: 100, colorFn: (v) => (v <= 25 ? '#0a84ff' : v <= 50 ? '#ff9f0a' : '#ff453a') })) : ''}
  ${chartCard('Ruhepuls', `${f0(last(rhr))}<small> bpm</small>`, `Ø ${f0(avg(rhr))} bpm · sinkt mit wachsender Fitness`, chart(dates, rhr, { color: '#ff375f' }))}
  ${chartCard('Schritte', `${f0(last(steps))}`, `Ø ${f0(avg(steps))} · Ziel 10.000`, chart(dates, steps, { type: 'bar', target: 10000, color: '#30d158', colorFn: (v) => (v >= 10000 ? '#30d158' : '#2c6e3f') }))}
  ${vo2.some((v) => v !== null) ? chartCard('VO2max', `${n1(last(vo2))}`, `${vo2.filter((v) => v !== null).length > 1 ? `${last(vo2) - vo2.find((v) => v !== null) >= 0 ? '▲ +' : '▼ '}${n1(Math.round((last(vo2) - vo2.find((v) => v !== null)) * 10) / 10)} im Zeitraum` : ''}`, chart(dates, vo2, { color: '#ff9f0a' })) : ''}
  ${wt.some((v) => v !== null) ? chartCard('Gewicht', `${n1(last(wt))}<small> kg</small>`, `Ø ${n1(Math.round((avg(wt) || 0) * 10) / 10)} kg`, chart(dates, [{ v: wt, color: '#64d2ff', fill: true }, { v: L.rolling(wt, 7), color: '#f5f5f7', dash: true, w: 1.6 }])) : ''}
  ${resp.some((v) => v !== null) || spo2.some((v) => v !== null) ? chartCard('Atmung & SpO2', '', `Atemfrequenz Ø ${n1(Math.round((avg(resp) || 0) * 10) / 10)}/min · SpO2 Ø ${f0(avg(spo2))} %`, (resp.some((v) => v !== null) ? `<h3>Atemfrequenz (Schlaf)</h3>${chart(dates, resp, { color: '#5ac8fa', h: 100 })}` : '') + (spo2.some((v) => v !== null) ? `<h3>SpO2 (%)</h3>${chart(dates, spo2, { color: '#ff6961', h: 100, min: 88, max: 100 })}` : '')) : ''}
  ${vo2now ? performanceCard(s) : ''}`;
}

function whatIfCard(s) {
  const p = s.profile; const vo2 = L.currentVo2(s) || 50; const ftp = +p.ftp || 230; const css = +p.cssSec || 110; const w = +p.weightKg || 75;
  const base = L.whatIf(s, { vo2, ftp, cssSec: css, weightKg: w });
  ui.wiBase = base.total;
  const sl = (k, label, min, max, step, val, fmt) => `<div class="wi"><div class="row between"><label for="wi-${k}">${label}</label><b id="wi-${k}-v">${fmt}</b></div><input type="range" id="wi-${k}" name="${k}" min="${min}" max="${max}" step="${step}" value="${val}" data-input="whatIf"></div>`;
  return `<div class="card whatif" id="whatif"><div class="kicker red">Simulator</div><h2>Was wäre wenn …?</h2><p class="small muted">Schieb die Regler und sieh sofort, was das für deinen Ironman bedeutet.</p>
    ${sl('vo2', 'VO2max', 40, 70, 0.5, vo2, n1(vo2))}${sl('ftp', 'FTP Rad (Watt)', 150, 400, 5, ftp, ftp + ' W')}${sl('css', 'Schwimm-CSS pro 100 m', 75, 150, 1, css, L.fmtDur(css))}${sl('w', 'Gewicht (kg)', 55, 100, 0.5, w, n1(w) + ' kg')}
    <div class="wiout"><div class="kicker">Ironman-Prognose</div><div class="countdown" id="wi-total" style="font-size:40px">${L.fmtDur(base.total)}</div><div id="wi-delta" class="wid">aktueller Stand</div>
      <div class="wisplit"><div><span>🏊</span><b id="wi-swim">${L.fmtDur(base.swim)}</b></div><div><span>🚴</span><b id="wi-bike">${L.fmtDur(base.bike)}</b></div><div><span>🏃</span><b id="wi-run">${L.fmtDur(base.run)}</b></div></div>
      <div class="small muted" id="wi-meta">${base.wkg} W/kg · Rad Ø ${n1(base.bikeKmh)} km/h · Marathon frisch ${L.fmtDur(base.marathon)}</div></div>
    <button class="ghost small" data-act="whatIfReset">↺ Zurücksetzen</button>
    <p class="small muted">Weniger Gewicht erhöht auch deine relative VO2max (ml/kg/min) und damit das Lauftempo. Modellrechnung, keine Garantie.</p></div>`;
}

function performanceCard(s, full = false) {
  const vo2 = L.currentVo2(s); const pr = L.racePredictions(vo2); const im = L.ironmanEstimate(s);
  const imRows = [['🏊 3,8 km', im.swim, '#64d2ff'], ['🚴 180 km', im.bike, '#ff9f0a'], ['🏃 42,2 km', im.run, '#ff3b30'], ['⏱ Wechsel', im.trans, '#8e8e93']];
  const mx = Math.max(...imRows.map((r) => r[1] || 0));
  return `<div class="card perf"><div class="row between"><div><div class="kicker red">Leistung</div><h2 style="margin:0">Rennzeit-Prognosen</h2><div class="small muted">aus VO2max ${n1(vo2)} (Modell nach Jack Daniels, ähnlich wie die Garmin-Prognose)</div></div><div class="vo2badge"><b>${n1(vo2)}</b><span>VO2max</span></div></div>
    <div class="preds">${pr.map((x) => `<div><span>${x.name}</span><b>${L.fmtDur(x.sec)}</b><em>${L.fmtDur(Math.round(x.sec / (x.m / 1000)))}/km</em></div>`).join('')}</div>
    <div class="imbox"><div class="row between"><div><div class="kicker">Ironman-Prognose</div><div class="countdown" style="font-size:36px">${im.total ? L.fmtDur(im.total) : '–'}</div></div>${im.bikeKmh ? `<div class="small muted" style="text-align:right">Rad Ø ${n1(im.bikeKmh)} km/h<br>bei 70 % FTP</div>` : ''}</div>
      ${imRows.map(([l, v, c]) => `<div class="imrow"><span>${l}</span><div class="bar"><i style="width:${v ? Math.round((v / mx) * 100) : 0}%;background:${c}"></i></div><b>${L.fmtDur(v)}</b></div>`).join('')}
      ${!im.total ? `<p class="small muted mt">Für die Gesamtprognose fehlen: ${[!im.swim && 'CSS-Schwimmpace', !im.bike && 'FTP', !im.run && 'VO2max'].filter(Boolean).join(', ')} (Einstellungen → Profil).</p>` : ''}
      <p class="small muted mt">Grobe Schätzung: Schwimmen CSS + 10 %, Rad 70 % FTP mit Höhenmeter-Aufschlag, Marathon ~20 % langsamer als frisch. Hitze, Wind und Verpflegung können viel ändern.</p></div>
    ${full ? '' : '<button class="ghost small mt" data-act="goStats">Mehr in Sport → Statistik →</button>'}</div>`;
}

function weatherCard(s, plan) {
  const loc = s.settings.weatherLoc; const w = s.weather;
  if (!loc) return `<div class="card wx"><div class="row between"><div><b>🌤️ Wetter</b><div class="small muted">Für Wetter und Trainingstipps deinen Ort festlegen.</div></div><button class="secondary small" data-act="go" data-to="einstellungen">Ort wählen</button></div></div>`;
  if (!w?.data) return `<div class="card wx"><b>🌤️ Wetter · ${esc(loc.name)}</b><p class="small muted">${ui.busy.wx ? 'Lädt …' : ui.wxError ? esc(ui.wxError) : 'Noch keine Daten – Internet nötig.'}</p><button class="secondary small" data-act="loadWeather">Laden</button></div>`;
  const n = w.data.now; const d0 = w.data.days[0]; const [ic, tx] = wmo(n.code); const tips = weatherTips(w.data, plan.sessions);
  const age = Math.round((Date.now() - (w.at || 0)) / 60000);
  return `<div class="card wx"><div class="row"><div class="wxicon">${ic}</div><div class="grow"><div class="kicker">${esc(loc.name)}</div><div class="wxtemp">${n.temp !== null ? Math.round(n.temp) : '–'}°<small> gefühlt ${n.feels !== null ? Math.round(n.feels) : '–'}°</small></div><div class="small muted">${esc(tx)} · ↑ ${Math.round(d0.max)}° ↓ ${Math.round(d0.min)}°</div></div>
    <button class="ghost small" data-act="loadWeather" aria-label="Wetter aktualisieren">${ui.busy.wx ? '…' : '↻'}</button></div>
    <div class="wxmeta"><span>💧 ${d0.pop ?? '–'} %</span><span>💨 ${n.wind !== null ? Math.round(n.wind) : '–'} km/h</span><span>☀️ UV ${d0.uv !== null ? Math.round(d0.uv) : '–'}</span><span>🌅 ${esc(d0.sunrise)}</span><span>🌇 ${esc(d0.sunset)}</span></div>
    <div class="wxdays">${w.data.days.slice(1, 4).map((d) => `<div><span>${WD[weekday(d.date)]}</span><b>${wmo(d.code)[0]}</b><em>${Math.round(d.max)}° / ${Math.round(d.min)}°</em><i>💧${d.pop ?? '–'}%</i></div>`).join('')}</div>
    ${tips.map((x) => `<div class="banner mt small">🏃 ${esc(x)}</div>`).join('')}
    <div class="small muted mt">${age > 90 ? `Stand vor ${age >= 1440 ? Math.round(age / 1440) + ' Tg.' : Math.round(age / 60) + ' Std.'} · ` : ''}Wetterdaten: Open-Meteo.com</div></div>`;
}

async function loadWeather(force = false) {
  const s = S(); const loc = s.settings.weatherLoc; if (!loc || ui.busy.wx || !navigator.onLine) return;
  if (!force && s.weather?.at && Date.now() - s.weather.at < 60 * 60000 && s.weather.lat === loc.lat && s.weather.lon === loc.lon) return;
  ui.busy.wx = true; ui.wxError = '';
  try { const data = await fetchWeather(loc); S().weather = { at: Date.now(), lat: loc.lat, lon: loc.lon, data }; save(); }
  catch (e) { ui.wxError = e.message || 'Wetter nicht verfügbar'; }
  ui.busy.wx = false; if (route() === 'heute') render();
}

function healthTiles(s, t) {
  const w = s.wellbeing[t] || {}; const b = L.hrvBaseline(s, t); const vo2 = L.currentVo2(s, t);
  const prev = (f) => { const x = []; for (let i = 1; i <= 7; i++) { const v = +s.wellbeing[addDays(t, -i)]?.[f]; if (v > 0) x.push(v); } return x.length ? x.reduce((a, c) => a + c, 0) / x.length : null; };
  const tile = (l, v, f, lower) => { const p = prev(f); const up = p !== null && v != null ? (lower ? v < p : v > p) : null; return `<div class="gstat"><b>${v ?? '–'}${up === null ? '' : `<small class="${up ? 'upc' : 'downc'}">${up ? '▲' : '▼'}</small>`}</b><span>${l}</span></div>`; };
  return `<div class="gstats mt">${tile('HRV ms', w.hrv, 'hrv')}${tile('Ruhepuls', w.rhr, 'rhr', true)}${tile('Schlaf h', w.sleepH, 'sleepH')}${tile('Battery', w.bodyBattery, 'bodyBattery')}</div>
    ${vo2 ? `<div class="row between small"><span class="muted">VO2max ${n1(vo2)} · Marathon-Prognose</span><b>${L.fmtDur(L.predictRunSec(vo2, 42195))}</b></div>` : ''}${b ? `<div class="row between small"><span class="muted">HRV-Basis</span><span>${b.lo}–${b.hi} ms</span></div>` : ''}`;
}

function garminCard(s) {
  const g = s.demoGarmin; const w = s.wellbeing[today()] || {};
  const tile = (l, v) => `<div class="gstat"><b>${v ?? '–'}</b><span>${l}</span></div>`;
  return `<div class="card"><div class="row"><span class="gdot"></span><div class="grow"><h2>Garmin Connect · verbunden</h2><div class="small muted">${esc(g.device)} · zuletzt synchronisiert heute ${esc(g.lastSync)} · ${g.days} Tage importiert</div></div></div>
    <div class="gstats">${tile('Schlaf h', w.sleepH)}${tile('Schlaf-Score', w.sleepScore)}${tile('HRV ms', w.hrv)}${tile('Ruhepuls', w.rhr)}${tile('Body Battery', w.bodyBattery)}${tile('Stress', w.stressGarmin)}${tile('Schritte', w.steps?.toLocaleString('de-DE'))}${tile('Gewicht kg', w.weight)}</div>
    <p class="small muted">Demo: Verbindung simuliert. In deiner App kommen die Werte per Kurzbefehl, CSV-Import oder manuell.</p></div>`;
}

views.wellbeing = () => {
  const s = S(); const d = ui.wbDate; const w = s.wellbeing[d] || {}; const rd = L.readiness(s, d); const recs = L.recommendations(s, d);
  const last = (f) => Array.from({ length: 30 }, (_, i) => s.wellbeing[addDays(today(), i - 29)]?.[f] ?? null);
  const field = (name, label, ph, mode = 'decimal') => `<div><label>${label}</label><input name="${name}" value="${esc(w[name] ?? '')}" placeholder="${ph}" inputmode="${mode}" data-noautofocus="1"></div>`;
  const scale = (name, label, lo, hi) => `<div><label>${label} (1–5)</label><select name="${name}"><option value="">– 1 = ${lo}, 5 = ${hi}</option>${[1, 2, 3, 4, 5].map((x) => opt(x, x, w[name])).join('')}</select></div>`;
  return `<h1>Wellbeing</h1>
  <div class="card">${dayNav('wb', d)}
    ${rd ? `<div class="row">${ring(rd.score, '', { size: 84, color: rd.level === 'gruen' ? 'var(--good)' : rd.level === 'gelb' ? 'var(--warn)' : 'var(--bad)' })}<div class="grow"><span class="pill ${rd.level === 'gruen' ? 'good' : rd.level === 'gelb' ? 'warn' : 'bad'}">Readiness</span><div class="small">${esc(rd.text)}</div></div></div>` : '<p class="muted">Noch keine Werte für diesen Tag.</p>'}
  </div>
  ${s.demoGarmin ? garminCard(s) : ''}
  <div class="card"><h2>Check-in</h2>
    <form data-form="wb"><div class="grid2">
      ${field('sleepH', 'Schlaf (Stunden)', 'z. B. 7,5')}${field('sleepScore', 'Schlaf-Score (0–100)', 'Garmin', 'numeric')}
      ${field('hrv', 'HRV (ms, Nacht-Ø)', 'z. B. 62', 'numeric')}${field('rhr', 'Ruhepuls (bpm)', 'z. B. 48', 'numeric')}
      ${field('bodyBattery', 'Body Battery morgens', '0–100', 'numeric')}${field('weight', 'Gewicht (kg)', 'optional')}
      ${scale('energy', 'Energie', 'leer', 'top')}${scale('mood', 'Stimmung', 'schlecht', 'super')}
      ${scale('stress', 'Stress', 'entspannt', 'sehr hoch')}${scale('soreness', 'Muskelkater', 'keiner', 'stark')}
      ${field('trainingReadiness', 'Training Readiness', 'Garmin, 0–100', 'numeric')}${field('vo2max', 'VO2max', 'Garmin, z. B. 52', 'decimal')}
      ${field('steps', 'Schritte', 'optional', 'numeric')}${w.stressGarmin != null ? `<div><label>Garmin-Stress</label><input value="${esc(w.stressGarmin)}" disabled></div>` : '<div></div>'}
    </div><button class="block mt">Speichern</button></form></div>
  <div class="card"><h2>Empfehlungen</h2>${recs.map((r) => `<div class="rec ${r.lvl}">${esc(r.txt)}</div>`).join('')}</div>
  ${bedtimeCard(s, today())}
  ${insightsCard(s)}
  <button class="secondary block" data-act="go" data-to="bericht">📄 Gesundheitsbericht (PDF)</button>
  ${healthDashboard(s)}
  <div class="card"${s.demoGarmin ? ' hidden' : ''}><h2>Garmin-Daten übernehmen</h2>
    <p class="small">Garmin erlaubt den automatischen Datenabruf nur für zugelassene Firmen über ein Partnerprogramm mit eigenem Server. Damit deine Daten privat auf deinem iPhone bleiben, gibt es drei Wege:</p>
    <details><summary>1. Kurzbefehl über Apple Health (empfohlen)</summary><div class="small">
      <p>Garmin Connect App → Einstellungen → Verbundene Apps → Apple Health aktivieren (Schlaf, Ruhepuls, Schritte, Gewicht …).</p>
      <p>Kurzbefehle-App → neuer Kurzbefehl: „Health-Messwerte suchen“ für Schlaf, Ruheherzfrequenz und Herzfrequenzvariabilität (jeweils „heute“, Mittelwert) → „Text“ mit z. B.<br><code>Schlaf: [Schlafdauer in h]<br>HRV: [Wert]<br>Ruhepuls: [Wert]</code><br>→ „In Zwischenablage kopieren“.</p>
      <p>Morgens Kurzbefehl antippen, dann hier unten „Aus Zwischenablage einfügen“.</p></div></details>
    <details><summary>2. CSV-Export aus Garmin Connect</summary><div class="small"><p>Garmin Connect (Web) → Berichte (z. B. Schlaf, Ruhepuls, HRV-Status) → als CSV exportieren → Datei hier importieren. Erkannte Spalten: Datum, Schlaf, Schlaf-Score, HRV, Ruhepuls, Body Battery, Stress, Gewicht, Schritte (deutsch/englisch).</p></div></details>
    <details><summary>3. Manuell</summary><div class="small"><p>Die 4 Kernwerte morgens aus der Garmin-App abtippen dauert ca. 30 Sekunden.</p></div></details>
    <div class="btnrow"><label class="btn secondary">📄 CSV importieren<input type="file" accept=".csv,text/csv,text/plain" class="hidden" data-change="wbCsv"></label><button class="secondary" data-act="wbPaste">📋 Aus Zwischenablage</button></div>
    <form data-form="wbText" class="mt"><textarea name="text" placeholder="Oder Text hier einfügen, z. B.&#10;Schlaf: 7,4&#10;HRV: 58&#10;Ruhepuls: 47&#10;Body Battery: 80" data-noautofocus="1"></textarea><button class="secondary block mt">Text übernehmen (für ${fmtShort(d)})</button></form>
  </div>`;
};

views.habits = () => {
  const s = S(); const t = today();
  return `<h1>Gewohnheiten</h1>
  <div class="card"><h2>Deine Strategie</h2><ul class="small">
    <li><b>Klein anfangen (2-Minuten-Regel):</b> „Laufschuhe anziehen“ statt „10 km laufen“. Erst Konstanz, dann Umfang.</li>
    <li><b>Wenn-Dann-Pläne:</b> „Wenn ich nach dem Dienst heimkomme, dann …“ – verdoppeln laut Studien die Umsetzungsrate.</li>
    <li><b>Habit Stacking:</b> Neue Gewohnheit an eine bestehende hängen (Kaffee, Zähneputzen, Umkleide).</li>
    <li><b>Umgebung gestalten:</b> Rad auf dem Trainer lassen, Obst sichtbar, Handy außerhalb des Schlafzimmers.</li>
    <li><b>Nie zweimal auslassen:</b> Ein verpasster Tag ist normal, zwei sind der Anfang eines neuen Musters.</li>
    <li><b>Dienstwochen:</b> Eigene Mini-Version definieren (z. B. 5 min Mobility statt Training).</li></ul></div>
  <div class="card"><h2>Heute</h2><ul class="list">${s.habits.map((h) => { const d = (h.doneDates || []).includes(t); return `<li class="item ${d ? 'done' : ''}"><button class="check ${d ? 'on' : ''}" data-act="toggleHabit" data-id="${h.id}" data-date="${t}" aria-label="Erledigt">${d ? '✓' : ''}</button>
    ${ring(L.habitRate(h, t), '', { size: 48, color: 'var(--good)' })}<div class="t"><div class="title">${esc(h.name)}</div><div class="small muted">🔥 ${L.habitStreak(h, t)} Tage · ${L.habitRate(h, t)} % der letzten 30 Tage${h.cue ? '<br>' + esc(h.cue) : ''}</div>
    <div class="row" style="gap:3px;margin-top:4px">${Array.from({ length: 28 }, (_, i) => { const dd = addDays(t, i - 27); return `<i style="width:8px;height:14px;border-radius:2px;background:${(h.doneDates || []).includes(dd) ? 'var(--good)' : 'var(--chip)'}" title="${dd}"></i>`; }).join('')}</div></div>
    <button class="ghost small" data-act="delHabit" data-id="${h.id}" aria-label="Löschen">✕</button></li>`; }).join('') || '<li class="muted">Noch keine Gewohnheiten.</li>'}</ul></div>
  <div class="card"><h2>Neue Gewohnheit</h2><form data-form="habit"><input name="name" placeholder="Was? (klein & konkret)" data-noautofocus="1"><label>Wenn-Dann-Auslöser</label><input name="cue" placeholder="Wenn …, dann …" data-noautofocus="1"><button class="block mt">Hinzufügen</button></form>
    <h3>Vorschläge für Arzt + Triathlet</h3><ul class="list">${HABIT_PRESETS.map((h, i) => `<li class="item"><div class="t"><div class="title">${esc(h.name)}</div><div class="small muted">${esc(h.cue)}</div></div><button class="secondary small" data-act="habitPreset" data-i="${i}" ${s.habits.some((x) => x.name === h.name) ? 'disabled' : ''}>+</button></li>`).join('')}</ul></div>`;
};

views.arbeit = () => {
  const s = S(); const ws = ui.workWeek; const t = today();
  const cmeSum = s.work.cme.reduce((a, c) => a + (+c.points || 0), 0);
  const upcoming = []; for (let i = 0; i < 7; i++) { const d = addDays(t, i); L.tasksForDate(s, d).filter((x) => x.area === 'arbeit').forEach((x) => upcoming.push([x, d])); }
  const wg = s.goals.filter((g) => g.area === 'arbeit');
  return `<h1>Arbeit</h1>
  <div class="card"><div class="row between"><h2>Meine Arbeitsziele</h2><a class="small" href="#/ziele">alle Ziele →</a></div>
    ${wg.map((g0) => { const g = goalWithAuto(g0); const gp = L.goalProgress(g); return `<div class="wgoal"><div class="row">${ring(gp, '', { size: 58, color: 'var(--blue)' })}<div class="grow"><b>${esc(g.title)}</b><div class="small muted">bis ${fmtShort(g.deadline)}${g.deadline.slice(0, 4)}</div></div><button class="ghost small" data-act="editGoal" data-id="${g.id}" aria-label="Bearbeiten">✎</button></div>
      ${g.krs.map((k) => `<div class="kr"><div class="row between small"><span>${k.auto ? '🔗 ' : ''}${esc(k.title)}</span><span class="muted">${n1(k.current)} / ${n1(k.target)} ${esc(k.unit)}</span></div><div class="row">${bar(pct(+k.current, +k.target))}${k.auto ? '' : `<button class="secondary small" data-act="krStep" data-g="${g.id}" data-k="${k.id}" data-d="1" aria-label="mehr">+</button>`}</div></div>`).join('')}</div>`; }).join('') || '<p class="muted small">Noch keine Arbeitsziele – such dir unten eins aus.</p>'}
    <details class="mt"><summary class="small">+ Arbeitsziel aus Vorlage</summary><ul class="list">${WORK_GOALS.map((x, i) => `<li class="item"><div class="t"><div class="title">${esc(x.title)}</div><div class="small muted">${x.krs.map((k) => esc(k[0])).join(' · ')}</div></div><button class="secondary small" data-act="addWorkGoal" data-i="${i}" ${s.goals.some((g) => g.title === x.title) ? 'disabled' : ''}>+</button></li>`).join('')}</ul>
    <button class="ghost small" data-act="editGoal" data-id="">Eigenes Ziel …</button></details></div>
  <div class="card"><div class="row between"><button class="secondary small" data-act="workWeek" data-d="-7" aria-label="Vorwoche">‹</button><b>Dienstplan ab ${fmtShort(ws)}</b><button class="secondary small" data-act="workWeek" data-d="7" aria-label="Nächste Woche">›</button></div>
    ${Array.from({ length: 7 }, (_, i) => { const d = addDays(ws, i); return `<div class="row mt"><span style="width:92px" class="${d === t ? '' : 'muted'}">${WD[i]} ${fmtShort(d)}</span><div class="grow">${shiftSelect(d)}</div></div>`; }).join('')}
    <div class="btnrow"><button class="secondary small" data-act="copyWeek">Woche in nächste Woche kopieren</button></div>
    <p class="small muted">Dienste steuern automatisch Trainingsplan, Empfehlungen und Ernährungstipps.</p></div>
  <div class="card"><h2>Dienst-Survival</h2><ul class="small">
    <li><b>Vor dem Nachtdienst:</b> 60–90 min Schlaf am Nachmittag, Hauptmahlzeit vor Dienstbeginn.</li>
    <li><b>Im Dienst:</b> Koffein nur in der ersten Hälfte, Wasserflasche griffbereit, proteinreiche Snacks (Nüsse, Quark, Edamame).</li>
    <li><b>Nach dem Dienst:</b> Sonnenbrille, kühles dunkles Zimmer, Ohrstöpsel. Kein hartes Training am selben Tag.</li>
    <li><b>Frühdienst:</b> Training nach dem Dienst als Ventil – Intensität vor 19 Uhr.</li></ul></div>
  <div class="card"><h2>Arbeits-Aufgaben (7 Tage)</h2><ul class="list">${upcoming.map(([x, d]) => taskItem(x, d)).join('') || '<li class="muted">Keine.</li>'}</ul><button class="secondary block mt" data-act="addTask" data-date="${t}" data-area="arbeit">+ Arbeits-Aufgabe</button></div>
  <div class="card"><h2>Fortbildungspunkte (CME)</h2>
    <div class="row">${ring(pct(cmeSum, s.work.cmeTarget), '', { size: 76, color: 'var(--good)' })}<div class="grow"><b>${cmeSum} von ${s.work.cmeTarget} Punkten</b><div class="muted small">5-Jahres-Zeitraum ab ${fmtShort(s.work.cmeStart)}${s.work.cmeStart.slice(0, 4)}</div></div></div>
    <ul class="list mt">${s.work.cme.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((c) => `<li class="item"><div class="t"><div class="title">${esc(c.title)}</div><div class="small muted">${fmtShort(c.date)}${c.date.slice(0, 4)} · ${esc(c.points)} Punkte</div></div><button class="ghost small" data-act="delCme" data-id="${c.id}" aria-label="Löschen">✕</button></li>`).join('')}</ul>
    <form data-form="cme" class="mt"><input name="title" placeholder="Fortbildung (z. B. AO-Kurs, Kongress)" data-noautofocus="1"><div class="grid2"><div><label>Datum</label><input type="date" name="date" value="${t}"></div><div><label>Punkte</label><input name="points" inputmode="numeric" placeholder="z. B. 8"></div></div><button class="secondary block mt">Hinzufügen</button></form>
    <details class="mt"><summary class="small">Zeitraum & Ziel ändern</summary><form data-form="cmeSettings" class="grid2"><div><label>Start</label><input type="date" name="cmeStart" value="${s.work.cmeStart}"></div><div><label>Zielpunkte</label><input name="cmeTarget" inputmode="numeric" value="${s.work.cmeTarget}"></div><button class="secondary" style="grid-column:1/-1">Speichern</button></form></details></div>`;
};

views.business = () => {
  const s = S(); const t = today(); const b = s.business; const wh = L.businessWeekHours(s, t);
  const stages = ['Idee', 'Validierung', 'Prototyp/MVP', 'Launch', 'Pausiert'];
  const crit = [['sinn', 'Sinn'], ['einkommen', 'Einkommen'], ['freiheit', 'Freiheit'], ['sicherheit', 'Sicherheit'], ['sport', 'Vereinbar mit Sport']];
  const score = (o) => Math.round((crit.reduce((a, [k]) => a + (+o[k] || 0), 0) / crit.length) * 10) / 10;
  const tasks = []; for (let i = 0; i < 7; i++) { const d = addDays(t, i); L.tasksForDate(s, d).filter((x) => x.area === 'business').forEach((x) => tasks.push([x, d])); }
  return `<h1>Business & Karriere</h1>
  <div class="card"><div class="row">${ring(pct(wh, b.weeklyHoursGoal), '', { size: 76, color: 'var(--good)' })}<div class="grow"><h2>Fokuszeit diese Woche</h2><b>${n1(wh)} / ${b.weeklyHoursGoal} h</b></div></div>
    <div class="btnrow"><button class="secondary small" data-act="bizHours" data-h="0.5">+30 min</button><button class="secondary small" data-act="bizHours" data-h="1">+1 h</button><button class="secondary small" data-act="bizHours" data-h="2">+2 h</button><button class="ghost small" data-act="bizHours" data-h="-0.5">−30 min</button></div>
    <p class="small muted">Heute: ${n1(b.hours[t] || 0)} h. Tipp: 3–5 feste Blöcke à 60 min pro Woche schlagen „wenn Zeit ist“.</p></div>
  <div class="card"><h2>Ideen-Pipeline</h2><ul class="list">${b.ideas.map((i) => `<li class="item"><div class="t"><div class="title">${esc(i.title)}</div><div class="small muted">${i.problem ? 'Problem: ' + esc(i.problem) + '<br>' : ''}${i.next ? '➡️ Nächster Schritt: ' + esc(i.next) : ''}</div>
      <select class="mt" data-change="ideaStage" data-id="${i.id}">${stages.map((x) => opt(x, x, i.stage)).join('')}</select></div><button class="ghost small" data-act="delIdea" data-id="${i.id}" aria-label="Löschen">✕</button></li>`).join('') || '<li class="muted">Noch keine Ideen.</li>'}</ul>
    <form data-form="idea" class="mt"><input name="title" placeholder="Idee (z. B. Telemedizin für Sportverletzungen)" data-noautofocus="1"><input class="mt" name="problem" placeholder="Welches Problem löst sie? Für wen?" data-noautofocus="1"><input class="mt" name="next" placeholder="Kleinster nächster Schritt" data-noautofocus="1"><button class="secondary block mt">Hinzufügen</button></form></div>
  <div class="card"><h2>Karriere-Kompass</h2><p class="small muted">Bewerte deine Optionen (1–10). Hilft, Bauchgefühl und Fakten zu trennen.</p>
    ${b.options.slice().sort((x, y) => score(y) - score(x)).map((o) => `<div class="session"><div class="row between"><b>${esc(o.name)}</b><span><span class="pill blue">Ø ${n1(score(o))}</span> <button class="ghost small" data-act="delOption" data-id="${o.id}" aria-label="Löschen">✕</button></span></div>
      ${crit.map(([k, l]) => `<div class="row small"><span style="width:45%">${l}</span><input type="range" min="1" max="10" value="${+o[k] || 5}" data-change="optScore" data-id="${o.id}" data-k="${k}" aria-label="${l}"><b style="width:22px;text-align:right">${+o[k] || 5}</b></div>`).join('')}</div>`).join('')}
    <form data-form="option" class="row mt"><input name="name" placeholder="Option (z. B. Oberarzt, Praxis, Health-Startup)" data-noautofocus="1"><button class="small" aria-label="Hinzufügen">+</button></form></div>
  <div class="card"><h2>Business-Aufgaben (7 Tage)</h2><ul class="list">${tasks.map(([x, d]) => taskItem(x, d)).join('') || '<li class="muted">Keine.</li>'}</ul><button class="secondary block mt" data-act="addTask" data-date="${t}" data-area="business">+ Business-Aufgabe</button></div>
  <div class="card"><h2>Wöchentliche Fragen</h2><ul class="small"><li>Mit welchen 2 Menschen aus der Zielgruppe spreche ich diese Woche?</li><li>Was ist die riskanteste Annahme – und wie teste ich sie für < 100 €?</li><li>Was würde ich tun, wenn ich nur 3 Stunden pro Woche hätte?</li><li>Was mache ich in der Medizin, das mir Energie gibt – und lässt sich das skalieren?</li></ul>
    <div class="kv mt"><span>Wochenziel Fokusstunden</span><span><select data-change="bizGoal" style="min-width:90px">${[1, 2, 3, 4, 5, 6, 8, 10, 12, 15].map((x) => opt(x, x + ' h', b.weeklyHoursGoal)).join('')}</select></span></div></div>`;
};

views.news = () => {
  const s = S(); const n = s.news; const hasKey = !!s.settings.apiKey;
  const sec = (title, arr) => (Array.isArray(arr) && arr.length ? `<div class="card"><h2>${title}</h2>${arr.map((x) => `<div class="news-item"><div class="title">${esc(x.titel)}</div><div class="small">${esc(x.text)}</div><div class="src">${x.evidenz ? esc(x.evidenz) + ' · ' : ''}${safeUrl(x.url) ? `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.quelle || 'Quelle')}</a>` : esc(x.quelle || '')}</div></div>`).join('')}</div>` : '');
  return `<h1>News</h1><p class="sub">Tägliche Zusammenfassung – Welt, Longevity-Forschung, Unfallchirurgie, Ausdauersport.</p>
  <div class="card">${DEMO && !hasKey ? '<p class="small">Demo: echte Meldungen vom 23.12.2026, per Websuche recherchiert, mit Links zu den Quellen. In deiner App lädst du die News jeden Tag mit deinem API-Key.</p>' : hasKey ? `<button class="block" data-act="loadNews" ${ui.busy.news ? 'disabled' : ''}>${ui.busy.news ? 'KI recherchiert … (bis ~1 min)' : n?.datum === today() ? '↻ Neu laden' : 'Heutige News laden'}</button>`
    : '<p>Für die KI-Zusammenfassung brauchst du einen Claude-API-Key (Einstellungen → KI). Ohne Key findest du unten die wichtigsten Quellen.</p><button class="secondary block" data-act="go" data-to="einstellungen">Zu den Einstellungen</button>'}
    ${ui.newsError ? `<div class="banner warn mt">${esc(ui.newsError)}</div>` : ''}
    ${n ? `<p class="small muted mt">Stand: ${esc(n.datum || '')}${n.datum !== today() ? ' (gespeichert, offline verfügbar)' : ''}</p>` : ''}</div>
  ${n?.fazit ? `<div class="card accent"><div class="quote">${esc(n.fazit)}</div></div>` : ''}
  ${n ? sec('🌍 Wichtigste Nachrichten', n.welt) + sec('🥦 Ernährung & Longevity', n.longevity) + sec('🦴 Unfallchirurgie & Orthopädie', n.unfallchirurgie) + sec('🏊‍♂️ Ausdauer & Triathlon', n.ausdauer) : ''}
  <div class="card"><h2>Quellen direkt</h2><ul class="small">
    <li><a href="https://www.tagesschau.de" target="_blank" rel="noopener noreferrer">tagesschau.de</a> · <a href="https://orf.at" target="_blank" rel="noopener noreferrer">orf.at</a></li>
    <li><a href="https://www.aerzteblatt.de" target="_blank" rel="noopener noreferrer">Deutsches Ärzteblatt</a></li>
    <li><a href="https://pubmed.ncbi.nlm.nih.gov/?term=%28longevity+OR+healthy+aging%29+AND+%28diet+OR+nutrition%29&sort=date" target="_blank" rel="noopener noreferrer">PubMed: Ernährung & Longevity (neueste)</a></li>
    <li><a href="https://pubmed.ncbi.nlm.nih.gov/?term=trauma+surgery+OR+orthopaedic+trauma&sort=date" target="_blank" rel="noopener noreferrer">PubMed: Unfallchirurgie (neueste)</a></li>
    <li><a href="https://pubmed.ncbi.nlm.nih.gov/?term=triathlon+OR+endurance+training&sort=date" target="_blank" rel="noopener noreferrer">PubMed: Triathlon/Ausdauer (neueste)</a></li></ul></div>`;
};

views.einstellungen = () => {
  const s = S(); const p = s.profile; const st = s.settings;
  const f = (name, label, val, mode = 'text', extra = '') => `<div><label>${label}</label><input name="${name}" value="${esc(val)}" inputmode="${mode}" ${extra} data-noautofocus="1"></div>`;
  return `<h1>Einstellungen</h1>
  <div class="card"><h2>Profil</h2><form data-form="profile"><div class="grid2">
    ${f('name', 'Vorname', p.name)}<div><label>Geschlecht (für Kalorienformel)</label><select name="sex">${opt('m', 'männlich', p.sex)}${opt('w', 'weiblich', p.sex)}</select></div>
    ${f('age', 'Alter', p.age, 'numeric')}${f('weightKg', 'Gewicht (kg)', p.weightKg, 'decimal')}
    ${f('heightCm', 'Größe (cm)', p.heightCm, 'numeric')}<div><label>Alltagsaktivität</label><select name="pal">${opt('1.4', 'eher sitzend (1,4)', p.pal)}${opt('1.5', 'Klinik, viel auf den Beinen (1,5)', p.pal)}${opt('1.6', 'sehr aktiv (1,6)', p.pal)}</select></div>
    ${f('maxHr', 'Max-Puls', p.maxHr, 'numeric')}${f('restHr', 'Ruhepuls', p.restHr, 'numeric')}
  </div>
  <h3>Wettkampf & Training</h3><div class="grid2">
    ${f('raceName', 'Wettkampf', p.raceName)}<div><label>Datum</label><input type="date" name="raceDate" value="${esc(p.raceDate)}"></div>
    ${f('weeklyHoursMax', 'Max. Trainingsstunden/Woche (Peak)', p.weeklyHoursMax, 'decimal')}${f('ftp', 'FTP Rad (Watt)', p.ftp || '', 'numeric')}
    ${f('css', 'Schwimm-CSS pro 100 m (mm:ss)', p.cssSec ? Math.floor(p.cssSec / 60) + ':' + String(p.cssSec % 60).padStart(2, '0') : '', 'text')}${f('vo2max', 'VO2max (falls nicht im Check-in)', p.vo2max || '', 'decimal')}
  </div><button class="block mt">Speichern</button></form>
  <p class="small muted">Das Renndatum bitte mit der offiziellen IRONMAN-Seite abgleichen. Der Plan rechnet die Phasen (Grundlage → Aufbau → Wettkampfspezifisch → Taper) rückwärts vom Renntag.</p></div>

  <div class="card"><h2>Dienstzeiten</h2><p class="small">Für die Schlafenszeit-Empfehlung: Wecker = 1 h vor Dienstbeginn.</p>
    <form data-form="shiftTimes"><div class="grid2">${[['frueh', 'Frühdienst'], ['tag', 'Tagdienst'], ['spaet', 'Spätdienst'], ['nacht', 'Nachtdienst'], ['24h', '24-h-Dienst']].map(([k, l]) => `<label>${l}<input type="time" name="${k}" value="${esc(s.settings.shiftTimes?.[k] || '')}"></label>`).join('')}<label>Aufstehen an freien Tagen<input type="time" name="wakeFree" value="${esc(s.settings.wakeFree || '07:30')}"></label></div><button class="block mt">Speichern</button></form></div>
  <div class="card"><h2>Wetter</h2><p class="small">Wetter und Trainingstipps auf „Heute“. Dafür wird nur der Ort (auf ca. 1 km gerundet) an Open-Meteo gesendet, ohne Konto und ohne Key.</p>
    ${s.settings.weatherLoc ? `<div class="row between"><span>📍 ${esc(s.settings.weatherLoc.name)}</span><button class="ghost small" data-act="delWeatherLoc">Entfernen</button></div>` : ''}
    <form data-form="wxCity" class="row mt"><input name="city" placeholder="Stadt, z. B. München" class="grow" data-noautofocus="1"><button class="secondary">Suchen</button></form>
    <button class="secondary block mt" data-act="wxGeo">📍 Aktuellen Standort verwenden</button></div>

  <div class="card"><h2>KI (optional, online)</h2>
    <p class="small">Für Essensfoto-Analyse, News und KI-Rezepte. Du brauchst einen eigenen Claude-API-Key (console.anthropic.com → API Keys, kostenpflichtig nach Verbrauch, typ. wenige Cent pro Anfrage).</p>
    <form data-form="apikey" class="row"><input name="key" type="password" autocomplete="off" placeholder="${st.apiKey ? '•••••••• gespeichert' : 'sk-ant-…'}" data-noautofocus="1"><button class="small">Speichern</button></form>
    ${st.apiKey ? '<button class="ghost small mt" data-act="delKey">Key entfernen</button>' : ''}
    <p class="small muted">Der Key bleibt nur auf diesem Gerät${st.lockEnabled ? ' (verschlüsselt)' : ''}. Tipp: In der Anthropic-Konsole ein monatliches Ausgabenlimit setzen.</p></div>

  <div class="card"><h2>Sicherheit</h2>
    ${st.lockEnabled ? `<p>🔒 App-Sperre aktiv: Alle Daten sind mit AES-256 verschlüsselt gespeichert. Sperre nach ${st.autoLockMin} min im Hintergrund.</p>
      <div class="btnrow"><button class="secondary" data-act="lockNow">Jetzt sperren</button><button class="secondary" data-act="disableLock">Sperre deaktivieren</button></div>`
      : `<p class="small">Schütze deine Daten mit einem Code (mind. 6 Zeichen). Sie werden dann verschlüsselt gespeichert – ohne Code kann niemand sie lesen, auch nicht bei Zugriff auf den Speicher. <b>Code vergessen = Daten weg</b> (außer du hast ein Backup).</p>
      <form data-form="lock"><input name="p1" type="password" placeholder="Code" autocomplete="new-password" data-noautofocus="1"><input class="mt" name="p2" type="password" placeholder="Code wiederholen" autocomplete="new-password" data-noautofocus="1"><button class="block mt">Sperre aktivieren</button></form>`}
  </div>

  <div class="card"><h2>Daten</h2>
    <p class="small">Alles liegt nur lokal auf deinem iPhone. Mach regelmäßig ein Backup (z. B. monatlich in „Dateien“ sichern).</p>
    <div class="btnrow"><button class="secondary" data-act="exportData">⬇︎ Backup exportieren</button><label class="btn secondary">⬆︎ Backup importieren<input type="file" accept=".json,application/json" class="hidden" data-change="importData"></label></div>
    <div class="btnrow"><button class="danger" data-act="wipe">Alle Daten löschen</button></div></div>

  <div class="card"><h2>Demo</h2><p class="small">Die Demo zeigt die App mit 6 Wochen erfundener Beispieldaten. Sie hat einen eigenen Speicher, deine echten Daten bleiben unberührt.</p>
    ${DEMO_ONLY ? '<p class="small muted">Das ist eine reine Vorschau mit erfundenen Daten. Eingaben bleiben nur auf diesem Gerät.</p>' : DEMO ? '<button class="secondary block" data-act="exitDemo">Demo beenden → meine Daten</button>' : '<button class="secondary block" data-act="openDemo">Demo ansehen</button>'}</div>

  <div class="card"><h2>Über die App</h2><div class="kv small"><span>Version</span><b>${L.APP_VERSION}</b><span>Speicher</span><b id="storageInfo">…</b></div>
    <p class="small"><a href="#/datenschutz">Datenschutz & Haftungsausschluss</a></p>
    <p class="small muted">Updates: Sag Claude, was du ändern willst – die neue Version wird veröffentlicht und die App lädt sie beim nächsten Öffnen mit Internet. Deine Daten bleiben dabei erhalten.</p></div>`;
};

views.datenschutz = () => `<h1>Datenschutz</h1>
  <div class="card small"><h2>Kurzfassung</h2>
  <ul><li>Diese App ist für die <b>private Nutzung</b> durch dich selbst gebaut.</li>
  <li>Alle Eingaben (Aufgaben, Training, Ernährung, Gesundheitswerte, Ziele) werden <b>ausschließlich lokal</b> im Speicher deines Geräts abgelegt. Es gibt keinen eigenen Server, kein Konto, kein Tracking, keine Cookies, keine Werbung und keine externen Schriftarten.</li>
  <li>Mit aktivierter App-Sperre werden alle Daten mit <b>AES-GCM-256</b> verschlüsselt (Schlüssel aus deinem Code via PBKDF2-SHA-256, 310.000 Iterationen). Der Code wird nirgends gespeichert.</li>
  <li><b>Hosting:</b> Die App-Dateien (nur Programmcode, keine Daten von dir) werden von einem Webhoster ausgeliefert. Dieser verarbeitet beim Laden technisch notwendig deine IP-Adresse (Server-Logfiles). Danach läuft die App offline.</li>
  <li><b>Wetter</b> (nur wenn du einen Ort festlegst): Die auf ca. 1 km gerundeten Koordinaten werden per HTTPS an Open-Meteo.com gesendet; dabei sieht der Dienst technisch bedingt deine IP-Adresse. Es werden keine weiteren Daten übertragen.</li>
  <li><b>Challenges</b>: Einladungs-Links enthalten nur deinen Spitznamen, die Challenge und deinen Zahlenwert – keine Gesundheitsdaten. Sie werden nur verschickt, wenn du selbst auf „Teilen“ tippst; der Teil nach dem # wird nicht an den Webserver übertragen.</li>
  <li><b>KI-Funktionen</b> (nur wenn du einen eigenen API-Key hinterlegst und die Funktion aktiv auslöst): Das jeweilige Foto bzw. die Anfrage wird verschlüsselt (HTTPS) direkt an die Anthropic PBC (USA) gesendet und dort verarbeitet. Fotos werden in der App nicht gespeichert. Für News werden keine persönlichen Daten übermittelt. Für die Datenverarbeitung durch Anthropic gelten deren Bedingungen für API-Kunden; nach Angaben von Anthropic werden API-Daten standardmäßig nicht zum Training von Modellen verwendet. Verzichte auf Fotos, auf denen Personen oder Patientendaten erkennbar sind.</li>
  <li><b>Keine Patientendaten</b> in diese App eintragen (ärztliche Schweigepflicht, § 203 StGB).</li>
  <li>Deine Rechte nach DSGVO (Auskunft, Löschung, Datenübertragbarkeit) übst du selbst aus: Export (Backup) und vollständige Löschung findest du in den Einstellungen.</li>
  <li>Bei rein persönlicher Nutzung fällt die Verarbeitung unter die Haushaltsausnahme (Art. 2 Abs. 2 lit. c DSGVO). Wenn du die App veröffentlichst oder anderen anbietest, brauchst du ein Impressum (§ 5 DDG) und eine vollständige Datenschutzerklärung.</li></ul></div>
  <div class="card small"><h2>Haftungsausschluss</h2><p>Trainingspläne, Kalorien- und Nährwertangaben, KI-Schätzungen und Empfehlungen sind allgemeine Richtwerte und ersetzen keine ärztliche, sportmedizinische oder ernährungsmedizinische Beratung. Vor Beginn eines Ironman-Trainings wird eine sportmedizinische Untersuchung (inkl. EKG, ggf. Belastungs-EKG/Echo) empfohlen. Bei Brustschmerz, Herzstolpern, Schwindel oder Atemnot unter Belastung: Training abbrechen und ärztlich abklären lassen.</p></div>`;


/* ---------- Erkenntnisse & Bericht ---------- */
function insightsCard(s, max = 8) {
  const ins = L.insights(s).slice(0, max);
  if (!ins.length) return '<div class="card"><h2>💡 Erkenntnisse</h2><p class="small muted">Nach 2–3 Wochen mit Check-ins, Training und Diensten findet die App hier Muster in deinen Daten, zum Beispiel wie Nachtdienste deine HRV beeinflussen.</p></div>';
  return `<div class="card insights"><div class="row between"><h2 style="margin:0">💡 Erkenntnisse</h2><span class="small muted">letzte 90 Tage</span></div>
    ${ins.map((x) => `<div class="ins"><span class="insicon">${x.icon}</span><div><b>${esc(x.title)}</b><div class="small">${esc(x.text)}</div></div></div>`).join('')}
    <p class="small muted">Zusammenhänge aus deinen eigenen Daten, keine Ursache-Wirkungs-Beweise.</p></div>`;
}
function insightOfDay(s, t) {
  const ins = L.insights(s, t); if (!ins.length) return '';
  const x = ins[(new Date(t).getDate()) % ins.length];
  return `<div class="card insights"><div class="row between"><b>💡 Erkenntnis</b><a class="small" href="#/wellbeing">alle →</a></div><div class="ins"><span class="insicon">${x.icon}</span><div><b>${esc(x.title)}</b><div class="small">${esc(x.text)}</div></div></div></div>`;
}

views.bericht = () => {
  const s = S(); const t = today(); const p = s.profile; const N = 90;
  const dates = Array.from({ length: N }, (_, i) => addDays(t, i - N + 1));
  const get = (f) => dates.map((d) => { const v = s.wellbeing[d]?.[f]; return v === undefined || v === null || v === '' ? null : +v; });
  const avg = (a) => { const x = a.filter((v) => v !== null); return x.length ? x.reduce((q, r) => q + r, 0) / x.length : null; };
  const f1 = (v) => (v === null ? '–' : n1(Math.round(v * 10) / 10)); const f0 = (v) => (v === null ? '–' : Math.round(v).toLocaleString('de-DE'));
  const row = (label, f, unit, fmt = f1, lower = false) => { const a = get(f); const all = avg(a), rec = avg(a.slice(-14)), first = avg(a.slice(0, 14)); if (all === null) return ''; const d = rec !== null && first !== null ? rec - first : null; const good = d === null || Math.abs(d) < 1e-9 ? '' : (lower ? d < 0 : d > 0) ? 'up' : 'down';
    return `<tr><td>${label}</td><td>${fmt(all)} ${unit}</td><td>${fmt(rec)} ${unit}</td><td class="${good}">${d === null ? '–' : (d > 0 ? '+' : '') + fmt(d)}</td></tr>`; };
  const vb = L.volumeBySport(s, t, 12); const tot = vb.reduce((a, w) => ({ swim: a.swim + w.swim, bike: a.bike + w.bike, run: a.run + w.run, strength: a.strength + w.strength }), { swim: 0, bike: 0, run: 0, strength: 0 });
  const ls = L.loadSeries(s, t, N); const now = ls[ls.length - 1]; const c4 = L.trainingCompliance(s, t, 28);
  const vo2 = L.currentVo2(s, t); const im = L.ironmanEstimate(s, t); const base = L.hrvBaseline(s, t);
  const fdays = dates.filter((d) => (s.foodLog[d] || []).length && d !== t); const fsum = fdays.map((d) => L.sumFood(s.foodLog[d]));
  const fav = (k) => (fsum.length ? Math.round(fsum.reduce((a, x) => a + x[k], 0) / fsum.length) : null);
  const lonDays = dates.filter((d) => L.longevityScore(s, d) >= 80).length; const dtr = L.isYmd(p.raceDate) ? L.daysBetween(t, p.raceDate) : null;
  return `<div class="noprint row between"><a href="#/mehr" class="small">‹ Zurück</a><button data-act="printReport">📄 Als PDF speichern</button></div>
  <p class="noprint small muted">iPhone: Im Druckmenü oben auf das Teilen-Symbol tippen → „In Dateien sichern“ oder direkt per Mail senden.</p>
  <div class="report">
    <div class="rhead"><div>${emblem(54)}</div><div class="grow"><div class="rkick">Gesundheits- &amp; Leistungsbericht</div><h1>${esc(p.name || 'Mein Bericht')}</h1>
      <div class="small">Zeitraum ${fmtShort(dates[0])}${dates[0].slice(0, 4)} – ${fmtShort(t)}${t.slice(0, 4)} · erstellt am ${fmtShort(t)}${t.slice(0, 4)}</div>
      <div class="small">Ziel: ${esc(p.raceName)}${dtr !== null && dtr >= 0 ? ` · ${fmtShort(p.raceDate)}${p.raceDate.slice(0, 4)} · noch ${dtr} Tage` : ''}</div></div></div>
    <div class="rkpis"><div><b>${vo2 ? n1(vo2) : '–'}</b><span>VO2max</span></div><div><b>${f0(avg(get('hrv').slice(-7)))}</b><span>HRV 7 T. (ms)</span></div><div><b>${f0(avg(get('rhr').slice(-7)))}</b><span>Ruhepuls 7 T.</span></div><div><b>${n1(Math.round((tot.swim + tot.bike + tot.run + tot.strength) * 10) / 10)} h</b><span>Training 12 Wo.</span></div></div>
    <h2>1. Vitalwerte & Erholung</h2>
    <table class="rtable"><thead><tr><th>Wert</th><th>Ø 90 Tage</th><th>Ø 14 Tage</th><th>Trend*</th></tr></thead><tbody>
      ${row('Schlafdauer', 'sleepH', 'h')}${row('Schlaf-Score', 'sleepScore', '', f0)}${row('HRV (Nacht)', 'hrv', 'ms', f0)}${row('Ruhepuls', 'rhr', 'bpm', f0, true)}${row('Body Battery', 'bodyBattery', '', f0)}${row('Training Readiness', 'trainingReadiness', '', f0)}${row('Stress (Garmin)', 'stressGarmin', '', f0, true)}${row('Schritte', 'steps', '', f0)}${row('Gewicht', 'weight', 'kg', f1, true)}${row('VO2max', 'vo2max', '', f1)}${row('SpO2', 'spo2', '%', f0)}
    </tbody></table><p class="rnote">* Ø der letzten 14 Tage minus Ø der ersten 14 Tage im Zeitraum. ${base ? `HRV-Basisbereich: ${base.lo}–${base.hi} ms.` : ''}</p>
    <div class="rgrid"><div><h3>HRV (ms)</h3>${chart(dates, [{ v: get('hrv'), color: '#1f9d55', fill: true }, { v: L.rolling(get('hrv'), 7), color: '#333', dash: true, w: 1.4 }], { band: base || undefined, h: 120 })}</div>
      <div><h3>Ruhepuls (bpm)</h3>${chart(dates, get('rhr'), { color: '#d70015', h: 120 })}</div>
      <div><h3>Schlaf (h)</h3>${chart(dates, get('sleepH'), { type: 'bar', color: '#5e5ce6', h: 120, min: 0 })}</div>
      <div><h3>VO2max</h3>${chart(dates, get('vo2max'), { color: '#c93400', h: 120 })}</div></div>
    <h2>2. Training</h2>
    <table class="rtable"><tbody>
      <tr><td>Umfang 12 Wochen</td><td colspan="3">Schwimmen ${n1(Math.round(tot.swim * 10) / 10)} h · Rad ${n1(Math.round(tot.bike * 10) / 10)} h · Laufen ${n1(Math.round(tot.run * 10) / 10)} h · Kraft ${n1(Math.round(tot.strength * 10) / 10)} h</td></tr>
      <tr><td>Planumsetzung 4 Wochen</td><td colspan="3">${c4.pct} % (${Math.round(c4.done / 60)} von ${Math.round(c4.planned / 60)} h)</td></tr>
      <tr><td>Fitness / Ermüdung / Form</td><td colspan="3">${Math.round(now.ctl)} / ${Math.round(now.atl)} / ${now.tsb > 0 ? '+' : ''}${Math.round(now.tsb)} (Session-RPE-Modell)</td></tr>
      ${vo2 ? `<tr><td>Laufprognosen</td><td colspan="3">${L.racePredictions(vo2).map((x) => `${x.name} ${L.fmtDur(x.sec)}`).join(' · ')}</td></tr>` : ''}
      ${im.total ? `<tr><td>Ironman-Prognose</td><td colspan="3"><b>${L.fmtDur(im.total)}</b> (Schwimmen ${L.fmtDur(im.swim)} · Rad ${L.fmtDur(im.bike)} · Laufen ${L.fmtDur(im.run)} · Wechsel ${L.fmtDur(im.trans)})</td></tr>` : ''}
    </tbody></table>
    <h3>Wochenumfang nach Sportart (h)</h3>${stackChart(vb.map((w) => fmtShort(w.ws).slice(0, 6)), vb.map((w) => [w.swim, w.bike, w.run, w.strength]), ['#32ade6', '#ff9500', '#ff3b30', '#8e8e93'], { h: 130 })}${legend([['#32ade6', 'Schwimmen'], ['#ff9500', 'Rad'], ['#ff3b30', 'Laufen'], ['#8e8e93', 'Kraft']])}
    <h2>3. Ernährung</h2>
    <table class="rtable"><tbody>
      <tr><td>Erfasste Tage</td><td colspan="3">${fdays.length} von ${N}</td></tr>
      ${fsum.length ? `<tr><td>Ø pro Tag</td><td colspan="3">${fav('kcal').toLocaleString('de-DE')} kcal · ${fav('p')} g Protein · ${fav('c')} g KH · ${fav('f')} g Fett · ${fav('fib')} g Ballaststoffe</td></tr>` : ''}
      <tr><td>Longevity-Tage (≥ 80 %)</td><td colspan="3">${lonDays}</td></tr>
      ${L.prefList(p.likes).length || L.prefList(p.exclude).length ? `<tr><td>Vorlieben</td><td colspan="3">❤️ ${esc(L.prefList(p.likes).join(', ') || '–')} · 🚫 ${esc(L.prefList(p.exclude).join(', ') || '–')}</td></tr>` : ''}
    </tbody></table>
    <h2>4. Ziele</h2>
    <table class="rtable"><tbody>${s.goals.map((g0) => { const g = goalWithAuto(g0); return `<tr><td>${esc(g.title)}</td><td colspan="2">${g.krs.map((k) => `${esc(k.title)}: ${n1(k.current)}/${n1(k.target)}`).join(' · ')}</td><td><b>${L.goalProgress(g)} %</b></td></tr>`; }).join('')}</tbody></table>
    <h2>5. Erkenntnisse</h2>
    ${L.insights(s, t).map((x) => `<div class="ins"><span class="insicon">${x.icon}</span><div><b>${esc(x.title)}</b><div class="small">${esc(x.text)}</div></div></div>`).join('') || '<p class="small">Noch zu wenige Daten.</p>'}
    <p class="rnote">Datenquelle: eigene Eingaben${Object.values(s.wellbeing).some((w) => w.src === 'garmin' || w.src === 'import') ? ' und importierte Garmin-Werte' : ''}. Prognosen sind Modellrechnungen. Dieser Bericht ersetzt keine ärztliche oder sportmedizinische Untersuchung.${DEMO ? ' <b>Demo mit erfundenen Beispieldaten.</b>' : ''}</p>
  </div>`;
};

/* ---------- Verletzungen ---------- */
function injuryMini(s, d) {
  const inj = L.activeInjuries(s, d); if (!inj.length) return '';
  return `<div class="card injury"><div class="row between"><b>🩹 ${inj.map((x) => esc(x.part + (x.side ? ' ' + x.side : ''))).join(', ')}</b><a class="small" href="#/verletzungen">verwalten →</a></div>
    <div class="small">${inj.map((x) => { const p = x.pain?.[d] ?? lastPain(x); return `${esc(x.part)}: Schmerz ${p ?? '–'}/10${x.avoid?.length ? ' · pausiert: ' + x.avoid.map((a) => L.SPORT_NAMES[a]).join(', ') : ''}`; }).join('<br>')}</div>
    <div class="small muted">Betroffene Einheiten sind automatisch durch schonende Alternativen ersetzt.</div></div>`;
}
const lastPain = (x) => { const k = Object.keys(x.pain || {}).sort().pop(); return k ? x.pain[k] : null; };
views.verletzungen = () => {
  const s = S(); const t = today(); const act = s.injuries.filter((x) => !x.healed || x.healed > t); const old = s.injuries.filter((x) => x.healed && x.healed <= t);
  const sports = ['swim', 'bike', 'run', 'strength'];
  const item = (x) => { const dates = Array.from({ length: 21 }, (_, i) => addDays(t, i - 20)); const pv = dates.map((d) => (x.pain?.[d] ?? null)); const p = x.pain?.[t] ?? lastPain(x) ?? 0;
    return `<div class="card injury"><div class="row between"><h2 style="margin:0">🩹 ${esc(x.part)}${x.side ? ' · ' + esc(x.side) : ''}</h2><span class="pill ${p >= 5 ? 'warn' : ''}">seit ${L.daysBetween(x.from, t) + 1} T.</span></div>
      ${x.note ? `<p class="small">${esc(x.note)}</p>` : ''}
      <div class="wi"><div class="row between"><label for="pain-${x.id}">Schmerz heute</label><b id="pain-${x.id}-v">${p}/10</b></div><input type="range" id="pain-${x.id}" min="0" max="10" step="1" value="${p}" data-change="pain" data-id="${x.id}"></div>
      ${pv.filter((v) => v !== null).length >= 2 ? chart(dates, pv, { color: '#ff9f0a', h: 80, min: 0, max: 10 }) : ''}
      <div class="small">Pausiert: ${sports.map((sp) => `<label class="chk"><input type="checkbox" data-change="injAvoid" data-id="${x.id}" data-sp="${sp}" ${x.avoid?.includes(sp) ? 'checked' : ''}> ${L.SPORT_NAMES[sp]}</label>`).join(' ')}</div>
      <div class="btnrow"><button class="secondary" data-act="injHeal" data-id="${x.id}">✅ Ausgeheilt</button><button class="ghost small" data-act="injDel" data-id="${x.id}">Löschen</button></div></div>`; };
  return `<h1>Verletzungen</h1><p class="sub">Trag ein, was zwickt: Der Trainingsplan ersetzt betroffene Einheiten automatisch durch schonende Alternativen.</p>
  ${act.map(item).join('') || '<div class="card"><p>Keine aktive Verletzung 💪</p></div>'}
  <div class="card"><h2>Neue Verletzung</h2><form data-form="addInjury">
    <label>Körperstelle<select name="part" data-change="injPart">${L.INJURY_PARTS.map(([pn]) => `<option>${esc(pn)}</option>`).join('')}</select></label>
    <div class="grid2"><label>Seite<select name="side"><option value="">–</option><option>links</option><option>rechts</option><option>beidseitig</option></select></label><label>Seit<input type="date" name="from" value="${t}" max="${t}"></label></div>
    <label>Schmerz (0–10)<input type="range" name="pain" min="0" max="10" value="3"></label>
    <div class="small">Pausieren: ${sports.map((sp) => `<label class="chk"><input type="checkbox" name="avoid" value="${sp}" ${sp === 'run' ? 'checked' : ''}> ${L.SPORT_NAMES[sp]}</label>`).join(' ')}</div>
    <label>Notiz<input name="note" maxlength="140" placeholder="z. B. Schmerz nach langem Lauf, Physio Do."></label>
    <button class="block mt">Eintragen</button></form></div>
  <div class="card"><h2>Faustregeln</h2><ul class="small"><li>Schmerz bis 3/10 beim Training, der am nächsten Morgen nicht schlimmer ist: meist okay.</li><li>Schmerz über 3/10 oder Hinken: Einheit abbrechen.</li><li>Keine Besserung nach 1–2 Wochen, Schwellung oder Nachtschmerz: ärztlich/physiotherapeutisch abklären lassen.</li></ul></div>
  ${old.length ? `<div class="card"><h2>Ausgeheilt</h2><ul class="list">${old.map((x) => `<li class="item"><div class="t"><div class="title">${esc(x.part)}${x.side ? ' · ' + esc(x.side) : ''}</div><div class="small muted">${fmtShort(x.from)}${x.from.slice(0, 4)} – ${fmtShort(x.healed)}${x.healed.slice(0, 4)}</div></div><button class="ghost small" data-act="injDel" data-id="${x.id}">✕</button></li>`).join('')}</ul></div>` : ''}`;
};

/* ---------- Challenges ---------- */
function boardHtml(s, c, t) {
  return L.challengeBoard(s, c, t).map((r) => `<div class="brow ${r.me ? 'me' : ''}"><span class="rank">${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank + '.'}</span><div class="grow"><div class="row between small"><b>${esc(r.name)}${r.me ? ' (du)' : ''}</b><span>${n1(r.value)} · <b>${r.pct} %</b></span></div><div class="bbar"><i style="--w:${r.pct}%"></i></div>${!r.me && r.at ? `<div class="tiny muted">Stand ${fmtShort(r.at)}</div>` : ''}</div></div>`).join('');
}
function challengeMini(s, t) {
  const c = (s.challenges || []).find((x) => x.start <= t && x.end >= t); if (!c) return '';
  const b = L.challengeBoard(s, c, t); const me = b.find((r) => r.me); const m = L.CHALLENGE_METRICS[c.metric];
  return `<div class="card chall"><div class="row between"><b>${m.icon} ${esc(c.title)}</b><a class="small" href="#/challenges">alle →</a></div>
    <div class="row">${ring(me.pct, '', { size: 58, color: 'var(--accent2)' })}<div class="grow"><div class="big">Platz ${me.rank} von ${b.length}</div><div class="small muted">noch ${L.daysBetween(t, c.end) + 1} Tage · ${n1(me.value)} / ${n1(c.target)} ${esc(m.unit)}</div></div></div></div>`;
}
views.challenges = () => {
  const s = S(); const t = today(); const nick = s.settings.nick || s.profile.name || '';
  const act = s.challenges.filter((c) => c.end >= t); const done = s.challenges.filter((c) => c.end < t);
  const card = (c) => { const m = L.CHALLENGE_METRICS[c.metric]; const left = L.daysBetween(t, c.end) + 1; const started = c.start <= t;
    return `<div class="card chall"><div class="row between"><h2 style="margin:0">${m.icon} ${esc(c.title)}</h2><span class="pill">${!started ? 'startet ' + fmtShort(c.start) : left > 0 ? 'noch ' + left + ' T.' : 'beendet'}</span></div>
      <div class="small muted">Ziel ${n1(c.target)} ${esc(m.unit)} · ${fmtShort(c.start)} – ${fmtShort(c.end)}</div>
      <div class="board">${boardHtml(s, c, t)}</div>
      <div class="btnrow"><button data-act="shareChallenge" data-id="${c.id}">📤 Einladen / Stand teilen</button><button class="ghost small" data-act="delChallenge" data-id="${c.id}">Löschen</button></div></div>`; };
  return `<h1>Challenges</h1><p class="sub">Fordere Freunde heraus – ganz ohne Konto und Server.</p>
  <div class="card"><h2>So funktioniert's</h2><ol class="small"><li>Challenge starten und per WhatsApp/iMessage teilen.</li><li>Freunde öffnen den Link in ihrer App und treten bei.</li><li>Jeder teilt ab und zu seinen Stand (gleicher Knopf) – die Rangliste aktualisiert sich bei allen.</li></ol>
    <p class="small muted">Im Link stehen nur dein Spitzname, die Challenge und deine Zahl. Keine Gesundheitsdaten, kein Server.</p>
    <form data-form="nick" class="row"><input name="nick" value="${esc(nick)}" maxlength="24" placeholder="Dein Spitzname" class="grow"><button class="secondary">Speichern</button></form></div>
  ${act.map(card).join('')}
  <div class="card"><h2>Neue Challenge</h2><ul class="list">${L.CHALLENGE_TEMPLATES.map((x, i) => `<li class="item"><div class="t"><div class="title">${L.CHALLENGE_METRICS[x.metric].icon} ${esc(x.title)}</div><div class="small muted">${x.days} Tage ab heute</div></div><button class="secondary small" data-act="newChallenge" data-i="${i}">Starten</button></li>`).join('')}</ul></div>
  ${done.length ? `<div class="card"><h2>Beendet</h2>${done.map((c) => { const b = L.challengeBoard(s, c, t); const me = b.find((r) => r.me); return `<div class="row between small"><span>${esc(c.title)}</span><b>${me.rank <= 3 ? ['🥇', '🥈', '🥉'][me.rank - 1] : me.rank + '.'} · ${me.pct} %</b></div>`; }).join('')}</div>` : ''}`;
};
views.join = () => {
  const code = new URLSearchParams(location.hash.split('?')[1] || '').get('c'); const c = code ? L.decodeChallenge(code) : null;
  if (!c) return '<h1>Challenge</h1><div class="card"><p>Dieser Link ist ungültig oder beschädigt.</p><a href="#/challenges">Zu den Challenges</a></div>';
  ui.joinCode = code; const m = L.CHALLENGE_METRICS[c.metric]; const exists = S().challenges.some((x) => x.id === c.id);
  return `<h1>Challenge-Einladung</h1><div class="card chall"><h2>${m.icon} ${esc(c.title)}</h2><div class="small muted">Ziel ${n1(c.target)} ${esc(m.unit)} · ${fmtShort(c.start)} – ${fmtShort(c.end)}</div>
    <div class="board">${c.people.map((p) => `<div class="row between small"><b>${esc(p.name)}</b><span>${n1(p.value)} ${esc(m.unit)}</span></div>`).join('')}</div>
    <button class="block mt" data-act="joinChallenge">${exists ? 'Stände aktualisieren' : 'Beitreten'}</button><p class="small muted">Dein Wert wird aus deinen eigenen Daten berechnet und erst geteilt, wenn du selbst auf „Teilen“ tippst.</p></div>`;
};

/* ---------- Render & Router ---------- */
function route() { return (location.hash.replace(/^#\/?/, '') || 'heute').split('?')[0]; }

export function render() {
  if (!S()) return;
  resetDates();
  let r = route(); if (!views[r]) r = 'heute';
  const y = window.scrollY; const same = render.last === r; render.last = r;
  main().innerHTML = views[r]();
  const top = PARENT[r] || r;
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === top));
  document.title = (MORE.find((m) => m[0] === r)?.[2] || TABS.find((t) => t[0] === r)?.[1] || 'Heute') + (DEMO_ONLY ? ' · IronLife' : ' · Lebens-App');
  window.scrollTo(0, same ? y : 0);
  if (!same) animateNumbers();
  if (r === 'einstellungen') storageInfo();
}

function animateNumbers() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const els = [...document.querySelectorAll('.pring b')]; const t0 = performance.now();
  const items = els.map((b) => { const n = b.firstChild; const v = n && n.nodeType === 3 ? parseInt(n.textContent, 10) : NaN; return isNaN(v) ? null : [n, v]; }).filter(Boolean);
  document.querySelectorAll('.pring').forEach((el) => el.classList.add('anim'));
  const step = (now) => { const k = Math.min(1, (now - t0) / 900); const e = 1 - Math.pow(1 - k, 3); for (const [n, v] of items) n.textContent = String(Math.round(v * e)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

async function storageInfo() {
  const el = $('#storageInfo'); if (!el) return;
  let txt = `${Math.round(((localStorage.getItem(KEY_PLAIN) || localStorage.getItem(KEY_ENC) || '').length / 1024) * 10) / 10} KB`;
  try { if (navigator.storage?.persisted) txt += (await navigator.storage.persisted()) ? ' · dauerhaft' : ' · Standard'; } catch { /* egal */ }
  el.textContent = txt;
}

/* ---------- Aktionen ---------- */
const A = {};
const findTask = (id) => S().tasks.find((t) => t.id === id);

A.go = (el) => { location.hash = '#/' + el.dataset.to; };
A.seg = (el) => { ui[el.dataset.k] = el.dataset.v; render(); };
A.loadWeather = () => loadWeather(true);
A.delWeatherLoc = () => { S().settings.weatherLoc = null; S().weather = null; commit(); };
A.wxGeo = () => {
  if (!navigator.geolocation) { toast('Standort wird nicht unterstützt'); return; }
  navigator.geolocation.getCurrentPosition((p) => {
    S().settings.weatherLoc = { name: 'Mein Standort', lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 };
    S().weather = null; commit(); toast('Standort gespeichert'); loadWeather(true);
  }, () => toast('Standort nicht freigegeben – Stadt eintippen geht auch.', 3500), { maximumAge: 3600000, timeout: 10000 });
};
function setPref(v, kind) {
  const p = S().profile; v = String(v || '').replace(/[,;\n]/g, ' ').trim().slice(0, 40); if (!v) return;
  const lo = v.toLowerCase(); const strip = (arr) => arr.filter((x) => x.toLowerCase() !== lo);
  let likes = strip(L.prefList(p.likes)), no = strip(L.prefList(p.exclude));
  if (kind === 'like') likes.push(v); else if (kind === 'nope') no.push(v);
  p.likes = likes.join(', '); p.exclude = no.join(', '); ui.mealDraft = null; commit();
}
A.prefDel = (el) => setPref(el.dataset.v, null);
A.prefCycle = (el) => { ui.prefsOpen = true; const p = S().profile; const v = el.dataset.v.toLowerCase(); const st = L.prefList(p.likes).some((x) => x.toLowerCase() === v) ? 'like' : L.prefList(p.exclude).some((x) => x.toLowerCase() === v) ? 'nope' : ''; setPref(el.dataset.v, st === '' ? 'like' : st === 'like' ? 'nope' : null); };
A.addWorkGoal = (el) => {
  const t = WORK_GOALS[+el.dataset.i]; if (!t) return;
  S().goals.push({ id: L.uid(), title: t.title, area: 'arbeit', deadline: '2027-12-31', krs: t.krs.map(([title, current, target, unit, auto]) => ({ id: uid(), title, current, target, unit, ...(auto ? { auto } : {}) })) });
  toast('Ziel angelegt'); commit();
};
A.sheetClose = () => closeSheet();
A.injHeal = (el) => { const x = S().injuries.find((i) => i.id === el.dataset.id); if (!x) return; x.healed = today(); toast('Gute Besserung geschafft 💪 Plan läuft wieder normal'); commit(); };
A.injDel = (el) => { if (!confirm('Verletzung löschen?')) return; const s = S(); s.injuries = s.injuries.filter((i) => i.id !== el.dataset.id); commit(); };
A.newChallenge = (el) => { const s = S(); const x = L.CHALLENGE_TEMPLATES[+el.dataset.i]; const t = today();
  s.challenges.unshift({ id: Math.random().toString(36).slice(2, 10), title: x.title, metric: x.metric, target: x.target, start: t, end: addDays(t, x.days - 1), people: [] }); toast('Challenge gestartet – jetzt Freunde einladen'); commit(); };
A.delChallenge = (el) => { if (!confirm('Challenge löschen?')) return; const s = S(); s.challenges = s.challenges.filter((c) => c.id !== el.dataset.id); commit(); };
A.shareChallenge = async (el) => {
  const s = S(); const c = s.challenges.find((x) => x.id === el.dataset.id); if (!c) return;
  if (!s.settings.nick && !s.profile.name) { toast('Bitte zuerst einen Spitznamen speichern'); return; }
  const url = location.origin + location.pathname + location.search + '#/join?c=' + L.encodeChallenge(s, c);
  const me = L.challengeBoard(s, c).find((r) => r.me); const text = `${L.CHALLENGE_METRICS[c.metric].icon} ${c.title} – ich steh bei ${me.pct} %. Machst du mit?`;
  try { if (navigator.share) { await navigator.share({ title: c.title, text, url }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + ' ' + url); toast('Link kopiert – jetzt in WhatsApp/iMessage einfügen'); }
  catch { openSheet(`<h2>Link teilen</h2><textarea readonly rows="5" style="width:100%">${esc(url)}</textarea><button class="block mt" data-act="sheetClose">Fertig</button>`); }
};
A.joinChallenge = () => { const c = L.decodeChallenge(ui.joinCode || ''); if (!c) return; const s = S(); L.mergeChallenge(s, c); toast('Challenge übernommen 🏆'); commit(); location.hash = '#/challenges'; };
A.waterAdd = (el) => { const s = S(); const t = today(); s.water[t] = Math.max(0, Math.min(40, (s.water[t] || 0) + +el.dataset.n)); if (+el.dataset.n > 0) toast(`💧 +${+el.dataset.n * 250} ml`); commit(); };
A.water = (el) => { const s = S(); const t = today(); const n = +el.dataset.n; s.water[t] = (s.water[t] || 0) === n ? n - 1 : n; commit(); };
A.feelSuggest = () => {
  const rd = L.readiness(S(), ui.sportDate); const sug = L.feelSuggestion(feelValues(), rd?.score);
  const el = $('#fe-level'); if (!el) return; el.value = L.ADJUST_STEPS.findIndex(([x]) => Math.abs(x - sug.factor) < 0.001); I.feelLevel(el);
};
A.feelSave = (el) => {
  const s = S(); const d = el.dataset.date; const f = L.ADJUST_STEPS[+($('#fe-level')?.value ?? 3)][0];
  s.trainingAdjust = s.trainingAdjust || {}; s.trainingAdjust[d] = { ...feelValues(), factor: f };
  toast(f === 1 ? 'Plan bleibt wie geplant' : f <= 0 ? 'Heute Ruhetag – gute Entscheidung' : `Plan auf ${Math.round(f * 100)} % angepasst`); commit();
};
A.feelReset = (el) => { const s = S(); delete s.trainingAdjust?.[el.dataset.date]; toast('Originalplan wiederhergestellt'); commit(); };
A.whatIfReset = () => { render(); };
A.printReport = () => { try { window.print(); } catch { toast('Drucken wird hier nicht unterstützt'); } };
A.goStats = () => { ui.sportSeg = 'stats'; location.hash = '#/sport'; render(); };
A.planerGo = () => { ui.foodSeg = 'planer'; location.hash = '#/essen'; };
A.toggleTask = (el) => {
  const t = findTask(el.dataset.id); if (!t) return; const d = el.dataset.date;
  t.doneDates = t.doneDates || [];
  const i = t.doneDates.indexOf(d); if (i >= 0) t.doneDates.splice(i, 1); else t.doneDates.push(d);
  if (t.doneDates.length > 400) t.doneDates = t.doneDates.slice(-400);
  commit();
};
A.toggleHabit = (el) => {
  const h = S().habits.find((x) => x.id === el.dataset.id); if (!h) return; const d = el.dataset.date;
  h.doneDates = h.doneDates || []; const i = h.doneDates.indexOf(d);
  if (i >= 0) h.doneDates.splice(i, 1); else { h.doneDates.push(d); const st = L.habitStreak(h, d); if ([7, 21, 30, 66, 100].includes(st)) toast(`🔥 ${st} Tage am Stück – stark!`); }
  commit();
};
A.toggleSession = (el) => {
  const s = S(); const d = el.dataset.date; const i = el.dataset.i;
  const log = s.trainingLog[d] || (s.trainingLog[d] = {});
  if (log[i]?.done) delete log[i]; else log[i] = { ...(log[i] || {}), done: true };
  if (!Object.keys(log).length) delete s.trainingLog[d];
  commit();
};
A.logSession = (el) => {
  const d = el.dataset.date; const i = el.dataset.i; const s = S();
  const sess = L.planForDate(s, d).sessions[+i]; const log = s.trainingLog[d]?.[i] || {};
  openSheet(`<h2>${esc(sess?.title || 'Einheit')}</h2><form data-form="sessionLog" data-date="${d}" data-i="${i}">
    <div class="grid2"><div><label>Tatsächliche Dauer (min)</label><input name="min" inputmode="numeric" value="${esc(log.min || sess?.min || '')}"></div>
    <div><label>Anstrengung (RPE 1–10)</label><select name="rpe"><option value="">–</option>${Array.from({ length: 10 }, (_, k) => opt(k + 1, k + 1, log.rpe)).join('')}</select></div></div>
    <label>Notiz (Gefühl, Distanz, Puls …)</label><textarea name="note" data-noautofocus="1">${esc(log.note || '')}</textarea>
    <button class="block mt">Als erledigt speichern</button></form>`);
};
A.swapSheet = (el) => {
  const d = el.dataset.date; const s = S();
  const opts = []; for (let k = -3; k <= 3; k++) { if (!k) continue; const o = addDays(d, k); const pl = L.basePlan(s, o).sessions.map((x) => x.title).join(', '); opts.push(`<li class="item" data-act="doSwap" data-a="${d}" data-b="${o}"><div class="t"><div class="title">${fmtDate(o)}</div><div class="small muted">${esc(pl)}</div></div><span>⇄</span></li>`); }
  openSheet(`<h2>Training von ${fmtDate(d)} tauschen mit …</h2><ul class="list">${opts.join('')}</ul>${s.trainingSwaps[d] ? `<button class="secondary block mt" data-act="undoSwap" data-a="${d}">Tausch rückgängig</button>` : ''}`);
};
A.doSwap = (el) => { L.swapTraining(S(), el.dataset.a, el.dataset.b); closeSheet(); toast('Trainingstage getauscht'); commit(); };
A.undoSwap = (el) => { const s = S(); const a = el.dataset.a; const b = s.trainingSwaps[a]; if (b) L.swapTraining(s, a, b); closeSheet(); commit(); };
A.gotoSportDay = (el) => { ui.sportDate = el.dataset.date; ui.sportSeg = 'plan'; render(); };
A.dayNav = (el) => {
  const key = { sport: 'sportDate', food: 'foodDate', wb: 'wbDate' }[el.dataset.kind];
  const dd = +el.dataset.d; ui[key] = dd === 0 ? today() : addDays(ui[key], dd); render();
};
A.calMonth = (el) => {
  const [y, m] = ui.calMonth.split('-').map(Number); const dt = new Date(y, m - 1 + +el.dataset.d, 1);
  ui.calMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; render();
};
A.calSel = (el) => { ui.selDate = el.dataset.date; if (ui.selDate.slice(0, 7) !== ui.calMonth) ui.calMonth = ui.selDate.slice(0, 7); render(); };
A.workWeek = (el) => { ui.workWeek = addDays(ui.workWeek, +el.dataset.d); render(); };
A.copyWeek = () => {
  const s = S(); for (let i = 0; i < 7; i++) { const d = addDays(ui.workWeek, i); const n = addDays(d, 7); if (s.shifts[d]) s.shifts[n] = s.shifts[d]; else delete s.shifts[n]; }
  ui.workWeek = addDays(ui.workWeek, 7); toast('Dienste kopiert'); commit();
};

function taskSheet(t, date, area) {
  const isNew = !t; t = t || { title: '', area: area || 'allgemein', date, recur: 'none', time: '' };
  openSheet(`<h2>${isNew ? 'Neue Aufgabe' : 'Aufgabe bearbeiten'}</h2><form data-form="task" data-id="${isNew ? '' : t.id}">
    <input name="title" value="${esc(t.title)}" placeholder="Was ist zu tun?" required>
    <div class="grid2"><div><label>Bereich</label><select name="area">${Object.entries(AREAS).map(([k, v]) => opt(k, v, t.area)).join('')}</select></div>
    <div><label>Uhrzeit (optional)</label><input type="time" name="time" value="${esc(t.time || '')}"></div>
    <div><label>${t.recur && t.recur !== 'none' ? 'Startdatum' : 'Datum'}</label><input type="date" name="date" value="${esc(t.date)}" required></div>
    <div><label>Wiederholen</label><select name="recur">${opt('none', 'nicht', t.recur)}${opt('daily', 'täglich', t.recur)}${opt('weekdays', 'Mo–Fr', t.recur)}${opt('weekly', 'wöchentlich', t.recur)}${opt('monthly', 'monatlich', t.recur)}</select></div></div>
    <button class="block mt">${isNew ? 'Hinzufügen' : 'Speichern'}</button>
    ${isNew ? '' : `<div class="btnrow"><button type="button" class="danger grow" data-act="delTask" data-id="${t.id}">Löschen${t.recur !== 'none' ? ' (ganze Serie)' : ''}</button>${t.recur !== 'none' ? `<button type="button" class="secondary grow" data-act="endSeries" data-id="${t.id}">Serie ab morgen beenden</button>` : ''}</div>`}
  </form>`);
}
A.addTask = (el) => taskSheet(null, el.dataset.date || today(), el.dataset.area);
A.editTask = (el) => { const t = findTask(el.dataset.id); if (t) taskSheet(t); };
A.delTask = (el) => { if (!confirm('Aufgabe wirklich löschen?')) return; const s = S(); s.tasks = s.tasks.filter((t) => t.id !== el.dataset.id); closeSheet(); commit(); };
A.endSeries = (el) => { const t = findTask(el.dataset.id); if (!t) return; t.until = today(); closeSheet(); toast('Serie endet heute'); commit(); };

// Ernährung
function foodSearchHtml(q) {
  q = (q || '').toLowerCase().trim();
  const list = Object.entries(FOODS).filter(([, f]) => !q || f.name.toLowerCase().includes(q)).slice(0, 40);
  return list.map(([k, f]) => `<li class="item" data-act="pickFood" data-k="${k}"><div class="t"><div class="title">${esc(f.name)}</div><div class="small muted">${f.kcal} kcal · P ${f.p} · KH ${f.c} · F ${f.f} je 100 ${f.unit === 'ml' ? 'ml' : 'g'}</div></div><span class="muted">›</span></li>`).join('') || '<li class="muted">Nichts gefunden – nutze „Manuell“.</li>';
}
A.addFood = () => {
  openSheet(`<h2>Lebensmittel hinzufügen</h2><p class="small muted">für ${fmtDate(ui.foodDate)}</p><input id="foodQ" placeholder="Suchen, z. B. Hafer, Banane, Lachs" data-input="foodSearch" autocomplete="off"><ul class="list mt" id="foodList">${foodSearchHtml('')}</ul>
  <button class="secondary block mt" data-act="manualFood">✎ Eigene Werte eingeben</button>`);
};
A.pickFood = (el) => {
  const f = FOODS[el.dataset.k]; if (!f) return;
  const unitLbl = f.unit === 'ml' ? 'ml' : 'g';
  openSheet(`<h2>${esc(f.name)}</h2><form data-form="foodAmount" data-k="${el.dataset.k}">
    <label>Menge in ${unitLbl}${f.pieceG ? ` (1 Stück ≈ ${f.pieceG} g)` : ''}</label><input name="g" inputmode="decimal" value="${f.portion}">
    ${f.pieceG ? `<div class="btnrow">${[1, 2, 3].map((n) => `<button type="button" class="secondary small" data-act="setAmount" data-v="${n * f.pieceG}">${n} Stk</button>`).join('')}</div>` : ''}
    <button class="block mt">Hinzufügen</button></form>`);
};
A.setAmount = (el) => { const i = el.closest('form').querySelector('[name=g]'); i.value = el.dataset.v; };
A.manualFood = () => {
  openSheet(`<h2>Eigene Werte</h2><form data-form="foodManual"><input name="name" placeholder="Bezeichnung (z. B. Kantine: Schnitzel mit Pommes)" required>
  <div class="grid3"><div><label>kcal</label><input name="kcal" inputmode="numeric" required></div><div><label>Protein g</label><input name="p" inputmode="decimal"></div><div><label>KH g</label><input name="c" inputmode="decimal"></div><div><label>Fett g</label><input name="f" inputmode="decimal"></div><div><label>Ballastst. g</label><input name="fib" inputmode="decimal"></div><div><label>Menge g</label><input name="grams" inputmode="numeric"></div></div>
  <button class="block mt">Hinzufügen</button></form>`);
};
A.delFood = (el) => { const arr = S().foodLog[ui.foodDate] || []; arr.splice(+el.dataset.i, 1); if (!arr.length) delete S().foodLog[ui.foodDate]; commit(); };
function addFoodEntry(date, e) {
  const s = S(); (s.foodLog[date] = s.foodLog[date] || []).push({ id: uid(), time: new Date().toTimeString().slice(0, 5), ...e });
}
A.eatRecipe = (el) => {
  const r = L.findRecipe(S(), el.dataset.id); if (!r) return; const m = L.recipeMacros(r);
  addFoodEntry(ui.foodDate, { name: r.name, grams: 0, kcal: m.kcal, p: m.p, c: m.c, f: m.f, fib: m.fib, src: 'rezept' }); closeSheet(); toast(`Eingetragen (${fmtShort(ui.foodDate)})`); commit();
};
A.showRecipe = (el) => {
  const s = S(); const r = L.findRecipe(s, el.dataset.id); if (!r) return; const m = L.recipeMacros(r);
  const ing = r.ing.map((i) => { if (!Array.isArray(i)) return `<li>${esc(i.q || '')} ${esc(i.n)}</li>`; const x = L.friendlyAmount(i[0], i[1]); return `<li><b>${esc(x.amount)}</b> ${esc(x.name)}${x.hint ? ` <span class="muted">(${esc(x.hint)})</span>` : ''}</li>`; }).join('');
  openSheet(`<h2>${esc(r.name)}</h2><div class="row wrap"><span class="pill">${r.min} min</span><span class="pill">${esc(r.diet)}</span>${r.carb === 'hoch' ? '<span class="pill warn">KH-reich</span>' : ''}</div>
  <div class="kv mt"><span>Pro Portion</span><b>${m.kcal} kcal</b><span>Protein</span><b>${m.p} g</b><span>Kohlenhydrate</span><b>${m.c} g</b><span>Fett</span><b>${m.f} g</b><span>Ballaststoffe</span><b>${m.fib} g</b></div>
  <h3>Zutaten (1 Portion)</h3><ul class="small">${ing}</ul><h3>Zubereitung</h3><p class="small">${esc(r.steps)}</p>
  <button class="secondary block mt" data-act="eatRecipe" data-id="${esc(r.id)}">Heute gegessen → Tagebuch</button>`);
};
A.delRecipe = (el) => { const s = S(); s.customRecipes = s.customRecipes.filter((r) => r.id !== el.dataset.id); commit(); };
A.lvToggle = (el) => { const s = S(); const l = s.longevity[ui.foodDate] || (s.longevity[ui.foodDate] = {}); l[el.dataset.k] = !l[el.dataset.k]; commit(); };
A.lvCount = (el) => { const s = S(); const l = s.longevity[ui.foodDate] || (s.longevity[ui.foodDate] = {}); l[el.dataset.k] = clamp((+l[el.dataset.k] || 0) + +el.dataset.d, 0, 12); commit(); };
function addCraving(v) {
  const s = S(); v = String(v || '').replace(/[<>]/g, '').trim().slice(0, 30); if (!v) return;
  const ws = L.weekStart(today()); if (!s.cravings || s.cravings.week !== ws) s.cravings = { week: ws, items: [] };
  if (!s.cravings.items.some((x) => x.toLowerCase() === v.toLowerCase())) s.cravings.items.push(v);
  if (s.cravings.items.length > 8) s.cravings.items.shift();
  if (ui.mealDraft) { ui.mealDraft = L.suggestMealPlan(s, ui.mealDraft[0].date, ui.mealDraft.length, ui.mealSeed); }
  toast(L.unmatchedCravings(s).includes(v) ? `😋 ${v} – noch kein Rezept, die KI kann eins erstellen` : `😋 ${v} – kommt in deine Vorschläge`); commit();
}
A.craveAdd = (el) => addCraving(el.dataset.v);
A.craveDel = (el) => { const s = S(); if (!s.cravings) return; s.cravings.items = s.cravings.items.filter((x) => x !== el.dataset.v); if (ui.mealDraft) ui.mealDraft = L.suggestMealPlan(s, ui.mealDraft[0].date, ui.mealDraft.length, ui.mealSeed); commit(); };
A.craveAi = (el) => { const fd = new FormData(); fd.set('wish', `${el.dataset.v} – gesund, passend zu Ironman-Training und Longevity`); F.aiRecipe(fd); };
A.alarmHelp = () => openSheet(`<h2>⏰ Wecker mit einem Tipp</h2>
  <p class="small">Web-Apps dürfen den iPhone-Wecker nicht direkt stellen. Mit einem Kurzbefehl geht es trotzdem mit einem Tipp – einmalig 1 Minute einrichten:</p>
  <ol class="small">
    <li>App <b>Kurzbefehle</b> öffnen → oben rechts <b>+</b>.</li>
    <li><b>Aktion hinzufügen</b> → suchen nach <b>„Wecker erstellen“</b> (bei manchen iOS-Versionen „Wecker hinzufügen“) → antippen.</li>
    <li>Im Feld <b>Uhrzeit</b> auf die Zeit tippen → <b>Variable auswählen</b> → <b>„Kurzbefehleingabe“</b>.</li>
    <li>Optional: Beschriftung „Dienst“ eintragen.</li>
    <li>Oben auf den Namen tippen → umbenennen in genau <b>${ALARM_SHORTCUT}</b> → <b>Fertig</b>.</li>
  </ol>
  <p class="small">Danach stellt „⏰ Wecker stellen“ den Wecker automatisch auf die empfohlene Zeit. Beim ersten Mal fragt iOS einmal, ob der Kurzbefehl laufen darf.</p>
  <a class="btn secondary block mt" href="shortcuts://">Kurzbefehle-App öffnen</a>
  <a class="btn secondary block mt" href="clock-alarm://">Nur Wecker-App öffnen</a>
  <p class="small muted">Funktioniert nur auf iPhone/iPad. Der Kurzbefehl läuft lokal auf deinem Gerät, es werden keine Daten gesendet.</p>`);
A.ringCheck = (el) => { const fn = el.dataset.fn; if (!['toggleSession', 'toggleTask', 'toggleHabit'].includes(fn)) return; A[fn](el); A.ringInfo({ dataset: { k: 'heute' } }, true); };
A.ringInfo = (el, replace = false) => {
  const s = S(); const t = today(); const k = el.dataset.k; const mb = (pc, color = 'var(--accent)') => `<div class="bbar"><i style="--w:${clamp(Math.round(pc), 0, 100)}%;background:${color}"></i></div>`;
  let html = '';
  if (k === 'heute') {
    const pr = L.dayProgress(s, t); const open = pr.items.filter((x) => !x.done);
    html = `<h2>Heute · ${pr.pct} %</h2><p class="small">Alles, was heute auf deinem Plan steht – Training, Aufgaben und Gewohnheiten. Jeder Punkt zählt gleich viel: <b>${pr.done} von ${pr.total}</b> erledigt.</p>
      ${!open.length && pr.total ? '<p>🎉 Alles erledigt – perfekter Tag!</p>' : ''}
      <p class="small muted">Antippen zum Abhaken (oder wieder zurücknehmen).</p>
      <ul class="list">${[...open, ...pr.items.filter((x) => x.done)].map((x) => `<li class="item ${x.done ? 'done' : ''}"><button class="check ${x.done ? 'on' : ''}" data-act="ringCheck" data-fn="${x.fn}" data-id="${esc(x.ref)}" data-i="${esc(x.ref)}" data-date="${t}" aria-label="${x.done ? 'Zurücknehmen' : 'Erledigt'}">${x.done ? '✓' : ''}</button><div class="t" data-act="ringCheck" data-fn="${x.fn}" data-id="${esc(x.ref)}" data-i="${esc(x.ref)}" data-date="${t}"><div class="title">${esc(x.title || '')}</div><div class="small muted">${x.kind}${x.min ? ' · ' + x.min + ' min' : ''}</div></div></li>`).join('')}</ul>
      <p class="small muted">Tipp: Zu viele Punkte? Lieber 3 wichtige Dinge sicher schaffen als 10 halb.</p>`;
  } else if (k === 'training') {
    const wk = L.weekTraining(s, t); const ws = L.weekStart(t);
    const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(ws, i); const log = s.trainingLog?.[d] || {}; const ss = L.planForDate(s, d).sessions.filter((x) => !['rest', 'mob'].includes(x.sport)); const pl = ss.reduce((a, x) => a + x.min, 0); const dn = L.planForDate(s, d).sessions.reduce((a, x, idx) => a + (log[idx]?.done && !['rest', 'mob'].includes(x.sport) ? Math.min(+log[idx].min || x.min, x.min * 1.5) : 0), 0); return { d, pl, dn }; });
    html = `<h2>Trainingswoche · ${wk.pct} %</h2><p class="small">Erledigte Trainingsminuten im Verhältnis zu den geplanten dieser Woche (Mo–So), ohne Ruhetage und Mobility: <b>${n1(Math.round(wk.done / 6) / 10)} von ${n1(Math.round(wk.planned / 6) / 10)} h</b>.</p>
      <div class="board">${days.map((x) => `<div><div class="row between small"><span>${fmtShort(x.d)}${x.d === t ? ' · heute' : ''}</span><span>${x.pl ? `${x.dn} / ${x.pl} min` : 'frei'}</span></div>${x.pl ? mb(x.dn / x.pl * 100, 'var(--accent2)') : ''}</div>`).join('')}</div>
      <p class="small muted">Verpasste Einheiten nicht nachholen – lieber die nächste Schlüsseleinheit gut machen.</p>`;
  } else if (k === 'essen') {
    const ns = L.nutritionScore(s, t);
    html = `<h2>Ernährung · ${ns.pct} %</h2><p class="small">Wie gut du heute deine Ziele triffst. Der Wert füllt sich über den Tag mit jeder Mahlzeit.</p>
      <div class="board">${ns.parts.map((x) => `<div><div class="row between small"><b>${x.label} <span class="muted">(${x.w} %)</span></b><span>${x.key === 'water' ? n1(x.val) : x.val.toLocaleString('de-DE')} / ${x.key === 'water' ? n1(x.target) : x.target.toLocaleString('de-DE')} ${x.unit}</span></div>${mb(x.score * 100, 'var(--good)')}${x.over ? '<div class="small" style="color:var(--accent2)">Deutlich über dem Ziel – zählt wieder weniger.</div>' : ''}</div>`).join('')}</div>
      <p class="small muted">Ziele passen sich deinem Training an. Bis 110 % der Kalorien ist alles im grünen Bereich.</p>`;
  } else if (k === 'ziele') {
    const gs = (s.goals || []).map((g) => goalWithAuto(g));
    html = `<h2>Ziele 2027 · ${goalsPct(s).pct} %</h2><p class="small">Durchschnitt deiner Jahresziele. Jedes Ziel ergibt sich aus seinen messbaren Schritten.</p>
      <div class="board">${gs.map((g) => `<div><div class="row between small"><b>${esc(g.title)}</b><span>${L.goalProgress(g)} %</span></div>${mb(L.goalProgress(g), '#f5f5f7')}</div>`).join('')}</div>
      <button class="secondary block mt" data-act="go" data-to="ziele">Ziele öffnen</button>`;
  }
  openSheet(html, replace);
};
A.reroll = (el) => {
  const s = S(); const di = +el.dataset.di; const mi = +el.dataset.mi; const day = ui.mealDraft?.[di]; if (!day) return;
  const cur = L.findRecipe(s, day.meals[mi]); if (!cur) return;
  const pool = L.allRecipes(s).filter((r) => L.recipeAllowed(s, r) && r.type.some((x) => cur.type.includes(x)) && !day.meals.includes(r.id));
  if (!pool.length) { toast('Keine Alternative passend zu deinen Vorlieben'); return; }
  ui.mealSeed++; const pick = pool[(ui.mealSeed * 7 + di * 3 + mi) % pool.length];
  day.meals[mi] = pick.id; render();
};
A.rerollAll = () => { ui.mealSeed++; ui.mealDraft = L.suggestMealPlan(S(), ui.mealDraft[0].date, ui.mealDraft.length, ui.mealSeed); render(); };
A.discardPlan = () => { ui.mealDraft = null; render(); };
A.acceptPlan = () => {
  const s = S(); s.mealPlan = { created: today(), days: ui.mealDraft };
  s.shopping.days = ui.mealDraft.length; s.shopping.checked = {}; ui.mealDraft = null;
  save(); toast('Plan übernommen – Einkaufsliste erstellt'); location.hash = '#/einkauf';
};
A.clearPlan = () => { if (!confirm('Essensplan löschen?')) return; S().mealPlan = null; commit(); };
A.shopToggle = (el) => { const c = S().shopping.checked; if (c[el.dataset.id]) delete c[el.dataset.id]; else c[el.dataset.id] = 1; commit(); };
A.shopDel = (el) => { const sh = S().shopping; sh.items = sh.items.filter((x) => x.id !== el.dataset.id); commit(); };
A.shopUncheck = () => { S().shopping.checked = {}; commit(); };
A.shopClearManual = () => { if (!confirm('Alle eigenen Artikel löschen?')) return; S().shopping.items = []; commit(); };

// Wellbeing
A.wbPaste = async () => {
  try {
    const text = await navigator.clipboard.readText();
    const r = L.importTextWellbeing(S(), text, ui.wbDate);
    if (r.error) toast(r.error, 4000); else { toast('Werte übernommen'); commit(); }
  } catch { toast('Zwischenablage nicht lesbar – füge den Text unten ins Feld ein.', 4000); }
};

// Gewohnheiten
A.habitPreset = (el) => { const p = HABIT_PRESETS[+el.dataset.i]; S().habits.push({ id: uid(), name: p.name, cue: p.cue, doneDates: [] }); toast('Gewohnheit hinzugefügt'); commit(); };
A.delHabit = (el) => { if (!confirm('Gewohnheit löschen?')) return; const s = S(); s.habits = s.habits.filter((h) => h.id !== el.dataset.id); commit(); };

// Ziele
A.editGoal = (el) => {
  const s = S(); const g = s.goals.find((x) => x.id === el.dataset.id) || { id: '', title: '', area: 'allgemein', deadline: '2027-12-31', krs: [] };
  const krRows = (g.krs.length ? g.krs : [{ id: '', title: '', current: 0, target: 1, unit: '' }]).map((k, i) => `<div class="session" data-kr="${i}"><input name="kr_title_${i}" value="${esc(k.title)}" placeholder="Messbares Ergebnis" ${k.auto ? 'disabled' : ''} data-noautofocus="1"><div class="grid3 mt"><input name="kr_current_${i}" value="${esc(k.current)}" placeholder="Ist" inputmode="decimal" ${k.auto ? 'disabled' : ''}><input name="kr_target_${i}" value="${esc(k.target)}" placeholder="Ziel" inputmode="decimal"><input name="kr_unit_${i}" value="${esc(k.unit)}" placeholder="Einheit"></div><input type="hidden" name="kr_id_${i}" value="${esc(k.id)}"></div>`).join('');
  openSheet(`<h2>${g.id ? 'Ziel bearbeiten' : 'Neues Ziel'}</h2><form data-form="goal" data-id="${g.id}">
    <input name="title" value="${esc(g.title)}" placeholder="Ziel (z. B. Sub-12 beim Ironman)" required>
    <div class="grid2"><div><label>Bereich</label><select name="area">${Object.entries(AREAS).map(([k, v]) => opt(k, v, g.area)).join('')}</select></div><div><label>Bis</label><input type="date" name="deadline" value="${esc(g.deadline)}"></div></div>
    <h3>Schlüsselergebnisse</h3><div id="krs">${krRows}</div>
    <button type="button" class="secondary small" data-act="addKrRow">+ Ergebnis</button>
    <button class="block mt">Speichern</button>
    ${g.id ? `<button type="button" class="danger block mt" data-act="delGoal" data-id="${g.id}">Ziel löschen</button>` : ''}</form>`);
};
A.addKrRow = () => {
  const box = $('#krs'); const i = box.children.length;
  box.insertAdjacentHTML('beforeend', `<div class="session" data-kr="${i}"><input name="kr_title_${i}" placeholder="Messbares Ergebnis"><div class="grid3 mt"><input name="kr_current_${i}" value="0" placeholder="Ist" inputmode="decimal"><input name="kr_target_${i}" placeholder="Ziel" inputmode="decimal"><input name="kr_unit_${i}" placeholder="Einheit"></div><input type="hidden" name="kr_id_${i}" value=""></div>`);
};
A.delGoal = (el) => { if (!confirm('Ziel löschen?')) return; const s = S(); s.goals = s.goals.filter((g) => g.id !== el.dataset.id); closeSheet(); commit(); };
A.krStep = (el) => {
  const k = S().goals.find((g) => g.id === el.dataset.g)?.krs.find((x) => x.id === el.dataset.k); if (!k) return;
  const step = +k.target <= 5 ? 0.1 : +k.target <= 50 ? 1 : 5;
  k.current = Math.max(0, Math.round(((+k.current || 0) + step * +el.dataset.d) * 10) / 10); commit();
};
A.krSet = (el) => {
  const k = S().goals.find((g) => g.id === el.dataset.g)?.krs.find((x) => x.id === el.dataset.k); if (!k) return;
  const v = prompt(`Aktueller Wert für „${k.title}“`, k.current); if (v === null) return;
  const n = L.parseNumber(v); if (n === null) { toast('Bitte eine Zahl eingeben'); return; } k.current = n; commit();
};
A.monthlyReview = () => {
  const s = S(); const d = new Date(); const first = L.ymd(new Date(d.getFullYear(), d.getMonth() + 1, 1));
  if (s.tasks.some((t) => t.title.startsWith('Monats-Review'))) { toast('Monats-Review existiert bereits'); return; }
  s.tasks.push({ id: uid(), title: 'Monats-Review: Ziele, Zahlen, nächste Schritte (30 min)', area: 'allgemein', date: first, recur: 'monthly', doneDates: [] });
  toast('Monats-Review ab ' + fmtShort(first) + ' jeden Monat'); commit();
};

// Arbeit & Business
A.delCme = (el) => { const w = S().work; w.cme = w.cme.filter((c) => c.id !== el.dataset.id); commit(); };
A.bizHours = (el) => { const b = S().business; const t = today(); b.hours[t] = Math.max(0, Math.round(((+b.hours[t] || 0) + +el.dataset.h) * 10) / 10); if (!b.hours[t]) delete b.hours[t]; commit(); };
A.delIdea = (el) => { if (!confirm('Idee löschen?')) return; const b = S().business; b.ideas = b.ideas.filter((i) => i.id !== el.dataset.id); commit(); };
A.delOption = (el) => { const b = S().business; b.options = b.options.filter((o) => o.id !== el.dataset.id); commit(); };

// News & KI
A.loadNews = async () => {
  ui.busy.news = true; ui.newsError = ''; render();
  try { const n = await fetchNews(S().settings.apiKey, S().profile); n.datum = n.datum || today(); S().news = n; save(); }
  catch (e) { ui.newsError = e.message; }
  ui.busy.news = false; if (route() === 'news') render();
};

// Einstellungen
A.openDemo = () => { location.href = './?demo=1#/heute'; };
A.exitDemo = async () => { await save(true); location.href = './#/heute'; };
A.resetDemo = () => { if (!confirm('Demo-Daten neu erzeugen?')) return; store.state = buildDemoState(); save(true).then(() => { toast('Demo neu geladen'); render(); }); };
A.delKey = () => { S().settings.apiKey = ''; commit(); toast('Key entfernt'); };
A.disableLock = async () => { if (!confirm('Sperre deaktivieren? Daten werden dann unverschlüsselt gespeichert.')) return; await disableLock(); toast('Sperre deaktiviert'); render(); };
A.lockNow = async () => { await save(true); location.reload(); };
A.exportData = async () => {
  const { name, text } = await exportBackup();
  const blob = new Blob([text], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Lebens-App Backup' }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
A.wipe = async () => {
  if (!confirm('Wirklich ALLE Daten auf diesem Gerät löschen? Das kann nicht rückgängig gemacht werden.')) return;
  if (prompt('Zur Bestätigung LÖSCHEN eintippen') !== 'LÖSCHEN') { toast('Abgebrochen'); return; }
  wipeAll(); location.hash = '#/heute'; location.reload();
};

/* ---------- Formulare ---------- */
const F = {};
const val = (fd, k) => String(fd.get(k) ?? '').trim();
const numOr = (v, d) => { const n = L.parseNumber(v); return n === null ? d : n; };

F.quickTask = (fd, form) => { const title = val(fd, 'title'); if (!title) return; S().tasks.push({ id: uid(), title, area: 'allgemein', date: today(), recur: 'none', doneDates: [] }); form.reset(); commit(); };
F.task = (fd, form) => {
  const s = S(); const title = val(fd, 'title'); const date = val(fd, 'date');
  if (!title || !L.isYmd(date)) { toast('Titel und Datum angeben'); return; }
  const data = { title, area: val(fd, 'area'), date, recur: val(fd, 'recur'), time: val(fd, 'time') };
  const id = form.dataset.id;
  if (id) Object.assign(findTask(id), data); else s.tasks.push({ id: uid(), doneDates: [], ...data });
  closeSheet(); commit();
};
F.sessionLog = (fd, form) => {
  const s = S(); const d = form.dataset.date; const i = form.dataset.i; const log = s.trainingLog[d] || (s.trainingLog[d] = {});
  log[i] = { done: true, min: numOr(val(fd, 'min'), undefined), rpe: numOr(val(fd, 'rpe'), undefined), note: val(fd, 'note') };
  closeSheet(); toast('Einheit gespeichert 💪'); commit();
};
F.split = (fd) => { ui.split = { swim: val(fd, 'swim'), bike: numOr(val(fd, 'bike'), 30), run: val(fd, 'run'), t: numOr(val(fd, 't'), 12) }; render(); };
F.fuel = (fd) => { ui.fuel = { bike: numOr(val(fd, 'bike'), 6), run: numOr(val(fd, 'run'), 4.5) }; render(); };
F.foodAmount = (fd, form) => {
  const e = L.foodFromKey(form.dataset.k, numOr(val(fd, 'g'), null)); if (!e || !(e.grams > 0)) { toast('Bitte Menge angeben'); return; }
  addFoodEntry(ui.foodDate, { ...e, src: 'db' }); closeSheet(); toast('Hinzugefügt'); commit();
};
F.foodManual = (fd) => {
  const name = val(fd, 'name'); const kcal = numOr(val(fd, 'kcal'), null);
  if (!name || kcal === null) { toast('Name und kcal angeben'); return; }
  addFoodEntry(ui.foodDate, { name, kcal: Math.round(kcal), p: numOr(val(fd, 'p'), 0), c: numOr(val(fd, 'c'), 0), f: numOr(val(fd, 'f'), 0), fib: numOr(val(fd, 'fib'), 0), grams: numOr(val(fd, 'grams'), 0), src: 'manuell' });
  closeSheet(); commit();
};
F.foodAi = (fd) => {
  const res = ui.foodResult; if (!res) return;
  res.items.forEach((it, i) => {
    if (!fd.get('use_' + i)) return;
    const f = it.grams ? numOr(val(fd, 'g_' + i), it.grams) / it.grams : 1;
    addFoodEntry(ui.foodDate, { name: it.name, grams: Math.round((it.grams || 0) * f), kcal: Math.round(it.kcal * f), p: Math.round(it.p * f), c: Math.round(it.c * f), f: Math.round(it.f * f), fib: Math.round(it.fib * f), src: 'ki' });
  });
  ui.foodResult = null; closeSheet(); toast('Ins Tagebuch übernommen'); commit();
};
F.crave = (fd, form) => { addCraving(fd.get('c')); };
F.prefs = (fd) => {
  const p = S().profile; p.diet = val(fd, 'diet'); p.goalMode = val(fd, 'goalMode'); p.snacks = +val(fd, 'snacks') || 0;
  ui.mealDays = clamp(+val(fd, 'days') || 3, 1, 7); ui.mealSeed++;
  ui.mealDraft = L.suggestMealPlan(S(), today(), ui.mealDays, ui.mealSeed);
  if (!ui.mealDraft.some((d) => d.meals.length)) toast('Mit diesen Ausschlüssen passen keine Rezepte – bitte lockern.', 4000);
  commit();
};
F.aiRecipe = async (fd) => {
  const s = S(); ui.busy.recipe = true; render();
  try {
    const j = await aiRecipe(s.settings.apiKey, s.profile, val(fd, 'wish'), L.nutritionTargets(s, today()));
    const types = (Array.isArray(j.type) ? j.type : [j.type]).filter((x) => ['fr', 'mi', 'ab', 'sn'].includes(x));
    const r = { id: 'ki_' + uid(), custom: true, name: String(j.name).slice(0, 100), type: types.length ? types : ['mi'], diet: s.profile.diet, carb: 'mittel', min: +j.min || 20,
      macros: { kcal: Math.round(+j.kcal || 0), p: Math.round(+j.protein || 0), c: Math.round(+j.carbs || 0), f: Math.round(+j.fat || 0), fib: Math.round(+j.fiber || 0) },
      ing: (j.ingredients || []).slice(0, 25).map((i) => ({ n: String(i.name || '').slice(0, 60), q: String(i.qty || '').slice(0, 30) })), steps: String(j.steps || '').slice(0, 2000) };
    s.customRecipes.push(r); save();
    ui.busy.recipe = false; render(); A.showRecipe({ dataset: { id: r.id } });
  } catch (e) { ui.busy.recipe = false; render(); toast(e.message, 4500); }
};
F.shopAdd = (fd, form) => { const name = val(fd, 'name'); if (!name) return; S().shopping.items.push({ id: 'm:' + uid(), name, qty: val(fd, 'qty'), cat: 'sonst' }); form.reset(); commit(); };
F.wb = (fd) => {
  const s = S(); const d = ui.wbDate; const e = { ...(s.wellbeing[d] || {}) };
  for (const k of ['sleepH', 'sleepScore', 'hrv', 'rhr', 'bodyBattery', 'weight', 'steps', 'energy', 'mood', 'stress', 'soreness', 'trainingReadiness', 'vo2max']) {
    const v = L.parseNumber(val(fd, k)); if (v === null) delete e[k]; else e[k] = v;
  }
  if (e.sleepH > 24) e.sleepH = Math.round((e.sleepH / 60) * 10) / 10;
  if (Object.keys(e).length) s.wellbeing[d] = e; else delete s.wellbeing[d];
  if (e.weight && d === today()) s.profile.weightKg = e.weight;
  toast('Check-in gespeichert'); commit();
};
F.wbText = (fd, form) => { const r = L.importTextWellbeing(S(), val(fd, 'text'), ui.wbDate); if (r.error) { toast(r.error, 4500); return; } form.reset(); toast('Werte übernommen'); commit(); };
F.habit = (fd, form) => { const name = val(fd, 'name'); if (!name) return; S().habits.push({ id: uid(), name, cue: val(fd, 'cue'), doneDates: [] }); form.reset(); commit(); };
F.goal = (fd, form) => {
  const s = S(); const title = val(fd, 'title'); if (!title) return;
  const old = s.goals.find((g) => g.id === form.dataset.id);
  const krs = []; for (let i = 0; i < 50; i++) {
    if (!fd.has('kr_target_' + i)) break;
    const id = val(fd, 'kr_id_' + i); const prev = old?.krs.find((k) => k.id === id);
    const t = prev?.auto ? prev.title : val(fd, 'kr_title_' + i); if (!t) continue;
    krs.push({ id: id || uid(), title: t, current: prev?.auto ? 0 : numOr(val(fd, 'kr_current_' + i), 0), target: numOr(val(fd, 'kr_target_' + i), 1) || 1, unit: val(fd, 'kr_unit_' + i), ...(prev?.auto ? { auto: prev.auto } : {}) });
  }
  const data = { title, area: val(fd, 'area'), deadline: val(fd, 'deadline'), krs };
  if (old) Object.assign(old, data); else s.goals.push({ id: uid(), ...data });
  closeSheet(); commit();
};
F.cme = (fd, form) => { const title = val(fd, 'title'); const pts = numOr(val(fd, 'points'), null); if (!title || pts === null) { toast('Titel und Punkte angeben'); return; } S().work.cme.push({ id: uid(), title, date: L.isYmd(val(fd, 'date')) ? val(fd, 'date') : today(), points: pts }); form.reset(); commit(); };
F.cmeSettings = (fd) => { const w = S().work; if (L.isYmd(val(fd, 'cmeStart'))) w.cmeStart = val(fd, 'cmeStart'); w.cmeTarget = numOr(val(fd, 'cmeTarget'), 250); commit(); };
F.idea = (fd, form) => { const title = val(fd, 'title'); if (!title) return; S().business.ideas.push({ id: uid(), title, problem: val(fd, 'problem'), next: val(fd, 'next'), stage: 'Idee' }); form.reset(); commit(); };
F.option = (fd, form) => { const name = val(fd, 'name'); if (!name) return; S().business.options.push({ id: uid(), name, sinn: 5, einkommen: 5, freiheit: 5, sicherheit: 5, sport: 5 }); form.reset(); commit(); };

F.pref = (fd, form, ev) => { const kind = ev?.submitter?.value || 'like'; setPref(val(fd, 'v'), kind); toast(kind === 'like' ? '❤️ gemerkt' : '🚫 gemerkt'); };
F.addInjury = (fd) => {
  const s = S(); const part = String(fd.get('part') || '').slice(0, 40); if (!part) return; const t = today();
  const from = L.isYmd(fd.get('from')) && fd.get('from') <= t ? fd.get('from') : t;
  const avoid = fd.getAll('avoid').filter((x) => L.SPORT_NAMES[x]);
  s.injuries.unshift({ id: uid(), part, side: String(fd.get('side') || '').slice(0, 12), from, avoid, note: String(fd.get('note') || '').slice(0, 140), pain: { [t]: Math.max(0, Math.min(10, +fd.get('pain') || 0)) } });
  toast('Eingetragen – Plan wird angepasst'); commit();
};
F.nick = (fd) => { const s = S(); s.settings.nick = String(fd.get('nick') || '').replace(/[<>]/g, '').trim().slice(0, 24); toast('Spitzname gespeichert'); commit(); };
F.shiftTimes = (fd) => {
  const s = S(); const ok = (v) => /^\d{2}:\d{2}$/.test(v || '');
  s.settings.shiftTimes = s.settings.shiftTimes || {};
  for (const k of ['frueh', 'tag', 'spaet', 'nacht', '24h']) { const v = fd.get(k); if (ok(v)) s.settings.shiftTimes[k] = v; }
  if (ok(fd.get('wakeFree'))) s.settings.wakeFree = fd.get('wakeFree');
  toast('Dienstzeiten gespeichert'); commit();
};
F.wxCity = async (fd, form) => {
  const c = val(fd, 'city'); if (!c) return;
  try { const loc = await geocode(c); S().settings.weatherLoc = loc; S().weather = null; form.reset(); commit(); toast('Ort: ' + loc.name); loadWeather(true); }
  catch (e) { toast(e.message || 'Ortssuche fehlgeschlagen', 3500); }
};
F.profile = (fd) => {
  const p = S().profile;
  p.name = val(fd, 'name').slice(0, 40); p.sex = val(fd, 'sex') === 'w' ? 'w' : 'm';
  p.age = clamp(numOr(val(fd, 'age'), p.age), 14, 99); p.weightKg = clamp(numOr(val(fd, 'weightKg'), p.weightKg), 35, 200);
  p.heightCm = clamp(numOr(val(fd, 'heightCm'), p.heightCm), 120, 230); p.pal = numOr(val(fd, 'pal'), 1.5);
  p.maxHr = clamp(numOr(val(fd, 'maxHr'), p.maxHr), 120, 230); p.restHr = clamp(numOr(val(fd, 'restHr'), p.restHr), 30, 100);
  p.raceName = val(fd, 'raceName') || p.raceName; if (L.isYmd(val(fd, 'raceDate'))) p.raceDate = val(fd, 'raceDate');
  p.weeklyHoursMax = clamp(numOr(val(fd, 'weeklyHoursMax'), p.weeklyHoursMax), 3, 30);
  p.ftp = val(fd, 'ftp') ? clamp(numOr(val(fd, 'ftp'), 0), 0, 600) : 0;
  const cm = val(fd, 'css').match(/^(\d{1,2})[:.,](\d{2})$/); p.cssSec = cm ? clamp(+cm[1] * 60 + +cm[2], 50, 300) : (val(fd, 'css') ? p.cssSec : 0);
  p.vo2max = val(fd, 'vo2max') ? clamp(numOr(val(fd, 'vo2max'), 0), 0, 95) : 0;
  const g = S().goals.find((x) => x.area === 'sport' && /ironman/i.test(x.title)); if (g) g.deadline = p.raceDate;
  toast('Profil gespeichert'); commit();
};
F.apikey = (fd, form) => { const k = val(fd, 'key'); if (!k) return; if (!/^sk-ant-/.test(k)) { toast('Das sieht nicht wie ein Claude-API-Key aus (beginnt mit sk-ant-).', 4000); return; } S().settings.apiKey = k; form.reset(); toast('Key gespeichert'); commit(); };
F.lock = async (fd) => {
  if (DEMO) { toast('Im Demo-Modus nicht verfügbar'); return; }
  const a = val(fd, 'p1'); const b = val(fd, 'p2');
  if (a.length < 6) { toast('Mindestens 6 Zeichen'); return; } if (a !== b) { toast('Codes stimmen nicht überein'); return; }
  await enableLock(a); toast('🔒 Verschlüsselung aktiv'); render();
};
F.unlock = async (fd, form) => {
  const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Entsperre …';
  try { await unlock(val(fd, 'pass')); start(); }
  catch { btn.disabled = false; btn.textContent = 'Entsperren'; const m = $('#lockMsg'); if (m) m.textContent = 'Falscher Code.'; form.reset(); }
};

/* ---------- Change/Input-Handler ---------- */
const C = {};
C.pain = (el) => { const x = S().injuries.find((i) => i.id === el.dataset.id); if (!x) return; x.pain = x.pain || {}; x.pain[today()] = Math.max(0, Math.min(10, +el.value)); commit(); };
C.injAvoid = (el) => { const x = S().injuries.find((i) => i.id === el.dataset.id); if (!x) return; const set = new Set(x.avoid || []); el.checked ? set.add(el.dataset.sp) : set.delete(el.dataset.sp); x.avoid = [...set]; commit(); };
C.injPart = (el) => { const def = (L.INJURY_PARTS.find(([p]) => p === el.value) || [, []])[1]; el.form.querySelectorAll('[name=avoid]').forEach((c) => { c.checked = def.includes(c.value); }); };
C.setShift = (el) => { const s = S(); if (el.value === 'frei') delete s.shifts[el.dataset.date]; else s.shifts[el.dataset.date] = el.value; commit(); };
C.shopPersons = (el) => { S().shopping.persons = +el.value || 1; commit(); };
C.shopDays = (el) => { S().shopping.days = +el.value || 1; commit(); };
C.ideaStage = (el) => { const i = S().business.ideas.find((x) => x.id === el.dataset.id); if (i) { i.stage = el.value; commit(false); } };
C.optScore = (el) => { const o = S().business.options.find((x) => x.id === el.dataset.id); if (o) { o[el.dataset.k] = +el.value; commit(); } };
C.bizGoal = (el) => { S().business.weeklyHoursGoal = +el.value || 5; commit(); };
C.foodPhoto = async (el) => {
  const file = el.files?.[0]; if (!file) return;
  const s = S();
  if (!s.settings.apiKey) { toast('Für die Foto-Analyse bitte zuerst einen API-Key in den Einstellungen hinterlegen.', 4500); return; }
  if (route() !== 'essen') { ui.foodSeg = 'tagebuch'; ui.foodDate = today(); }
  ui.busy.photo = true; if (route() === 'essen') render(); else toast('KI analysiert dein Foto …', 6000);
  try {
    const b64 = await imageToBase64(file);
    const res = await analyzeFoodPhoto(s.settings.apiKey, b64, '');
    ui.foodResult = res;
    openSheet(`<h2>KI-Schätzung</h2><p class="small muted">Sicherheit: ${esc(res.confidence || '–')} · Mengen anpassen, dann übernehmen.</p>
      <form data-form="foodAi">${res.items.map((it, i) => `<div class="session"><div class="row"><input type="checkbox" name="use_${i}" checked aria-label="Übernehmen"><div class="grow"><b>${esc(it.name)}</b><div class="small muted">${it.kcal} kcal · P ${it.p} · KH ${it.c} · F ${it.f}</div></div></div>${it.grams ? `<label>Menge (g)</label><input name="g_${i}" value="${it.grams}" inputmode="numeric" data-noautofocus="1">` : ''}</div>`).join('') || '<p>Kein Essen erkannt.</p>'}
      ${res.longevity?.length ? `<div class="rec good small">${res.longevity.map(esc).join('<br>')}</div>` : ''}${res.note ? `<p class="small">${esc(res.note)}</p>` : ''}
      ${res.items.length ? `<button class="block mt">Ins Tagebuch (${fmtShort(ui.foodDate)})</button>` : ''}</form>`);
  } catch (e) { toast(e.message, 5000); }
  ui.busy.photo = false; el.value = ''; if (route() === 'essen') render();
};
C.wbCsv = async (el) => {
  const file = el.files?.[0]; if (!file) return;
  try {
    const text = await file.text(); const r = L.importCsvWellbeing(S(), text);
    if (r.error) toast(r.error, 5000); else { toast(`${r.imported} Tage importiert (${r.fields.join(', ')})`, 4000); commit(); }
  } catch (e) { toast('Import fehlgeschlagen: ' + e.message, 5000); }
  el.value = '';
};
C.importData = async (el) => {
  const file = el.files?.[0]; if (!file) return;
  try {
    const text = await file.text(); let pass = null;
    if (JSON.parse(text).ct) pass = prompt('Code des verschlüsselten Backups');
    const data = await importBackup(text, pass);
    if (!confirm('Backup laden? Die aktuellen Daten auf diesem Gerät werden ersetzt.')) return;
    store.state = data; await save(true); toast('Backup geladen'); render();
  } catch (e) { toast('Backup konnte nicht geladen werden: ' + (e.message || 'falscher Code?'), 5000); }
  el.value = '';
};
const I = {};
function feelValues() { const g = (k) => +($('#fe-' + k)?.value || 5); return { stress: g('stress'), energy: g('energy'), soreness: g('soreness'), fatigue: g('fatigue') }; }
I.feel = () => {
  const v = feelValues(); for (const k of Object.keys(v)) { const el = $('#fe-' + k + '-v'); if (el) el.textContent = v[k] + '/10'; }
  const rd = L.readiness(S(), ui.sportDate); const sug = L.feelSuggestion(v, rd?.score); const st = L.ADJUST_STEPS.find(([x]) => Math.abs(x - sug.factor) < 0.001);
  const box = $('#fe-sug'); if (box) box.innerHTML = `<b>Empfehlung: ${esc(st[1])}</b><div class="small">${esc(sug.text)}</div>${rd ? `<div class="small muted">inkl. Readiness ${rd.score}</div>` : ''}`;
};
I.feelLevel = (el) => { const st = L.ADJUST_STEPS[+el.value]; const o = $('#fe-level-v'); if (o) o.textContent = st[1] + (st[0] > 0 ? ' · ' + Math.round(st[0] * 100) + ' %' : ''); };
I.whatIf = () => {
  const g = (k) => +($('#wi-' + k)?.value || 0); const s = S();
  const v = { vo2: g('vo2'), ftp: g('ftp'), cssSec: g('css'), weightKg: g('w') };
  const r = L.whatIf(s, v);
  const set = (id, t) => { const el = $('#' + id); if (el) el.textContent = t; };
  set('wi-vo2-v', n1(v.vo2) + (r.effVo2 !== v.vo2 ? ` → ${n1(r.effVo2)} rel.` : '')); set('wi-ftp-v', v.ftp + ' W'); set('wi-css-v', L.fmtDur(v.cssSec)); set('wi-w-v', n1(v.weightKg) + ' kg');
  set('wi-total', L.fmtDur(r.total)); set('wi-swim', L.fmtDur(r.swim)); set('wi-bike', L.fmtDur(r.bike)); set('wi-run', L.fmtDur(r.run));
  set('wi-meta', `${r.wkg} W/kg · Rad Ø ${n1(r.bikeKmh)} km/h · Marathon frisch ${L.fmtDur(r.marathon)}`);
  const d = ui.wiBase && r.total ? r.total - ui.wiBase : 0; const el = $('#wi-delta');
  if (el) { el.textContent = Math.abs(d) < 30 ? 'aktueller Stand' : `${d < 0 ? '−' : '+'}${L.fmtDur(Math.abs(d))} gegenüber heute`; el.className = 'wid ' + (d < -29 ? 'good' : d > 29 ? 'bad' : ''); }
};
I.foodSearch = (el) => { const l = $('#foodList'); if (l) l.innerHTML = foodSearchHtml(el.value); };

/* ---------- Events ---------- */
function bindEvents() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const fn = A[el.dataset.act]; if (!fn) return;
    e.preventDefault(); fn(el, e);
  });
  document.addEventListener('change', (e) => { const el = e.target.closest('[data-change]'); if (el && C[el.dataset.change]) C[el.dataset.change](el, e); });
  document.addEventListener('input', (e) => { const el = e.target.closest('[data-input]'); if (el && I[el.dataset.input]) I[el.dataset.input](el, e); });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-form]'); if (!form) return;
    e.preventDefault(); const fn = F[form.dataset.form]; if (fn) fn(new FormData(form), form, e);
  });
  window.addEventListener('hashchange', () => { closeSheet(); render(); });
  window.addEventListener('save-error', (e) => toast('Speichern fehlgeschlagen: ' + e.detail, 5000));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); if (S()) await save(true); return; }
    const st = S()?.settings;
    if (st?.lockEnabled && hiddenAt && Date.now() - hiddenAt > (st.autoLockMin || 5) * 60000) { location.reload(); return; }
    if (S() && !$('#sheet')) render();
  });
  window.addEventListener('pagehide', () => { if (S()) save(true); });
  const off = () => { const o = $('#offline'); if (o) o.classList.toggle('hidden', navigator.onLine); };
  window.addEventListener('online', off); window.addEventListener('offline', off); off();
}

function shell() {
  document.body.innerHTML = `${DEMO ? '<div class="demobar"><b>DEMO</b><span>Beispieldaten</span><button data-act="resetDemo">Neu</button>' + (DEMO_ONLY ? '' : '<button data-act="exitDemo">Beenden</button>') + '</div>' : ''}<main id="main"></main>
  <span id="offline" class="offline pill hidden">offline</span>
  <nav class="tabbar">${TABS.map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${ICONS[k]}<span>${l}</span></a>`).join('')}</nav>`;
}

function lockScreen() {
  document.body.innerHTML = `<div class="lock"><div style="font-size:54px">🔒</div><h1>Lebens-App</h1><p class="muted">Deine Daten sind verschlüsselt.</p>
  <form data-form="unlock" style="width:100%;display:flex;flex-direction:column;align-items:center;gap:10px"><input name="pass" type="password" autocomplete="current-password" placeholder="Code" autofocus><button style="min-width:200px">Entsperren</button></form>
  <p id="lockMsg" style="color:var(--bad)"></p>
  <details class="small muted" style="max-width:320px"><summary>Code vergessen?</summary><p>Ohne Code können die Daten nicht entschlüsselt werden – das ist der Sinn der Verschlüsselung. Du kannst alles löschen und neu starten bzw. ein unverschlüsseltes Backup laden.</p><button class="danger small" data-act="wipe">Alles löschen</button></details></div>`;
}

function start() {
  shell(); render(); loadWeather();
  try { indexedDB.deleteDatabase('lifeos-photos'); indexedDB.deleteDatabase('lifeos-demo-photos'); } catch { /* alte Fotos aufräumen */ }
  window.addEventListener('online', () => loadWeather());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadWeather(); });
  requestPersistence();
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const show = (w) => {
      if (document.querySelector('.update')) return;
      const b = document.createElement('div'); b.className = 'update';
      b.innerHTML = '<span>Neue Version verfügbar</span><button>Aktualisieren</button>';
      b.querySelector('button').onclick = async () => { if (S()) await save(true); w.postMessage('skipWaiting'); };
      document.body.appendChild(b);
    };
    if (reg.waiting && navigator.serviceWorker.controller) show(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing; if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) show(w); });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch((e) => console.warn('SW-Registrierung fehlgeschlagen', e));
  let reloading = false; const hadController = !!navigator.serviceWorker.controller; // erster Besuch: kein Neuladen
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading || !hadController) return; reloading = true; location.reload(); });
}

/* ---------- Start ---------- */
bindEvents();
registerSW();
if (DEMO) document.documentElement.classList.add('is-demo');
if (isEncrypted()) {
  lockScreen();
} else if (DEMO) {
  store.state = loadPlain();
  if (!store.state || store.state.demoBase !== today()) { store.state = buildDemoState(); save(true); }
  start();
} else {
  store.state = loadPlain();
  if (!store.state) { newState(); L.seedState(store.state); save(true); setTimeout(() => toast('Willkommen! Fülle zuerst dein Profil in den Einstellungen aus.', 4500), 400); }
  start();
}

// Für Tests/Debugging im Browser
window.__app = { store, L, render };
