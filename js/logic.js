// Reine Logik ohne DOM: Datum, Trainingsplan, Ernährung, Erholung, Aufgaben, Fortschritt, Import.
import { BUY_UNITS, FOODS, RECIPES, DIET_RANK, QUOTES, LONGEVITY_ITEMS, CATS } from './data.js';

export const APP_VERSION = '1.15.1';

/* ---------- Datum ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => ymd(new Date());
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const weekday = (s) => (parseYmd(s).getDay() + 6) % 7; // 0 = Montag
export const daysBetween = (a, b) => { // b - a in Tagen
  const [y1, m1, d1] = a.split('-').map(Number); const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5);
};
export const isYmd = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseYmd(s));
export const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WD_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const fmtDate = (s) => { const d = parseYmd(s); return `${WD[weekday(s)]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`; };
export const fmtShort = (s) => { const d = parseYmd(s); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`; };
export const weekStart = (s) => addDays(s, -weekday(s));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const round5 = (v) => Math.max(5, Math.round(v / 5) * 5);
const num = (v) => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v);

/* ---------- Standard-Zustand ---------- */
export function defaultState() {
  const t = today();
  return {
    v: 1,
    createdAt: t,
    profile: {
      name: '', sex: 'm', age: 35, weightKg: 75, heightCm: 180, maxHr: 185, restHr: 50, ftp: 0, cssSec: 0, vo2max: 0,
      raceName: 'IRONMAN Austria Klagenfurt', raceDate: '2027-06-13', weeklyHoursMax: 12,
      pal: 1.5, goalMode: 'halten', diet: 'omnivor', exclude: '', likes: '', mealsPerDay: 3, snacks: 1,
    },
    settings: { apiKey: '', lockEnabled: false, autoLockMin: 5, onboarded: false, weatherLoc: null, shiftTimes: { frueh: '06:30', tag: '07:30', spaet: '13:00', nacht: '20:00', '24h': '07:30' }, wakeFree: '07:30' },
    weather: null,
    water: {},
    tasks: [],
    shifts: {},
    trainingSwaps: {},
    trainingAdjust: {},
    injuries: [],
    cravings: null,
    challenges: [],
    trainingLog: {},
    foodLog: {},
    longevity: {},
    mealPlan: null,
    customRecipes: [],
    shopping: { persons: 1, days: 0, items: [], checked: {} },
    wellbeing: {},
    habits: [],
    goals: [],
    business: { ideas: [], hours: {}, weeklyHoursGoal: 5, options: [] },
    work: { cme: [], cmeTarget: 250, cmeStart: t },
    news: null,
  };
}

export function seedState(s) {
  const t = today();
  s.goals = [
    { id: uid(), title: 'IRONMAN Klagenfurt 2027 finishen', area: 'sport', deadline: s.profile.raceDate, krs: [
      { id: uid(), title: 'Trainingsstunden gesamt (aus App)', current: 0, target: 450, unit: 'h', auto: 'trainingHours' },
      { id: uid(), title: 'Längster Lauf', current: 0, target: 32, unit: 'km' },
      { id: uid(), title: 'Längste Radausfahrt', current: 0, target: 180, unit: 'km' },
      { id: uid(), title: 'Längstes Schwimmen am Stück', current: 0, target: 3.8, unit: 'km' },
    ] },
    workGoal(),
    { id: uid(), title: 'Longevity-Ernährung als Standard', area: 'ernaehrung', deadline: '2027-12-31', krs: [
      { id: uid(), title: 'Tage mit ≥ 80 % Longevity-Check (aus App)', current: 0, target: 250, unit: 'Tage', auto: 'longevityDays' },
    ] },
    { id: uid(), title: 'Schlaf & Erholung schützen', area: 'gesundheit', deadline: '2027-12-31', krs: [
      { id: uid(), title: 'Monate mit Ø Schlaf ≥ 7 h', current: 0, target: 12, unit: '' },
    ] },
  ];
  s.tasks = [
    { id: uid(), title: 'Dienstplan für die nächsten Wochen im Kalender eintragen', area: 'arbeit', date: t, recur: 'none', doneDates: [] },
    { id: uid(), title: 'Profil in den Einstellungen ausfüllen (Gewicht, Puls, Wettkampfdatum)', area: 'allgemein', date: t, recur: 'none', doneDates: [] },
    { id: uid(), title: 'Morgen-Check-in: Schlaf, HRV, Ruhepuls eintragen', area: 'gesundheit', date: t, recur: 'daily', doneDates: [] },
  ];
  s.settings.onboarded = true;
  return s;
}

// Fehlende Felder nach Updates ergänzen, ohne Daten zu verlieren
export function workGoal() {
  return { id: uid(), title: 'Beruflich weiterentwickeln', area: 'arbeit', deadline: '2027-12-31', krs: [
    { id: uid(), title: 'Fortbildungspunkte (aus App)', current: 0, target: 250, unit: 'Punkte', auto: 'cmePoints' },
    { id: uid(), title: 'Eingriffe als Operateur', current: 0, target: 100, unit: '' },
    { id: uid(), title: 'Fachkurse abgeschlossen', current: 0, target: 2, unit: '' },
  ] };
}

export function migrate(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object') return d;
  for (const k of Object.keys(d)) {
    if (s[k] === undefined) s[k] = d[k];
    else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) {
      for (const kk of Object.keys(d[k])) if (s[k][kk] === undefined) s[k][kk] = d[k][kk];
    }
  }
  // Business-Bereich entfällt: unberührtes Start-Ziel durch Arbeitsziel ersetzen
  if (Array.isArray(s.goals)) s.goals = s.goals.map((g) => (g?.title === 'Business aufbauen / Karriereweg klären' && (g.krs || []).every((k) => k.auto || !(+k.current > 0)) ? workGoal() : g));
  if (!s.water || typeof s.water !== 'object') s.water = {};
  if (!Array.isArray(s.injuries)) s.injuries = [];
  if (!Array.isArray(s.challenges)) s.challenges = [];
  s.v = 1;
  return s;
}

/* ---------- Motivation ---------- */
export function quoteOfDay(date) {
  const n = daysBetween('2024-01-01', date);
  return QUOTES[((n % QUOTES.length) + QUOTES.length) % QUOTES.length];
}

/* ---------- Training ---------- */
export const SPORTS = {
  swim: { label: 'Schwimmen', icon: '🏊', kcalMin: 9 },
  bike: { label: 'Rad', icon: '🚴', kcalMin: 9 },
  run: { label: 'Laufen', icon: '🏃', kcalMin: 11.5 },
  kraft: { label: 'Kraft & Stabi', icon: '🏋️', kcalMin: 6 },
  mob: { label: 'Mobility / Erholung', icon: '🧘', kcalMin: 3 },
  rest: { label: 'Ruhetag', icon: '😴', kcalMin: 0 },
  race: { label: 'Wettkampf', icon: '🏁', kcalMin: 10 },
};

const TEMPLATE = [
  [['swim', 0.08, 'technik'], ['kraft', 0.04, 'kraft']],
  [['bike', 0.13, 'intervall']],
  [['run', 0.10, 'intervall'], ['swim', 0.07, 'ausdauer']],
  [['bike', 0.10, 'tempo'], ['kraft', 0.04, 'kraft']],
  [['swim', 0.08, 'ausdauer']],
  [['bike', 0.24, 'lang'], ['run', 0.04, 'koppel']],
  [['run', 0.12, 'lang']],
];
const TEMPLATE_SUM = TEMPLATE.flat().reduce((a, x) => a + x[1], 0);
const CAPS = { swim: 90, bike: 360, run: 150, kraft: 45 };

export function phaseFor(profile, date) {
  const dtr = daysBetween(date, profile.raceDate);
  if (!isYmd(profile.raceDate)) return { key: 'base', name: 'Grundlage', factor: 0.7, dtr: null, wk: null };
  if (dtr < 0) {
    const after = -dtr;
    if (after <= 14) return { key: 'recovery', name: 'Regeneration nach dem Rennen', factor: 0.3, dtr, wk: 0 };
    return { key: 'offseason', name: 'Off-Season', factor: 0.5, dtr, wk: 0 };
  }
  const wk = Math.floor(dtr / 7) + 1; // 1 = Rennwoche
  let p;
  if (dtr === 0) p = { key: 'race', name: 'RENNTAG', factor: 0 };
  else if (wk === 1) p = { key: 'taper', name: 'Rennwoche', factor: 0.35 };
  else if (wk === 2) p = { key: 'taper', name: 'Taper 2', factor: 0.55 };
  else if (wk === 3) p = { key: 'taper', name: 'Taper 1', factor: 0.75 };
  else if (wk <= 12) p = { key: 'peak', name: 'Wettkampfspezifisch', factor: 1.0 };
  else if (wk <= 24) p = { key: 'build', name: 'Aufbau', factor: 0.85 };
  else if (wk <= 40) p = { key: 'base', name: 'Grundlage', factor: 0.7 };
  else p = { key: 'offseason', name: 'Vorbereitung / Off-Season', factor: 0.5 };
  if (['peak', 'build', 'base'].includes(p.key) && wk % 4 === 0) {
    p = { ...p, recovery: true, name: p.name + ' · Entlastungswoche', factor: p.factor * 0.65 };
  }
  return { ...p, dtr, wk };
}

function describe(sport, type, phase) {
  const k = phase.key === 'recovery' ? 'offseason' : phase.key;
  const D = {
    swim: {
      technik: 'Technik: 300 m einschwimmen, 8×50 m Drills (Abschlag, Faust, Zählen), 6×100 m locker-mittel, 200 m aus.',
      ausdauer: { offseason: 'Ausdauer locker: 3–4×400 m Z2, 30 s Pause.', base: 'Ausdauer: 4×400 m Z2, 30 s Pause + 4×50 m zügig.', build: 'Schwelle: 10×100 m CSS-Tempo, 15 s Pause + 400 m Pull Z2.', peak: 'Rennspezifisch: 2×1500 m IM-Renntempo (Freiwasser/Neo ab Mai), Orientierung üben.', taper: '1000–1500 m locker mit 6×50 m Renntempo.' },
    },
    bike: {
      intervall: { offseason: 'Z2 locker, Trittfrequenz 85–95, 5×1 min schnelle Kadenz.', base: 'Z2 mit 4×6 min Z3 (Sweet Spot light), 3 min locker dazwischen.', build: '3×12 min Sweet Spot (88–94 % FTP / Z3–4), 5 min locker dazwischen.', peak: '2×30 min IM-Renntempo (≈ 70–78 % FTP), Aero-Position halten.', taper: '3×8 min Renntempo, sonst locker.' },
      tempo: { offseason: 'Locker Z1–2, Fokus Technik/Kadenz.', base: 'Z2 gleichmäßig, hohe Kadenz.', build: '2×20 min Z3 (Tempo), 5 min locker dazwischen.', peak: 'Z2 + 3×15 min Renntempo.', taper: 'Locker Z2 mit 4×1 min zügig.' },
      lang: { offseason: 'Längere Ausfahrt Z2 nach Lust – oder Indoor 60–90 min.', base: 'Lange Grundlage Z2. Verpflegung üben: 60 g KH/h, 500–750 ml/h.', build: 'Lang Z2, letzte 60 min IM-Renntempo. 70–80 g KH/h üben.', peak: 'Renn-Simulation: Z2 mit 2–3 h IM-Renntempo, 80–90 g KH/h, Renn-Material & Renn-Verpflegung.', taper: 'Kürzer: Z2 mit 3×10 min Renntempo.' },
    },
    run: {
      intervall: { offseason: 'Locker Z2 + 6×20 s Steigerungen.', base: 'Locker Z2 + 6×20 s Steigerungen, saubere Technik.', build: '5×1 km Z4 (Schwelle), 2 min Trabpause.', peak: '3×10 min IM-Renntempo + 5 min Z4.', taper: '4×3 min Renntempo, locker ein/aus.' },
      lang: { offseason: 'Langer lockerer Lauf Z1–2 (Gesprächstempo).', base: 'Langer Lauf Z2 (Gesprächstempo). Weiche Untergründe bevorzugen.', build: 'Lang Z2, letzte 20 min Marathon-Renntempo.', peak: 'Lang Z2 inkl. 2×20 min IM-Renntempo, Gels & Getränk testen.', taper: 'Locker Z2, kürzer.' },
      koppel: 'Koppellauf direkt nach dem Rad: IM-Renntempo, Fokus schnelle Kadenz.',
    },
    kraft: {
      kraft: { offseason: 'Maximalkraft: Kniebeuge, Kreuzheben (RDL), Ausfallschritt, Klimmzug – 4×4–6 Wdh. + Core.', base: 'Kraft: Kniebeuge, RDL, Bulgarian Split Squat, Wadenheben, Hüftabduktoren – 3×8–10 + Plank-Varianten.', build: 'Kraft-Erhalt: 2–3 Übungen schwer 3×5 + Core 10 min.', peak: 'Erhalt kurz: 2×5 Kniebeuge/RDL + Core & Mobility.', taper: 'Nur Mobility & Aktivierung 15 min.' },
    },
  };
  const v = D[sport]?.[type];
  if (!v) return '';
  return typeof v === 'string' ? v : (v[k] || v.base);
}

const TITLES = { technik: 'Technik', ausdauer: 'Ausdauer', intervall: 'Intervalle', tempo: 'Tempo/Grundlage', lang: 'Lange Einheit', koppel: 'Koppellauf', kraft: 'Kraft & Stabi' };

// Basisplan für ein Datum (ohne Dienst-Anpassung)
export function basePlan(state, date) {
  const p = state.profile;
  const phase = phaseFor(p, date);
  if (phase.key === 'race') return { phase, sessions: [{ sport: 'race', title: p.raceName || 'Wettkampf', min: 0, desc: '3,8 km Schwimmen · 180 km Rad · 42,2 km Laufen. Plan befolgen, Verpflegung nach Plan, eigenes Tempo. Du hast es dir verdient! 🏁', key: true }] };
  if (phase.dtr === 1) return { phase, sessions: [{ sport: 'bike', title: 'Shakeout', min: 30, desc: '20 min Rad locker mit 3×1 min Renntempo + 10 min Lauf locker. Rad-Check-in, früh schlafen, KH-reich & ballaststoffarm essen.' }] };
  if (phase.dtr === 2) return { phase, sessions: [{ sport: 'rest', title: 'Ruhetag', min: 0, desc: 'Beine hoch, Carb-Loading (8–10 g KH/kg), Wettkampfbesprechung, Material packen.' }] };
  if (phase.key === 'recovery') {
    return { phase, sessions: [{ sport: 'mob', title: 'Aktive Regeneration', min: 30, desc: 'Spazieren, lockeres Schwimmen oder Rad Z1 – nur nach Gefühl. Schlafen, gut essen, feiern.' }] };
  }
  const src = state.trainingSwaps?.[date] || date;
  const wd = weekday(src);
  const total = (+p.weeklyHoursMax || 10) * 60 * phase.factor;
  const sessions = [];
  for (const [sport, share, type] of TEMPLATE[wd]) {
    if (type === 'koppel' && !['build', 'peak'].includes(phase.key)) continue;
    let min;
    if (sport === 'kraft') min = phase.key === 'offseason' ? 45 : phase.key === 'base' ? 40 : phase.key === 'taper' ? 15 : 30;
    else min = Math.min(CAPS[sport], round5((total * share) / TEMPLATE_SUM));
    if (phase.key === 'offseason' && sport !== 'kraft') min = Math.min(min, sport === 'bike' && type === 'lang' ? 120 : 60);
    sessions.push({ sport, type, title: `${SPORTS[sport].label}: ${TITLES[type]}`, min, desc: describe(sport, type, phase), key: ['lang', 'intervall'].includes(type) });
  }
  if (wd === 4 && src === date) sessions.push({ sport: 'mob', title: 'Mobility', min: 15, desc: '15 min Hüfte, Brustwirbelsäule, Waden. Halber Ruhetag – genieß ihn.' });
  return { phase, sessions };
}

// Plan inkl. Dienst-Anpassung
function planForDateBase(state, date) {
  const { phase, sessions } = basePlan(state, date);
  const shift = state.shifts?.[date] || 'frei';
  let note = '';
  let out = sessions;
  if (phase.key === 'race') return { phase, sessions: out, shift, note };
  if (shift === 'nacht' || shift === '24h') {
    out = [{ sport: 'mob', title: 'Dienst – Training entfällt', min: 15, desc: 'Optional 10–15 min Mobility oder ein kurzer Spaziergang an der frischen Luft. Fokus: Schlaf vor-/nachholen, trinken, proteinreiche Snacks.' }];
    note = 'Dienst-Tag: Das Training dieses Tages ist ersatzlos gestrichen – lieber ausgeruht als übertrainiert. Wichtige lange Einheiten kannst du auf einen freien Tag verschieben.';
  } else if (shift === 'post') {
    out = [{ sport: 'mob', title: 'Regeneration nach dem Dienst', min: 30, desc: 'Max. 30–45 min Z1 locker (Rad/Schwimmen) oder Ruhetag. Erst schlafen, dann bewegen. Kein intensives Training nach Schlafentzug.' }];
    note = 'Nach Nacht-/24-h-Dienst: nur lockere Bewegung. Verletzungs- und Infektrisiko sind nach Schlafentzug erhöht.';
  } else if (['frueh', 'spaet', 'tag'].includes(shift)) {
    const total = out.reduce((a, s) => a + s.min, 0);
    if (total > 90) {
      out = out.slice(0, 1).map((s) => ({ ...s, min: Math.min(s.min, 75), title: s.title + ' (gekürzt)' }));
      note = 'Arbeitstag: Plan auf die wichtigste Einheit (max. 75 min) gekürzt.';
    }
    note += shift === 'spaet' ? ' Tipp: Training morgens vor dem Spätdienst.' : ' Tipp: Training direkt nach dem Dienst, Intensität nicht nach 19 Uhr.';
  } else if (shift === 'urlaub') {
    note = 'Urlaub: perfekte Gelegenheit für lange Einheiten – oder bewusste Erholung.';
  }
  return { phase, sessions: out, shift, note: note.trim() };
}

// Plan inkl. Dienst- und Befinden-Anpassung (Trainingsniveau in Prozent)
export function planForDate(state, date) {
  return applyInjuries(state, date, planWithAdjust(state, date));
}
function planWithAdjust(state, date) {
  const base = planForDateBase(state, date);
  const adj = state.trainingAdjust?.[date]; const f = adj ? +adj.factor : 1;
  if (!adj || f === 1 || base.phase.key === 'race' || isNaN(f)) return base;
  let sessions;
  if (f <= 0) sessions = [{ sport: 'mob', title: 'Erholung statt Training', min: 20, desc: '20 min Spaziergang, Mobility oder Yoga. Dein Körper braucht heute Pause – das ist Teil des Trainings.' }];
  else sessions = base.sessions.map((x) => {
    if (['rest', 'mob'].includes(x.sport)) return x;
    const min = Math.max(10, round5(x.min * f));
    if (f < 0.85) return { ...x, min, key: false, title: x.title + ' (locker)', desc: 'Angepasst: nur Zone 1–2, keine Intervalle. ' + x.desc };
    if (f > 1) return { ...x, min, desc: 'Angepasst: etwas mehr Umfang – Intensität wie geplant. ' + x.desc };
    return { ...x, min };
  });
  const lvl = f <= 0 ? 'Ruhetag' : `${Math.round(f * 100)} %`;
  return { ...base, sessions, adjusted: f, note: (`Trainingsniveau heute angepasst: ${lvl}.` + (base.note ? ' ' + base.note : '')).trim() };
}

// Befinden (1–10) → empfohlenes Trainingsniveau
export const ADJUST_STEPS = [[0, 'Ruhetag'], [0.6, 'Nur locker'], [0.8, 'Reduziert'], [1, 'Wie geplant'], [1.1, 'Etwas mehr']];
export function feelSuggestion({ stress = 5, energy = 6, soreness = 4, fatigue } = {}, readinessScore = null) {
  if (fatigue === undefined || fatigue === null) fatigue = soreness;
  const feel = (+energy + (11 - +stress) + (11 - +soreness) + (11 - +fatigue)) / 4; // 1–10, hoch = gut
  const score = readinessScore !== null && readinessScore !== undefined ? feel * 0.6 + (readinessScore / 10) * 0.4 : feel;
  let factor = score >= 8.5 ? 1.1 : score >= 6.2 ? 1 : score >= 4.8 ? 0.8 : score >= 3.3 ? 0.6 : 0;
  if (Math.max(+stress, +soreness, +fatigue) >= 9 || +energy <= 2) factor = Math.min(factor, 0.8); // ein Extremwert reicht zum Bremsen
  const text = factor > 1 ? 'Du fühlst dich top – etwas mehr Umfang ist okay, Intensität wie geplant.'
    : factor === 1 ? 'Gute Voraussetzungen – zieh den Plan wie geplant durch.'
    : factor === 0.8 ? 'Etwas angeschlagen: Umfang um 20 % kürzen, Intervalle durch lockere Zone 2 ersetzen.'
    : factor === 0.6 ? 'Hohe Belastung: nur lockeres Training, etwa 60 % des Umfangs.'
    : 'Dein Körper braucht Erholung: heute Ruhetag mit Spaziergang oder Mobility.';
  return { score: Math.round(score * 10) / 10, factor, text };
}

export function swapTraining(state, a, b) {
  const sw = state.trainingSwaps || (state.trainingSwaps = {});
  const srcA = sw[a] || a; const srcB = sw[b] || b;
  sw[a] = srcB; sw[b] = srcA;
  if (sw[a] === a) delete sw[a];
  if (sw[b] === b) delete sw[b];
}

export function trainingMinutes(state, date) {
  return planForDate(state, date).sessions.filter((s) => s.sport !== 'rest').reduce((a, s) => a + s.min, 0);
}

export function hrZones(p) {
  const max = +p.maxHr || 185; const rest = +p.restHr || 50; const r = max - rest;
  // Karvonen (Herzfrequenzreserve)
  const z = (a) => Math.round(rest + r * a);
  return [
    ['Z1 Regeneration', z(0.5), z(0.6)],
    ['Z2 Grundlage', z(0.6), z(0.7)],
    ['Z3 Tempo / IM-Renntempo', z(0.7), z(0.8)],
    ['Z4 Schwelle', z(0.8), z(0.9)],
    ['Z5 VO2max', z(0.9), max],
  ];
}

export function raceFueling(weightKg, bikeH, runH) {
  const w = +weightKg || 75;
  const carbsH = w >= 70 ? 90 : 75;
  return {
    bike: { carbs: Math.round(carbsH * bikeH), fluid: Math.round(0.75 * bikeH * 10) / 10, sodium: Math.round(800 * bikeH) },
    run: { carbs: Math.round(60 * runH), fluid: Math.round(0.5 * runH * 10) / 10, sodium: Math.round(600 * runH) },
    carbsH,
    carbLoad: [Math.round(w * 8), Math.round(w * 10)],
    breakfast: Math.round(w * 2.5),
  };
}

/* ---------- Ernährung ---------- */
export function bmr(p) {
  const w = +p.weightKg || 75, h = +p.heightCm || 180, a = +p.age || 35;
  return Math.round(10 * w + 6.25 * h - 5 * a + (p.sex === 'w' ? -161 : 5));
}

export function nutritionTargets(state, date) {
  const p = state.profile; const w = +p.weightKg || 75;
  const plan = planForDate(state, date);
  const trainKcal = Math.round(plan.sessions.reduce((a, s) => a + s.min * (SPORTS[s.sport]?.kcalMin || 0), 0) * (w / 75));
  const trainMin = plan.sessions.filter((s) => s.sport !== 'mob').reduce((a, s) => a + s.min, 0);
  let kcal = Math.round(bmr(p) * (+p.pal || 1.5) + trainKcal);
  if (p.goalMode === 'leicht_ab') kcal -= trainMin >= 120 ? 100 : 300;
  if (p.goalMode === 'aufbau') kcal += 250;
  const protein = Math.round(w * (trainMin >= 120 ? 2.0 : 1.8));
  const fat = Math.round(w * 1.0);
  let carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  carbs = Math.max(carbs, Math.round(w * 3));
  kcal = protein * 4 + fat * 9 + carbs * 4;
  const water = Math.round((w * 35 + trainMin * 10) / 100) / 10; // Liter
  return { kcal, protein, fat, carbs, fiber: 35, water, trainKcal, trainMin, carbsPerKg: Math.round((carbs / w) * 10) / 10 };
}

export function foodFromKey(key, grams) {
  const f = FOODS[key]; if (!f) return null;
  const g = +grams || f.portion; const k = g / 100;
  return { name: f.name, grams: g, kcal: Math.round(f.kcal * k), p: r1(f.p * k), c: r1(f.c * k), f: r1(f.f * k), fib: r1(f.fib * k) };
}
const r1 = (v) => Math.round(v * 10) / 10;

export function sumFood(entries) {
  const s = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 };
  for (const e of entries || []) { s.kcal += +e.kcal || 0; s.p += +e.p || 0; s.c += +e.c || 0; s.f += +e.f || 0; s.fib += +e.fib || 0; }
  return { kcal: Math.round(s.kcal), p: Math.round(s.p), c: Math.round(s.c), f: Math.round(s.f), fib: Math.round(s.fib) };
}

export function allRecipes(state) { return [...RECIPES, ...(state.customRecipes || [])]; }

export function recipeMacros(r) {
  if (r.macros) return r.macros;
  const s = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 };
  for (const i of r.ing) {
    if (!Array.isArray(i)) continue;
    const e = foodFromKey(i[0], i[1]); if (!e) continue;
    s.kcal += e.kcal; s.p += e.p; s.c += e.c; s.f += e.f; s.fib += e.fib;
  }
  return { kcal: Math.round(s.kcal), p: Math.round(s.p), c: Math.round(s.c), f: Math.round(s.f), fib: Math.round(s.fib) };
}

export const prefList = (str) => String(str || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
export function recipeText(r) { return (r.name + ' ' + (r.ing || []).map((i) => (Array.isArray(i) ? FOODS[i[0]]?.name || '' : i.n)).join(' ')).toLowerCase(); }
export function likedRecipe(state, r) { const l = prefList(state.profile.likes).map((x) => x.toLowerCase()).filter((x) => x.length >= 3); return l.some((x) => recipeText(r).includes(x)); }

export function recipeAllowed(state, r) {
  const p = state.profile;
  if ((DIET_RANK[r.diet] ?? 3) > (DIET_RANK[p.diet] ?? 3)) return false;
  const ex = (p.exclude || '').toLowerCase().split(/[,;\n]/).map((x) => x.trim()).filter((x) => x.length >= 3);
  if (!ex.length) return true;
  const text = (r.name + ' ' + r.ing.map((i) => (Array.isArray(i) ? FOODS[i[0]]?.name || '' : i.n)).join(' ')).toLowerCase();
  return !ex.some((x) => text.includes(x));
}

function seeded(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const hash = (str) => { let h = 7; for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) % 2147483647; return h; };

export function suggestMealPlan(state, startDate, days, rerollSeed = 0) {
  const pool = allRecipes(state).filter((r) => recipeAllowed(state, r));
  const likes = (state.profile.likes || '').toLowerCase().split(/[,;\n]/).map((x) => x.trim()).filter((x) => x.length >= 3);
  const rnd = seeded(hash(startDate + ':' + rerollSeed) + 1);
  const cravings = activeCravings(state, startDate);
  const recent = [];
  const out = [];
  const slots = ['fr', 'mi', 'ab'];
  for (let i = 0; i < days; i++) {
    const date = addDays(startDate, i);
    const t = nutritionTargets(state, date);
    const nextLong = trainingMinutes(state, addDays(date, 1)) >= 150;
    const highDay = t.trainMin >= 90 || nextLong;
    const meals = [];
    for (const slot of slots) meals.push(pickRecipe(pool, slot, highDay, recent, likes, rnd, cravings));
    let kc = meals.reduce((a, id) => a + (id ? recipeMacros(findRecipe(state, id)).kcal : 0), 0);
    const nSnacks = clamp(+state.profile.snacks || 0, 0, 3);
    for (let k = 0; k < nSnacks && kc < t.kcal - 150; k++) {
      const id = pickRecipe(pool, 'sn', highDay, recent, likes, rnd, cravings);
      if (!id) break;
      meals.push(id); kc += recipeMacros(findRecipe(state, id)).kcal;
    }
    out.push({ date, meals: meals.filter(Boolean), targetKcal: t.kcal, highDay });
  }
  // Jede Lust mindestens einmal einplanen, wenn es ein passendes Rezept gibt
  for (const c of cravings) {
    if (out.some((d) => d.meals.some((id) => cravingMatch(findRecipe(state, id), [c]).length))) continue;
    const hit = pool.find((r) => cravingMatch(r, [c]).length); if (!hit) continue;
    for (let i = out.length - 1; i >= 0; i--) { const d = out[i]; const k = d.meals.findIndex((id) => { const r = findRecipe(state, id); return r && r.type.some((x) => hit.type.includes(x)) && !cravingMatch(r, cravings).length; }); if (k >= 0) { d.meals[k] = hit.id; break; } }
  }
  return out;
}

function pickRecipe(pool, slot, highDay, recent, likes, rnd, cravings = []) {
  const cands = pool.filter((r) => r.type.includes(slot));
  if (!cands.length) return null;
  const scored = cands.map((r) => {
    let s = rnd();
    if (recent.includes(r.id)) s -= 0.8;
    if (highDay && r.carb === 'hoch') s += 0.35;
    if (!highDay && r.carb === 'hoch' && slot === 'ab') s -= 0.1;
    if (likes.some((l) => recipeText(r).includes(l))) s += 0.45;
    if (cravings.length && cravingMatch(r, cravings).length) s += 0.3;
    return [s, r.id];
  }).sort((a, b) => b[0] - a[0]);
  const id = scored[0][1];
  recent.push(id); if (recent.length > 6) recent.shift();
  return id;
}

export function findRecipe(state, id) { return allRecipes(state).find((r) => r.id === id); }

export function buildShopping(state, plan, persons, days) {
  const agg = {}; const free = {};
  for (const day of plan.slice(0, days)) {
    for (const id of day.meals) {
      const r = findRecipe(state, id); if (!r) continue;
      for (const i of r.ing) {
        if (Array.isArray(i)) {
          const [k, g] = i; if (!FOODS[k]) continue;
          agg[k] = (agg[k] || 0) + g * persons;
        } else {
          const fr = free[i.n] || (free[i.n] = { name: i.n, qty: i.q, n: 0, custom: !!r.custom });
          fr.n += persons;
        }
      }
    }
  }
  const items = Object.entries(agg).map(([k, g]) => {
    const f = FOODS[k];
    let qty; const bu = BUY_UNITS[k]; const u = f.unit === 'ml' ? 'ml' : 'g';
    if (bu) { const n = Math.max(1, Math.ceil(g / bu[1] - 0.15)); qty = bu[0] === 'stk' ? `${n} ${n === 1 ? 'Stk' : 'Stk'} (≈ ${Math.round(g)} ${u})` : `${n} ${n === 1 ? bu[2] : bu[3]} à ${bu[1] >= 1000 ? r1(bu[1] / 1000) + (u === 'ml' ? ' l' : ' kg') : bu[1] + ' ' + u} (${Math.round(g)} ${u} benötigt)`; }
    else if (f.unit === 'Stk' && f.pieceG) qty = `${Math.ceil(g / f.pieceG - 0.15)} Stk (≈ ${Math.round(g)} g)`;
    else if (f.unit === 'ml') qty = g >= 1000 ? `${r1(g / 1000)} l` : `${Math.round(g)} ml`;
    else qty = g >= 1000 ? `${r1(g / 1000)} kg` : `${Math.round(g)} g`;
    return { id: 'f:' + k, name: f.name, qty, cat: f.cat };
  });
  for (const fr of Object.values(free)) {
    const qty = fr.custom ? `${fr.qty || ''}${fr.n > 1 ? ' × ' + fr.n : ''}`.trim() : 'Vorrat prüfen';
    items.push({ id: 'x:' + fr.name, name: fr.name, qty, cat: 'sonst' });
  }
  const order = Object.keys(CATS);
  items.sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat) || a.name.localeCompare(b.name, 'de'));
  return items;
}

export function longevityScore(state, date) {
  const l = state.longevity?.[date] || {};
  let done = 0;
  for (const [k, , kind] of LONGEVITY_ITEMS) {
    if (kind === 'counter') done += Math.min(1, (+l[k] || 0) / 5);
    else if (l[k]) done += 1;
  }
  return Math.round((done / LONGEVITY_ITEMS.length) * 100);
}

/* ---------- Wellbeing ---------- */
export function wbBaseline(state, date, field, days = 7) {
  const vals = [];
  for (let i = 1; i <= days; i++) { const v = num(state.wellbeing?.[addDays(date, -i)]?.[field]); if (v !== null) vals.push(v); }
  if (vals.length < 3) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function readiness(state, date) {
  const w = state.wellbeing?.[date];
  if (!w) return null;
  const parts = [];
  const sl = num(w.sleepH); if (sl !== null) parts.push([clamp(((sl - 4) / 3.75) * 100, 0, 100), 2]);
  const ss = num(w.sleepScore); if (ss !== null) parts.push([clamp(ss, 0, 100), 1.5]);
  const hrv = num(w.hrv); const hb = wbBaseline(state, date, 'hrv');
  if (hrv !== null && hb) parts.push([clamp(50 + ((hrv / hb - 1) / 0.15) * 50, 0, 100), 2.5]);
  const rhr = num(w.rhr); const rb = wbBaseline(state, date, 'rhr');
  if (rhr !== null && rb) parts.push([clamp(80 - (rhr - rb) * 8, 0, 100), 1.5]);
  const bb = num(w.bodyBattery); if (bb !== null) parts.push([clamp(bb, 0, 100), 1.5]);
  const en = num(w.energy); if (en !== null) parts.push([(en - 1) * 25, 1]);
  const mo = num(w.mood); if (mo !== null) parts.push([(mo - 1) * 25, 0.5]);
  const so = num(w.soreness); if (so !== null) parts.push([(5 - so) * 25, 1]);
  const st = num(w.stress); if (st !== null) parts.push([(5 - st) * 25, 0.75]);
  if (!parts.length) return null;
  const score = Math.round(parts.reduce((a, [v, wt]) => a + v * wt, 0) / parts.reduce((a, [, wt]) => a + wt, 0));
  const level = score >= 75 ? 'gruen' : score >= 55 ? 'gelb' : 'rot';
  const text = level === 'gruen' ? 'Bereit – geplante Intensität ist okay.' : level === 'gelb' ? 'Moderat – Intensität nach Gefühl, Umfang halten.' : 'Erholung priorisieren – nur locker oder Ruhetag.';
  return { score, level, text };
}

export function recommendations(state, date) {
  const recs = [];
  const w = state.wellbeing?.[date] || {};
  const plan = planForDate(state, date);
  const t = nutritionTargets(state, date);
  const r = readiness(state, date);
  const add = (lvl, txt) => recs.push({ lvl, txt });
  if (!state.wellbeing?.[date]) add('info', 'Trag deinen Morgen-Check-in ein (Schlaf, HRV, Ruhepuls, Gefühl) – dann werden die Empfehlungen persönlich.');
  const sl = num(w.sleepH);
  if (sl !== null && sl < 6) add('warn', `Nur ${sl} h Schlaf: heute keine harten Intervalle. Power-Nap (≤ 20 min) vor 15 Uhr, Koffein-Stopp 14 Uhr, heute früher ins Bett.`);
  else if (sl !== null && sl < 7) add('info', `${sl} h Schlaf – okay, aber unter Ziel. Heute Abend 30 min früher ins Bett.`);
  const hrv = num(w.hrv); const hb = wbBaseline(state, date, 'hrv');
  if (hrv !== null && hb && hrv < hb * 0.9) add('warn', `HRV ${Math.round((1 - hrv / hb) * 100)} % unter deinem 7-Tage-Schnitt: Intensität raus, nur Z1/Z2 oder Ruhetag.`);
  if (hrv !== null && hb && hrv > hb * 1.05) add('good', 'HRV über deinem Schnitt – gute Erholung. Ein guter Tag für die Schlüsseleinheit.');
  const rhr = num(w.rhr); const rb = wbBaseline(state, date, 'rhr');
  if (rhr !== null && rb && rhr >= rb + 5) add('warn', `Ruhepuls ${Math.round(rhr - rb)} Schläge über Schnitt – mögliches Zeichen für Infekt, Übermüdung oder Flüssigkeitsmangel. Bei Krankheitsgefühl: kein Training.`);
  const bb = num(w.bodyBattery); if (bb !== null && bb < 30) add('warn', `Body Battery ${bb}: Energie sparen, kurze Pausen, kein Zusatzumfang.`);
  const st = num(w.stress); if (st !== null && st >= 4) add('info', 'Hoher Stress: 5 min Box-Atmung (4-4-4-4) oder 10 min Spaziergang ohne Handy wirken messbar.');
  const so = num(w.soreness); if (so !== null && so >= 4) add('info', 'Starker Muskelkater: lockere Bewegung, Protein 0,4 g/kg pro Mahlzeit, Schlaf. Kein Lauf-Intervall.');
  if (r && r.level === 'rot' && plan.sessions.some((s) => s.key)) add('warn', 'Readiness niedrig, aber Schlüsseleinheit geplant: Einheit verschieben (Sport → Tag tauschen) oder nur locker absolvieren.');
  if (plan.shift === 'nacht' || plan.shift === '24h') add('info', 'Dienst-Ernährung: Hauptmahlzeit vor dem Dienst; nachts proteinreiche, leichte Snacks (Quark, Nüsse, Edamame) statt Zucker; zwischen 2 und 6 Uhr möglichst wenig essen. Nach dem Dienst: Sonnenbrille auf dem Heimweg, dunkel & kühl schlafen.');
  if (plan.shift === 'post') add('info', 'Nach dem Dienst: erst schlafen (max. ~4 h, dann aufstehen und Tageslicht), abends normal ins Bett, um den Rhythmus zurückzuholen.');
  if (t.trainMin >= 150) add('info', `Langer Trainingstag (${t.trainMin} min): ca. ${t.carbsPerKg} g KH/kg heute, während der Einheit 60–90 g KH/h + Natrium, danach Protein + KH innerhalb 1 h.`);
  const log = sumFood(state.foodLog?.[date]);
  const hour = new Date().getHours();
  if (date === today() && hour >= 17 && log.p < t.protein * 0.6) add('info', `Protein bisher ${log.p} g von ${t.protein} g – Abendessen proteinreich planen (z. B. Fisch, Tofu, Quark).`);
  const l = state.longevity?.[date] || {};
  if ((+l.veg || 0) < 5) add('info', `Longevity: noch ${5 - (+l.veg || 0)} Portionen Gemüse/Obst bis zum Tagesziel. Ballaststoffe-Ziel ≥ 30–35 g.`);
  if (!recs.some((x) => x.lvl === 'warn') && r && r.level === 'gruen') add('good', 'Alles im grünen Bereich – zieh deinen Plan durch!');
  return recs;
}

/* ---------- Aufgaben & Gewohnheiten ---------- */
export function taskOccurs(t, date) {
  if (!t.date) return false;
  if (t.recur === 'none' || !t.recur) return t.date === date;
  if (date < t.date) return false;
  if (t.until && date > t.until) return false;
  if (t.recur === 'daily') return true;
  if (t.recur === 'weekdays') return weekday(date) < 5;
  if (t.recur === 'weekly') return weekday(date) === weekday(t.date);
  if (t.recur === 'monthly') return parseYmd(date).getDate() === parseYmd(t.date).getDate();
  return false;
}
export const taskDone = (t, date) => (t.doneDates || []).includes(date);
export function tasksForDate(state, date) { return state.tasks.filter((t) => taskOccurs(t, date)); }
export function overdueTasks(state, date) { return state.tasks.filter((t) => (t.recur === 'none' || !t.recur) && t.date < date && !taskDone(t, t.date)); }

export function habitStreak(h, date) {
  const dd = new Set(h.doneDates || []);
  let d = dd.has(date) ? date : addDays(date, -1);
  let n = 0;
  while (dd.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
export function habitRate(h, date, days = 30) {
  const dd = new Set(h.doneDates || []); let c = 0;
  for (let i = 0; i < days; i++) if (dd.has(addDays(date, -i))) c++;
  return Math.round((c / days) * 100);
}

export function dayProgress(state, date) {
  const tasks = tasksForDate(state, date);
  const plan = planForDate(state, date);
  const sessions = plan.sessions.filter((s) => s.sport !== 'rest');
  const log = state.trainingLog?.[date] || {};
  let total = tasks.length + state.habits.length + sessions.length;
  let done = tasks.filter((t) => taskDone(t, date)).length
    + state.habits.filter((h) => (h.doneDates || []).includes(date)).length
    + sessions.filter((_, i) => log[i]?.done).length;
  const items = [
    ...plan.sessions.map((x, i) => ({ kind: 'Training', fn: 'toggleSession', ref: String(i), title: x.title, min: x.min, sport: x.sport, done: !!log[i]?.done })).filter((x) => x.sport !== 'rest'),
    ...tasks.map((x) => ({ kind: 'Aufgabe', fn: 'toggleTask', ref: x.id, title: x.title, done: taskDone(x, date) })),
    ...state.habits.map((h) => ({ kind: 'Gewohnheit', fn: 'toggleHabit', ref: h.id, title: h.name || h.title, done: (h.doneDates || []).includes(date) })),
  ];
  if (!total) return { pct: 0, done: 0, total: 0, items };
  return { pct: Math.round((done / total) * 100), done, total, items };
}

// Trainingswoche (Mo–So) in Prozent: erledigte vs. geplante Minuten (ohne Mobility/Ruhetag)
export function weekTraining(state, date) {
  const ws = weekStart(date); let planned = 0, done = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i); const log = state.trainingLog?.[d] || {};
    planForDate(state, d).sessions.forEach((s, idx) => {
      if (['rest', 'mob'].includes(s.sport)) return;
      planned += s.min; if (log[idx]?.done) done += Math.min(+log[idx].min || s.min, s.min * 1.5);
    });
  }
  return { planned, done, pct: planned ? clamp(Math.round((done / planned) * 100), 0, 100) : 0 };
}

// Ernährung des Tages in Prozent: Mittel aus Kalorien- und Proteinziel (je max. 100 %)
// Ernährungs-Score des Tages: Kalorien 35 %, Protein 35 %, Wasser 15 %, Ballaststoffe 15 %.
// Deutlich zu viel essen (> 110 % des Ziels) senkt den Kalorien-Anteil wieder.
export function nutritionScore(state, date) {
  const t = nutritionTargets(state, date); const f = sumFood(state.foodLog?.[date]); const wl = (state.water?.[date] || 0) * 0.25;
  const rk = t.kcal ? f.kcal / t.kcal : 0; const kScore = rk <= 1 ? rk : rk <= 1.1 ? 1 : Math.max(0, 1 - (rk - 1.1) * 2);
  const parts = [
    { key: 'kcal', label: 'Kalorien', val: f.kcal, target: t.kcal, unit: 'kcal', w: 35, score: clamp(kScore, 0, 1), over: rk > 1.1 },
    { key: 'p', label: 'Protein', val: f.p, target: t.protein, unit: 'g', w: 35, score: clamp(t.protein ? f.p / t.protein : 0, 0, 1) },
    { key: 'water', label: 'Wasser', val: Math.round(wl * 10) / 10, target: t.water, unit: 'l', w: 15, score: clamp(t.water ? wl / t.water : 0, 0, 1) },
    { key: 'fib', label: 'Ballaststoffe', val: Math.round(f.fib || 0), target: t.fiber, unit: 'g', w: 15, score: clamp(t.fiber ? (f.fib || 0) / t.fiber : 0, 0, 1) },
  ];
  return { pct: Math.round(parts.reduce((a, x) => a + x.score * x.w, 0)), parts, kcal: f.kcal, target: t.kcal };
}
export function nutritionPct(state, date) { return nutritionScore(state, date).pct; }

export function trainingCompliance(state, date, days = 28) {
  let planned = 0, done = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(date, -i);
    const plan = planForDate(state, d).sessions.filter((s) => !['rest', 'mob'].includes(s.sport));
    const log = state.trainingLog?.[d] || {};
    plan.forEach((s, idx) => { planned += s.min; if (log[idx]?.done) done += +log[idx].min || s.min; });
  }
  return { planned, done, pct: planned ? Math.round((done / planned) * 100) : 0 };
}

export function totalTrainingHours(state) {
  let m = 0;
  for (const [d, log] of Object.entries(state.trainingLog || {})) {
    const plan = planForDate(state, d).sessions;
    for (const [i, e] of Object.entries(log)) if (e?.done) m += +e.min || plan[+i]?.min || 0;
  }
  return Math.round((m / 60) * 10) / 10;
}

export function goalProgress(g) {
  if (!g.krs?.length) return 0;
  return Math.round((g.krs.reduce((a, k) => a + clamp((+k.current || 0) / (+k.target || 1), 0, 1), 0) / g.krs.length) * 100);
}

export function seasonProgress(state, date) {
  const start = state.createdAt || date; const race = state.profile.raceDate;
  if (!isYmd(race)) return 0;
  const tot = daysBetween(start, race); if (tot <= 0) return 100;
  return clamp(Math.round((daysBetween(start, date) / tot) * 100), 0, 100);
}

export function businessWeekHours(state, date) {
  const ws = weekStart(date); let h = 0;
  for (let i = 0; i < 7; i++) h += +state.business.hours?.[addDays(ws, i)] || 0;
  return Math.round(h * 10) / 10;
}

/* ---------- Import (Garmin-CSV, Kurzbefehl-Text) ---------- */
export function parseCsv(text) {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : (firstLine.includes('\t') ? '\t' : ',');
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const FIELD_PATTERNS = [
  ['date', /^(datum|date|tag|kalenderdatum|day)$/i],
  ['trainingReadiness', /(training\s*readiness|trainingsbereitschaft)/i],
  ['vo2max', /vo2/i],
  ['spo2', /(spo2|pulsox|sauerstoff)/i],
  ['respiration', /(atmung|atemfrequenz|respiration)/i],
  ['sleepScore', /(schlaf|sleep).*(score|wert|qualit)/i],
  ['sleepDeep', /(tiefschlaf|deep\s*sleep)/i],
  ['sleepRem', /(rem[-\s]*(schlaf|sleep))/i],
  ['sleepH', /(schlaf|sleep)/i],
  ['hrv', /hrv/i],
  ['rhr', /(ruhe.*(puls|herz))|(resting.*(hr|heart))|^rhr$/i],
  ['bodyBattery', /body\s*battery/i],
  ['stress', /stress/i],
  ['weight', /(gewicht|weight)/i],
  ['steps', /(schritte|steps)/i],
  ['energy', /^(energie|energy)$/i],
  ['mood', /^(stimmung|mood)$/i],
  ['soreness', /(muskelkater|soreness)/i],
];

export function parseNumber(v) {
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (!s || s === '--') return null;
  const hm = s.match(/^(\d+)\s*h\s*(\d+)?\s*(m|min)?$/i); if (hm) return r1(+hm[1] + (+hm[2] || 0) / 60);
  const colon = s.match(/^(\d{1,2}):(\d{2})(:\d{2})?$/); if (colon) return r1(+colon[1] + +colon[2] / 60);
  s = s.replace(/[^\d,.-]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

export function parseDateAny(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${pad(+m[1])}-${pad(+m[2])}`;
  return null;
}

function normalizeWb(field, val) {
  if (val === null) return null;
  if (['sleepH', 'sleepDeep', 'sleepRem'].includes(field) && val > 24) return r1(val / 60); // Minuten -> Stunden
  if (field === 'stress' && val > 5) return { stressGarmin: val };
  if (['energy', 'mood', 'soreness'].includes(field)) return clamp(Math.round(val), 1, 5);
  return val;
}

export function importCsvWellbeing(state, text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { imported: 0, error: 'Keine Datenzeilen gefunden.' };
  const header = rows[0].map((h) => h.trim());
  const map = header.map((h) => (FIELD_PATTERNS.find(([, re]) => re.test(h)) || [null])[0]);
  const di = map.indexOf('date');
  if (di < 0) return { imported: 0, error: 'Keine Datumsspalte gefunden (erwartet z. B. „Datum“ oder „Date“).' };
  let n = 0;
  for (const r of rows.slice(1)) {
    const d = parseDateAny(r[di]); if (!d) continue;
    const entry = { ...(state.wellbeing[d] || {}) }; let any = false;
    map.forEach((f, i) => {
      if (!f || f === 'date') return;
      const v = normalizeWb(f, parseNumber(r[i])); if (v === null) return;
      if (typeof v === 'object') Object.assign(entry, v); else entry[f] = v;
      any = true;
    });
    if (any) { entry.src = 'import'; state.wellbeing[d] = entry; n++; }
  }
  return { imported: n, fields: [...new Set(map.filter((f) => f && f !== 'date'))] };
}

export function importTextWellbeing(state, text, fallbackDate) {
  text = String(text || '').trim();
  let obj = null;
  if (text.startsWith('{')) { try { obj = JSON.parse(text); } catch { return { imported: 0, error: 'JSON ungültig.' }; } }
  else {
    obj = {};
    for (const line of text.split(/[\n;]+/)) {
      const m = line.match(/^\s*([^:=]+?)\s*[:=]\s*(.+?)\s*$/); if (m) obj[m[1]] = m[2];
    }
  }
  let date = fallbackDate; const entry = {}; let any = false;
  for (const [k, v] of Object.entries(obj)) {
    const f = (FIELD_PATTERNS.find(([, re]) => re.test(k.trim())) || [null])[0];
    if (f === 'date') { const d = parseDateAny(v); if (d) date = d; continue; }
    if (!f) continue;
    const val = normalizeWb(f, parseNumber(v)); if (val === null) continue;
    if (typeof val === 'object') Object.assign(entry, val); else entry[f] = val;
    any = true;
  }
  if (!any) return { imported: 0, error: 'Keine bekannten Werte gefunden. Beispiel: „Schlaf: 7,5“, „HRV: 62“, „Ruhepuls: 48“.' };
  state.wellbeing[date] = { ...(state.wellbeing[date] || {}), ...entry, src: 'import' };
  return { imported: 1, date };
}

/* ---------- KI-Antworten robust lesen ---------- */
export function extractJson(text) {
  if (!text) return null;
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = [];
  if (fence) candidates.push(fence[1]);
  const a = text.indexOf('{'); const b = text.lastIndexOf('}');
  if (a >= 0 && b > a) candidates.push(text.slice(a, b + 1));
  for (const c of candidates) { try { return JSON.parse(c); } catch { /* nächster Versuch */ } }
  return null;
}

/* ---------- Leistung & Prognosen (wie Garmin: aus VO2max) ---------- */
// Jack Daniels' VDOT-Modell: Sauerstoffbedarf bei Tempo v (m/min) und durchhaltbarer Anteil bei Dauer t (min)
function vo2AtPace(v) { return -4.6 + 0.182258 * v + 0.000104 * v * v; }
function fracAtTime(t) { return 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t); }
export function predictRunSec(vo2max, meters) {
  if (!(vo2max > 20 && vo2max < 95) || !(meters > 0)) return null;
  let lo = 5, hi = 600; // Minuten
  for (let i = 0; i < 60; i++) { const t = (lo + hi) / 2; if (vo2AtPace(meters / t) > vo2max * fracAtTime(t)) lo = t; else hi = t; }
  return Math.round(((lo + hi) / 2) * 60);
}
export function currentVo2(state, date = today()) {
  for (let i = 0; i < 60; i++) { const v = +state.wellbeing[addDays(date, -i)]?.vo2max; if (v > 0) return v; }
  return +state.profile.vo2max > 0 ? +state.profile.vo2max : null;
}
export function racePredictions(vo2) {
  return [['5 km', 5000], ['10 km', 10000], ['Halbmarathon', 21097.5], ['Marathon', 42195]].map(([name, m]) => ({ name, m, sec: predictRunSec(vo2, m) }));
}
// Rad: Geschwindigkeit aus Leistung (Luft- + Rollwiderstand, flach), dann Höhenmeter-Aufschlag
export function bikeSpeedKmh(watts, massKg, cda = 0.3, crr = 0.004) {
  if (!(watts > 0)) return null;
  let lo = 1, hi = 25;
  for (let i = 0; i < 60; i++) { const v = (lo + hi) / 2; const p = 0.5 * 1.2 * cda * v ** 3 + crr * massKg * 9.81 * v; if (p > watts) hi = v; else lo = v; }
  return r1(((lo + hi) / 2) * 3.6);
}
export function ironmanFrom({ vo2, ftp, cssSec, weightKg }) {
  const mar = vo2 ? predictRunSec(vo2, 42195) : null;
  const swim = +cssSec > 0 ? Math.round(+cssSec * 1.1 * 38) : null; // CSS + 10 % über 3,8 km
  const v = +ftp > 0 ? bikeSpeedKmh(+ftp * 0.7, (+weightKg || 75) + 9) : null; // 70 % FTP, Rad 9 kg
  const bike = v ? Math.round((180 / (v / 1.07)) * 3600) : null; // +7 % für ~1.500 Hm in Klagenfurt
  const run = mar ? Math.round(mar * 1.2) : null; // Ironman-Marathon ~20 % langsamer als frisch
  const trans = 600;
  const total = swim && bike && run ? swim + bike + run + trans : null;
  return { swim, bike, run, trans, total, bikeKmh: v ? r1(v / 1.07) : null, marathon: mar };
}
export function ironmanEstimate(state, date = today()) {
  const p = state.profile;
  return ironmanFrom({ vo2: currentVo2(state, date), ftp: p.ftp, cssSec: p.cssSec, weightKg: p.weightKg });
}
// Was-wäre-wenn: VO2max ist relativ zum Körpergewicht (ml/kg/min) – weniger Gewicht = höhere relative VO2max
export function whatIf(state, { vo2, ftp, cssSec, weightKg }, date = today()) {
  const w0 = +state.profile.weightKg || weightKg;
  const effVo2 = vo2 ? r1(vo2 * (w0 / weightKg)) : null;
  return { ...ironmanFrom({ vo2: effVo2, ftp, cssSec, weightKg }), effVo2, wkg: ftp && weightKg ? Math.round((ftp / weightKg) * 100) / 100 : null };
}
export function fmtDur(sec) {
  if (!(sec > 0)) return '–';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60);
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
// Trainingsbelastung nach Session-RPE (Minuten × RPE), Fitness (42 T.), Ermüdung (7 T.), Form = Fitness − Ermüdung
export function loadSeries(state, date, days = 90) {
  let ctl = 0, atl = 0; const out = [];
  const start = addDays(date, -(days + 60));
  for (let i = 0; i <= days + 60; i++) {
    const d = addDays(start, i); const log = state.trainingLog[d] || {};
    let load = 0; for (const k of Object.keys(log)) if (log[k]?.done) load += (+log[k].min || 0) * (+log[k].rpe || 4) / 10;
    ctl += (load - ctl) / 42; atl += (load - atl) / 7;
    if (i > 60) out.push({ d, load: Math.round(load), ctl: r1(ctl), atl: r1(atl), tsb: r1(ctl - atl) });
  }
  return out;
}
export function volumeBySport(state, date, weeks = 12) {
  const res = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const ws = addDays(weekStart(date), -7 * w); const v = { ws, swim: 0, bike: 0, run: 0, strength: 0 };
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i); const log = state.trainingLog[d]; if (!log) continue;
      const plan = planForDate(state, d).sessions;
      for (const k of Object.keys(log)) { if (!log[k]?.done) continue; const sp = plan[k]?.sport; const key = sp === 'swim' || sp === 'bike' || sp === 'run' ? sp : sp === 'strength' || sp === 'kraft' ? 'strength' : sp === 'brick' ? 'bike' : null; if (key) v[key] += (+log[k].min || 0) / 60; }
    }
    res.push(v);
  }
  return res;
}
export function hrvBaseline(state, date) {
  const vals = []; for (let i = 1; i <= 21; i++) { const v = +state.wellbeing[addDays(date, -i)]?.hrv; if (v > 0) vals.push(v); }
  if (vals.length < 5) return null;
  const m = vals.reduce((a, b) => a + b, 0) / vals.length; const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length);
  return { lo: Math.round(m - sd), hi: Math.round(m + sd), mean: Math.round(m) };
}
export function rolling(arr, n) {
  return arr.map((_, i) => { const w = arr.slice(Math.max(0, i - n + 1), i + 1).filter((v) => v !== null && v !== undefined); return w.length ? Math.round((w.reduce((a, b) => a + b, 0) / w.length) * 10) / 10 : null; });
}

/* ---------- Erfolge (Abzeichen) ---------- */
export function achievements(state, date = today()) {
  const th = totalTrainingHours(state);
  const bestStreak = Math.max(0, ...state.habits.map((h) => habitStreak(h, date)));
  const lonDays = Object.keys(state.longevity || {}).filter((d) => longevityScore(state, d) >= 80).length;
  const cme = (state.work?.cme || []).reduce((a, c) => a + (+c.points || 0), 0);
  const fullDays = Array.from({ length: 60 }, (_, i) => addDays(date, -i)).filter((d) => dayProgress(state, d).pct === 100).length;
  const wb = Object.keys(state.wellbeing || {}).length;
  const vo2 = currentVo2(state, date);
  const list = [
    ['🏁', 'Erster Schritt', 'Erste Trainingseinheit erledigt', th > 0],
    ['⏱️', '25 Stunden', '25 h Training gesammelt', th >= 25],
    ['💯', '100 Stunden', '100 h Training gesammelt', th >= 100],
    ['🦾', '250 Stunden', '250 h – halber Weg zum Ironman-Umfang', th >= 250],
    ['🔥', '7-Tage-Streak', 'Eine Gewohnheit 7 Tage am Stück', bestStreak >= 7],
    ['🌋', '30-Tage-Streak', 'Eine Gewohnheit 30 Tage am Stück', bestStreak >= 30],
    ['🎯', 'Perfekter Tag', 'Alles an einem Tag erledigt', fullDays >= 1],
    ['🌟', '10 perfekte Tage', '10 Tage mit 100 % (letzte 60 Tage)', fullDays >= 10],
    ['🥦', 'Longevity-Woche', '7 Tage mit ≥ 80 % Longevity-Score', lonDays >= 7],
    ['🫐', 'Longevity-Profi', '30 Tage mit ≥ 80 % Longevity-Score', lonDays >= 30],
    ['💚', 'Körper-Tagebuch', '30 Tage Wellbeing-Werte', wb >= 30],
    ['🛒', 'Meal-Prepper', 'Ersten Essensplan angenommen', !!state.mealPlan],
    ['🩺', 'Wissensdurst', '50 Fortbildungspunkte', cme >= 50],
    ['🚀', 'VO2max 50+', 'VO2max von 50 oder mehr', vo2 >= 50],
  ];
  return list.map(([icon, title, desc, done]) => ({ icon, title, desc, done: !!done }));
}

/* ---------- Erkenntnisse aus den eigenen Daten ---------- */
// Vergleicht Gruppen von Tagen; zeigt nur Aussagen mit genug Datenpunkten (Zusammenhang, keine Kausalität)
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
function dayCompletion(state, d) {
  const plan = planForDate(state, d).sessions.filter((x) => !['rest', 'mob'].includes(x.sport)); if (!plan.length) return null;
  const log = state.trainingLog[d] || {}; const all = planForDate(state, d).sessions;
  let pl = 0, dn = 0; all.forEach((x, i) => { if (['rest', 'mob'].includes(x.sport)) return; pl++; if (log[i]?.done) dn++; });
  return pl ? dn / pl : null;
}
export function insights(state, date = today(), days = 90) {
  const out = []; const wb = state.wellbeing || {};
  const ds = Array.from({ length: days }, (_, i) => addDays(date, -i)).reverse();
  const after = (d) => state.shifts?.[addDays(d, -1)];
  const isNightAfter = (d) => ['nacht', '24h'].includes(after(d));
  const pctDiff = (a, b) => Math.round(((a - b) / b) * 100);
  const MIN = 4;
  // 1) HRV nach Nacht-/24-h-Dienst
  const hN = ds.filter((d) => isNightAfter(d) && wb[d]?.hrv).map((d) => +wb[d].hrv);
  const hO = ds.filter((d) => !isNightAfter(d) && wb[d]?.hrv).map((d) => +wb[d].hrv);
  if (hN.length >= MIN && hO.length >= MIN) { const p = pctDiff(mean(hN), mean(hO)); if (Math.abs(p) >= 5) out.push({ icon: '🌙', key: 'hrvNight', title: `HRV nach Nachtdiensten ${p < 0 ? p : '+' + p} %`, text: `Am Tag nach Nacht- oder 24-h-Diensten liegt deine HRV im Schnitt bei ${Math.round(mean(hN))} statt ${Math.round(mean(hO))} ms (${hN.length} Dienste). Plane danach Ruhe oder nur lockere Einheiten.`, n: hN.length, strength: Math.abs(p) }); }
  // 2) Schlaf ≥ 7 h und Trainingsumsetzung
  const cG = [], cB = [];
  ds.forEach((d) => { const s = +wb[d]?.sleepH; const c = dayCompletion(state, d); if (!s || c === null) return; (s >= 7 ? cG : cB).push(c); });
  if (cG.length >= MIN && cB.length >= MIN) { const a = Math.round(mean(cG) * 100), b = Math.round(mean(cB) * 100); if (Math.abs(a - b) >= 5) out.push({ icon: '😴', key: 'sleepTrain', title: `Mit ≥ 7 h Schlaf: ${a} % statt ${b} %`, text: `An Tagen nach mindestens 7 Stunden Schlaf schaffst du ${a} % deiner geplanten Einheiten, nach kürzeren Nächten ${b} %. Schlaf ist dein stärkster Trainingshebel.`, n: cG.length + cB.length, strength: Math.abs(a - b) }); }
  // 3) Ruhepuls nach Diensten
  const rN = ds.filter((d) => isNightAfter(d) && wb[d]?.rhr).map((d) => +wb[d].rhr);
  const rO = ds.filter((d) => !isNightAfter(d) && wb[d]?.rhr).map((d) => +wb[d].rhr);
  if (rN.length >= MIN && rO.length >= MIN) { const dv = Math.round(mean(rN) - mean(rO)); if (dv >= 2) out.push({ icon: '❤️', key: 'rhrNight', title: `Ruhepuls +${dv} bpm nach Nachtdiensten`, text: `Ein erhöhter Ruhepuls zeigt, dass sich dein Körper noch erholt. Nach Diensten lieber Zone 1 oder Mobility statt Intervallen.`, n: rN.length, strength: dv * 3 }); }
  // 4) HRV-Trend 14 Tage
  const h14 = ds.slice(-14).map((d) => +wb[d]?.hrv).filter(Boolean), hP = ds.slice(-28, -14).map((d) => +wb[d]?.hrv).filter(Boolean);
  if (h14.length >= 7 && hP.length >= 7) { const p = pctDiff(mean(h14), mean(hP)); if (Math.abs(p) >= 3) out.push({ icon: p > 0 ? '📈' : '📉', key: 'hrvTrend', title: `HRV-Trend ${p > 0 ? '+' : ''}${p} % in 2 Wochen`, text: p > 0 ? `Deine HRV steigt (${Math.round(mean(hP))} → ${Math.round(mean(h14))} ms) – ein Zeichen, dass du das Training gut verarbeitest.` : `Deine HRV sinkt (${Math.round(mean(hP))} → ${Math.round(mean(h14))} ms). Achte auf Schlaf, Stress und eine Entlastungswoche.`, n: h14.length, strength: Math.abs(p) * 2 }); }
  // 5) Bester Trainingstag
  const byWd = Array.from({ length: 7 }, () => []);
  ds.forEach((d) => { const c = dayCompletion(state, d); if (c !== null) byWd[weekday(d)].push(c); });
  const wdNames = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const rates = byWd.map((a, i) => [a.length >= 4 ? mean(a) : null, i]).filter((x) => x[0] !== null).sort((a, b) => b[0] - a[0]);
  if (rates.length >= 3 && rates[0][0] - rates[rates.length - 1][0] >= 0.15) out.push({ icon: '💪', key: 'bestDay', title: `${wdNames[rates[0][1]]} ist dein stärkster Tag`, text: `${wdNames[rates[0][1]]}s erledigst du ${Math.round(rates[0][0] * 100)} % deiner Einheiten, ${wdNames[rates[rates.length - 1][1]]}s nur ${Math.round(rates[rates.length - 1][0] * 100)} %. Lege Schlüsseleinheiten auf starke Tage.`, n: rates.length, strength: Math.round((rates[0][0] - rates[rates.length - 1][0]) * 60) });
  // 6) Schritte im Dienst vs. frei
  const sT = ds.filter((d) => ['tag', 'frueh', 'spaet'].includes(state.shifts?.[d]) && wb[d]?.steps).map((d) => +wb[d].steps);
  const sF = ds.filter((d) => !state.shifts?.[d] && wb[d]?.steps).map((d) => +wb[d].steps);
  if (sT.length >= MIN && sF.length >= MIN) { const p = pctDiff(mean(sT), mean(sF)); if (Math.abs(p) >= 10) out.push({ icon: '👟', key: 'steps', title: `Im Dienst ${p > 0 ? '+' : ''}${p} % Schritte`, text: `An Diensttagen gehst du im Schnitt ${Math.round(mean(sT)).toLocaleString('de-DE')} Schritte, an freien Tagen ${Math.round(mean(sF)).toLocaleString('de-DE')}. ${p > 0 ? 'Die Klinik zählt als Alltagsbewegung – an freien Tagen bewusst spazieren gehen.' : ''}`.trim(), n: sT.length, strength: Math.min(30, Math.abs(p) / 2) }); }
  // 7) VO2max-Entwicklung
  const v = ds.map((d) => +wb[d]?.vo2max).filter(Boolean);
  if (v.length >= 10) { const dv = Math.round((v[v.length - 1] - v[0]) * 10) / 10; if (Math.abs(dv) >= 0.5) out.push({ icon: '🚀', key: 'vo2', title: `VO2max ${dv > 0 ? '+' : ''}${String(dv).replace('.', ',')} in ${days} Tagen`, text: `Von ${String(v[0]).replace('.', ',')} auf ${String(v[v.length - 1]).replace('.', ',')}. Laut Prognose entspricht das ${dv > 0 ? 'einem etwa ' + Math.round(Math.abs((predictRunSec(v[0], 42195) - predictRunSec(v[v.length - 1], 42195)) / 60)) + ' Minuten schnelleren' : 'einem langsameren'} Marathon.`, n: v.length, strength: Math.abs(dv) * 12 }); }
  // 8) Protein-Ziel
  const fd = ds.filter((d) => (state.foodLog?.[d] || []).length && d !== date);
  if (fd.length >= 7) { const hit = fd.filter((d) => sumFood(state.foodLog[d]).p >= nutritionTargets(state, d).protein * 0.9).length; const r = Math.round((hit / fd.length) * 100); out.push({ icon: '🥚', key: 'protein', title: `Protein-Ziel an ${r} % der Tage`, text: r >= 70 ? `Stark: An ${hit} von ${fd.length} erfassten Tagen ≥ 90 % deines Proteinziels – wichtig für Regeneration und Muskelerhalt.` : `Nur an ${hit} von ${fd.length} Tagen erreicht. Einfacher Hebel: 30 g Protein zum Frühstück (Skyr, Eier, Quark).`, n: fd.length, strength: r >= 70 ? 10 : 18 }); }
  return out.sort((a, b) => b.strength - a.strength);
}

/* ---------- Schlafenszeit-Empfehlung ---------- */
const toMin = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : null; };
const fromMin = (m) => { m = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
// Empfiehlt, wann man heute Abend ins Bett sollte – aus Dienst morgen (Aufstehen 1 h vor Dienstbeginn),
// Schlafschuld der letzten 7 Nächte, HRV/Readiness und dem Training von heute und morgen.
export function bedtimeAdvice(state, date = today()) {
  const st = state.settings || {}; const times = st.shiftTimes || {}; const tm = addDays(date, 1);
  const shiftT = state.shifts?.[tm] || 'frei'; const shiftToday = state.shifts?.[date] || 'frei';
  const reasons = []; let need = 480; // 8 h Grundbedarf für Ausdauersportler
  const last = Array.from({ length: 7 }, (_, i) => num(state.wellbeing?.[addDays(date, -i)]?.sleepH)).filter((v) => v !== null);
  const avg7 = last.length >= 3 ? last.reduce((a, b) => a + b, 0) / last.length : null;
  if (avg7 !== null) {
    const debt = Math.round((8 - avg7) * 60);
    if (debt >= 20) { const add = Math.min(45, Math.round(debt / 2)); need += add; reasons.push(`Schlafschuld: Ø ${n1de(avg7)} h in den letzten Nächten → +${add} min`); }
    else reasons.push(`Ø ${n1de(avg7)} h Schlaf in den letzten Nächten – gut`);
  }
  const w = state.wellbeing?.[date] || {}; const hb = wbBaseline(state, date, 'hrv', 28); const hrv = num(w.hrv);
  if (hrv !== null && hb && hrv < hb * 0.9) { need += 20; reasons.push(`HRV ${Math.round(hrv)} ms unter deiner Basis → +20 min Erholung`); }
  const rd = readiness(state, date); if (rd && rd.score < 50) { need += 15; reasons.push(`Readiness ${rd.score} → +15 min`); }
  const planMin = (d) => planForDate(state, d).sessions.filter((x) => !['rest', 'mob'].includes(x.sport)).reduce((a, x) => a + x.min, 0);
  const pT = planMin(date); const pM = planMin(tm); const keyM = planForDate(state, tm).sessions.some((x) => x.key);
  if (pT >= 120) { need += 20; reasons.push(`heute ${Math.round(pT / 6) / 10} h Training → +20 min`); }
  if (keyM) { need += 15; reasons.push('morgen Schlüsseleinheit → +15 min'); }
  need = Math.min(need, 570);
  const out = { shift: shiftT, need, reasons, avg7 };
  if (shiftT === 'nacht' || (shiftT === '24h' && toMin(times['24h']) >= 15 * 60)) {
    const start = toMin(times[shiftT]) ?? 1200;
    return { ...out, mode: 'night', bed: '23:00', wake: '09:30',
      nap: `${fromMin(start - 6 * 60)}–${fromMin(start - 4 * 60 - 30)}`,
      text: `Morgen Nachtdienst ab ${fromMin(start)}: Heute normal ins Bett, morgen ausschlafen und am Nachmittag 90 min Vorschlaf. Kein Koffein mehr 6 h vor dem geplanten Schlaf nach dem Dienst.` };
  }
  if (shiftToday === '24h' && (state.shifts?.[addDays(date, -1)] || 'frei') !== '24h') {
    return { ...out, mode: 'onCall', bed: '–', wake: '–', text: 'Heute 24-h-Dienst: Schlaf, wann immer es ruhig ist – schon 20–30 min Power-Nap helfen. Morgen nach dem Dienst 2–3 h Erholungsschlaf, abends normal ins Bett.' };
  }
  if (shiftToday === 'nacht') {
    return { ...out, mode: 'postNight', bed: '08:30', wake: '13:30', text: 'Nach dem Nachtdienst: direkt nach Hause, Sonnenbrille auf dem Heimweg, Raum abdunkeln und bis etwa 13:30 schlafen. Abends früh ins Bett, damit du schnell wieder in den Tagrhythmus kommst.' };
  }
  const startT = shiftT !== 'frei' && shiftT !== 'post' && shiftT !== 'urlaub' ? toMin(times[shiftT]) : null;
  const wakeM = startT !== null ? startT - 60 : toMin(st.wakeFree) ?? 450;
  const bedM = wakeM - need - 15; // 15 min zum Einschlafen
  return { ...out, mode: startT !== null ? 'work' : 'free', wake: fromMin(wakeM), bed: fromMin(bedM), shiftStart: startT !== null ? fromMin(startT) : null,
    windDown: fromMin(bedM - 60),
    text: startT !== null ? `Morgen ${shiftT === 'frueh' ? 'Frühdienst' : shiftT === 'tag' ? 'Tagdienst' : shiftT === 'spaet' ? 'Spätdienst' : '24-h-Dienst'} ab ${fromMin(startT)} → aufstehen um ${fromMin(wakeM)}.` : `Morgen frei → aufstehen um ${fromMin(wakeM)} (gleichmäßiger Rhythmus hilft der HRV).` };
}
function n1de(v) { return (Math.round(v * 10) / 10).toString().replace('.', ','); }

/* ---------- Verletzungen ---------- */
export const INJURY_PARTS = [
  ['Knie', ['run']], ['Achillessehne', ['run']], ['Schienbein (Shin Splints)', ['run']], ['Fuß / Plantarfaszie', ['run']], ['Sprunggelenk', ['run']],
  ['Hüfte / Leiste', ['run']], ['Oberschenkel / Hamstrings', ['run']], ['Wade', ['run']], ['Rücken unten', ['strength']], ['Nacken', ['bike']],
  ['Schulter', ['swim', 'strength']], ['Ellbogen / Handgelenk', ['swim', 'strength']], ['Sonstiges', []],
];
export const SPORT_NAMES = { swim: 'Schwimmen', bike: 'Rad', run: 'Laufen', strength: 'Kraft' };
const ALT = { run: ['bike', 'swim'], bike: ['swim', 'run'], swim: ['bike', 'run'], strength: ['mob'] };
const ALT_TEXT = { bike: ['🚴', 'Rad locker (Ersatz)', 'Ersatzeinheit: Rad oder Rolle in Zone 1–2, gleiche Dauer. Hält die Ausdauer, schont die betroffene Struktur.'],
  swim: ['🏊', 'Schwimmen / Aqua-Jogging (Ersatz)', 'Ersatzeinheit: lockeres Schwimmen oder Aqua-Jogging, gleiche Dauer. Sehr gelenkschonend.'],
  run: ['🏃', 'Laufen locker (Ersatz)', 'Ersatzeinheit: lockerer Lauf in Zone 2, gleiche Dauer.'],
  mob: ['🧘', 'Reha & Mobility (Ersatz)', 'Statt Kraft: Physio-Übungen, Mobility und Stabilisation ohne Schmerzen.'] };
export function activeInjuries(state, date = today()) {
  return (state.injuries || []).filter((x) => x.from && x.from <= date && (!x.healed || x.healed > date));
}
function applyInjuries(state, date, plan) {
  const inj = activeInjuries(state, date); if (!inj.length || plan.phase?.key === 'race') return plan;
  const avoid = new Set(inj.flatMap((x) => x.avoid || []));
  if (!avoid.size) return { ...plan, injured: inj };
  let changed = false;
  const sessions = plan.sessions.map((x) => {
    const sp = x.sport === 'brick' ? 'bike' : x.sport === 'kraft' ? 'strength' : x.sport;
    const hit = avoid.has(sp) || (x.sport === 'brick' && avoid.has('run'));
    if (!hit) return x;
    const alt = (ALT[sp] || []).find((a) => !avoid.has(a)) || 'mob'; const [, title, desc] = ALT_TEXT[alt];
    changed = true;
    return { ...x, sport: alt, title, key: false, min: alt === 'mob' ? Math.min(x.min, 30) : x.min, desc: `${desc} (statt ${x.title}, wegen ${inj.map((i) => i.part).join(', ')})` };
  });
  if (!changed) return { ...plan, injured: inj };
  return { ...plan, sessions, injured: inj, note: (`🩹 Plan wegen Verletzung angepasst: ${[...avoid].map((a) => SPORT_NAMES[a]).join(', ')} pausiert.` + (plan.note ? ' ' + plan.note : '')).trim() };
}

/* ---------- Challenges mit Freunden (ohne Server, per Link) ---------- */
export const CHALLENGE_METRICS = {
  steps: { label: 'Schritte', unit: 'Schritte', icon: '👟' },
  trainH: { label: 'Trainingsstunden', unit: 'h', icon: '⏱️' },
  runH: { label: 'Laufstunden', unit: 'h', icon: '🏃' },
  bikeH: { label: 'Radstunden', unit: 'h', icon: '🚴' },
  swimH: { label: 'Schwimmstunden', unit: 'h', icon: '🏊' },
  sleep7: { label: 'Nächte ≥ 7 h Schlaf', unit: 'Nächte', icon: '😴' },
  waterDays: { label: 'Tage Trinkziel erreicht', unit: 'Tage', icon: '💧' },
  perfectDays: { label: 'Tage alles erledigt', unit: 'Tage', icon: '✅' },
};
export const CHALLENGE_TEMPLATES = [
  { title: '7 Tage · 70.000 Schritte', metric: 'steps', target: 70000, days: 7 },
  { title: '30 Tage · 25 h Training', metric: 'trainH', target: 25, days: 30 },
  { title: 'Lauf-Monat · 10 h', metric: 'runH', target: 10, days: 30 },
  { title: 'Schlaf-Challenge · 14 Nächte ≥ 7 h', metric: 'sleep7', target: 14, days: 14 },
  { title: 'Trink-Challenge · 21 Tage', metric: 'waterDays', target: 21, days: 21 },
  { title: 'Perfekte Woche', metric: 'perfectDays', target: 7, days: 7 },
];
export function challengeValue(state, c, date = today()) {
  const end = c.end < date ? c.end : date; let v = 0;
  for (let d = c.start; d <= end; d = addDays(d, 1)) {
    const w = state.wellbeing?.[d] || {};
    if (c.metric === 'steps') v += +w.steps || 0;
    else if (c.metric === 'sleep7') v += +w.sleepH >= 7 ? 1 : 0;
    else if (c.metric === 'waterDays') { const tg = nutritionTargets(state, d).water; v += (state.water?.[d] || 0) * 0.25 >= tg - 0.01 ? 1 : 0; }
    else if (c.metric === 'perfectDays') v += d < date && dayCompletion(state, d) === 100 ? 1 : 0;
    else {
      const log = state.trainingLog?.[d]; if (!log) continue; const plan = planForDate(state, d).sessions;
      for (const k of Object.keys(log)) { if (!log[k]?.done) continue; const sp = plan[k]?.sport; const m = (+log[k].min || 0) / 60;
        if (c.metric === 'trainH' || (c.metric === 'runH' && sp === 'run') || (c.metric === 'bikeH' && (sp === 'bike' || sp === 'brick')) || (c.metric === 'swimH' && sp === 'swim')) v += m; }
    }
  }
  return Math.round(v * 10) / 10;
}
const cleanStr = (x, n) => String(x ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
// Eingehende Daten aus einem Link sind fremd: streng prüfen
export function sanitizeChallenge(o) {
  if (!o || typeof o !== 'object') return null;
  const ymd = (d) => (isYmd(d) ? d : null);
  const c = { id: cleanStr(o.id, 24).replace(/[^a-z0-9]/gi, ''), title: cleanStr(o.title, 60), metric: o.metric, target: +o.target, start: ymd(o.start), end: ymd(o.end) };
  if (!c.id || !c.title || !CHALLENGE_METRICS[c.metric] || !(c.target > 0 && c.target < 1e8) || !c.start || !c.end || c.end < c.start || daysBetween(c.start, c.end) > 366) return null;
  const ppl = (Array.isArray(o.p) ? o.p : []).slice(0, 30).map((x) => ({ name: cleanStr(x?.n, 24), value: Math.max(0, Math.min(1e8, +x?.v || 0)), at: ymd(x?.a) || null })).filter((x) => x.name);
  return { ...c, people: ppl };
}
export function encodeChallenge(state, c, date = today()) {
  const me = cleanStr(state.settings.nick || state.profile.name || 'Ich', 24);
  const p = [{ n: me, v: challengeValue(state, c, date), a: date }, ...(c.people || []).filter((x) => x.name !== me).map((x) => ({ n: x.name, v: x.value, a: x.at }))];
  const json = JSON.stringify({ v: 1, id: c.id, title: c.title, metric: c.metric, target: c.target, start: c.start, end: c.end, p });
  return btoa(String.fromCharCode(...new TextEncoder().encode(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeChallenge(code) {
  try {
    const b = atob(String(code).replace(/-/g, '+').replace(/_/g, '/'));
    return sanitizeChallenge(JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (ch) => ch.charCodeAt(0)))));
  } catch { return null; }
}
// Link übernehmen: neue Challenge anlegen oder Stände der anderen aktualisieren (der eigene Name wird nie überschrieben)
export function mergeChallenge(state, inc) {
  const me = state.settings.nick || state.profile.name || 'Ich';
  let c = state.challenges.find((x) => x.id === inc.id);
  if (!c) { c = { id: inc.id, title: inc.title, metric: inc.metric, target: inc.target, start: inc.start, end: inc.end, people: [] }; state.challenges.unshift(c); }
  for (const p of inc.people) {
    if (p.name === me) continue;
    const old = c.people.find((x) => x.name === p.name);
    if (!old) c.people.push(p); else if (!old.at || !p.at || p.at >= old.at) Object.assign(old, p);
  }
  return c;
}
export function challengeBoard(state, c, date = today()) {
  const me = state.settings.nick || state.profile.name || 'Ich';
  const rows = [{ name: me, value: challengeValue(state, c, date), me: true }, ...(c.people || []).filter((x) => x.name !== me).map((x) => ({ ...x, me: false }))];
  rows.sort((a, b) => b.value - a.value);
  return rows.map((r, i) => ({ ...r, rank: i + 1, pct: Math.min(100, Math.round((r.value / c.target) * 100)) }));
}

/* ---------- Worauf ich diese Woche Lust habe ---------- */
const CRAVE_SYN = { nudeln: ['pasta', 'spaghetti', 'nudel'], pasta: ['pasta', 'nudel'], huhn: ['hähnchen', 'pute'], hühnchen: ['hähnchen'], chicken: ['hähnchen'], fleisch: ['hähnchen', 'pute', 'rind', 'bolognese'],
  fisch: ['lachs', 'thunfisch', 'kabeljau', 'sardine'], ei: ['ei ', 'rührei', 'eier', 'shakshuka'], eier: ['ei ', 'rührei', 'eier', 'shakshuka'], vegan: ['tofu', 'tempeh', 'linsen', 'kichererbse'],
  vegetarisch: ['tofu', 'linsen', 'feta', 'ei '], scharf: ['chili', 'curry', 'shakshuka'], indisch: ['dal', 'curry'], mexikanisch: ['chili', 'wrap'], salat: ['salat'], bowl: ['bowl'], süß: ['beeren', 'banane', 'porridge', 'oats', 'apfel'],
  frühstück: ['oats', 'porridge', 'rührei', 'skyr'], linsen: ['linse'], bohnen: ['bohne', 'chili', 'edamame'] };
export function cravingTerms(c) { const k = String(c).toLowerCase().trim(); return [k, ...(CRAVE_SYN[k] || [])].filter((x) => x.length >= 2); }
export function cravingMatch(r, cravings) {
  if (!r) return []; const words = recipeText(r).split(/[^a-zäöüß]+/).filter(Boolean);
  const hit = (t) => { t = t.trim(); if (t.length <= 3) return words.some((w) => w === t || w === t + 'er'); const st = t.replace(/(en|e|n|s)$/, ''); return words.some((w) => w.includes(st)); };
  return cravings.filter((c) => cravingTerms(c).some(hit));
}
export function activeCravings(state, date = today()) {
  const c = state.cravings; return c && c.week === weekStart(date) && Array.isArray(c.items) ? c.items : [];
}
export function unmatchedCravings(state, date = today()) {
  const pool = allRecipes(state).filter((r) => recipeAllowed(state, r));
  return activeCravings(state, date).filter((c) => !pool.some((r) => cravingMatch(r, [c]).length));
}

// Menge in Rezepten alltagstauglich: „½ Avocado (75 g)“, „2 Eier“, „120 g Kichererbsen (½ Dose)“
const FRAC = (x) => { const w = Math.floor(x); const r = x - w; const q = r < 0.13 ? '' : r < 0.38 ? '¼' : r < 0.63 ? '½' : r < 0.88 ? '¾' : null; if (q === null) return String(w + 1); return (w ? String(w) : '') + q || '¼'; };
export function friendlyAmount(k, g) {
  const f = FOODS[k]; if (!f) return { amount: `${g} g`, name: k };
  const u = f.unit === 'ml' ? 'ml' : 'g'; const bu = BUY_UNITS[k];
  if (bu && bu[0] === 'stk') { const x = g / bu[1]; const one = x <= 1.12; return { amount: FRAC(x), name: one ? bu[2] : bu[3], hint: `${Math.round(g)} ${u}` }; }
  if (f.unit === 'Stk' && f.pieceG) { const x = g / f.pieceG; return { amount: FRAC(x), name: f.name, hint: `${Math.round(g)} g` }; }
  if (bu && bu[0] === 'pack' && bu[1] < 1000 && g / bu[1] >= 0.2) return { amount: `${Math.round(g)} ${u}`, name: f.name, hint: `≈ ${FRAC(g / bu[1])} ${g / bu[1] <= 1.12 ? bu[2] : bu[3]}` };
  if (u === 'ml' && g <= 20) return { amount: g <= 7 ? '1 TL' : g <= 17 ? '1 EL' : '1½ EL', name: f.name, hint: `${g} ml` };
  if (['olivenoel', 'erdnussbutter', 'honig', 'chia', 'leinsamen', 'butter'].includes(k) && g <= 25) return { amount: g <= 6 ? '1 TL' : g <= 12 ? '1 EL' : g <= 18 ? '1½ EL' : '2 EL', name: f.name, hint: `${g} g` };
  return { amount: `${Math.round(g)} ${u}`, name: f.name };
}
