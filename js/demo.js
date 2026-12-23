// Demo-Daten: realistisch wirkender Verlauf der letzten 6 Wochen (frei erfunden, nur zur Vorschau).
import * as L from './logic.js';
import { RECIPES } from './data.js';

export function buildDemoState(base = L.today()) {
  let seed = 20270613;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const r1 = (v) => Math.round(v * 10) / 10;
  const D = (n) => L.addDays(base, n);

  const s = L.seedState(L.defaultState());
  s.demo = true;
  s.demoBase = base;
  s.createdAt = D(-84);
  Object.assign(s.profile, { name: 'Alex', sex: 'm', age: 34, weightKg: 76, heightCm: 182, maxHr: 188, restHr: 48, weeklyHoursMax: 13, diet: 'omnivor', likes: 'Curry, Pasta', snacks: 1 });

  // Dienste: Mo–Fr Tagdienst, pro Woche ein Nachtdienst (+ freier Folgetag), alle 3 Wochen ein 24-h-Dienst am Samstag
  for (let i = -42; i <= 21; i++) {
    const d = D(i); const wd = L.weekday(d);
    const week = Math.floor((i + 42) / 7);
    if (wd < 5) s.shifts[d] = 'tag';
    if (wd === 2 && week % 2 === 0) { s.shifts[d] = 'nacht'; s.shifts[D(i + 1)] = 'post'; }
    if (wd === 5 && week % 3 === 1) { s.shifts[d] = '24h'; s.shifts[D(i + 1)] = 'post'; }
  }
  // Demo-„Heute“ ist ein freier Tag, damit der volle Trainingsplan zu sehen ist
  delete s.shifts[base]; if (s.shifts[D(1)] === 'post') s.shifts[D(1)] = 'tag';
  if (s.shifts[D(-1)] === 'nacht' || s.shifts[D(-1)] === '24h') s.shifts[D(-1)] = 'tag';
  for (const k of Object.keys(s.shifts)) if (s.shifts[k] === 'tag' && L.weekday(k) === 3 && s.shifts[L.addDays(k, -1)] === 'nacht') s.shifts[k] = 'post';

  // Wellbeing: HRV steigt langsam (Formaufbau), Dienste drücken Schlaf/HRV
  for (let i = -42; i <= 0; i++) {
    const d = D(i); const sh = s.shifts[d]; const after = s.shifts[D(i - 1)];
    const tired = after === 'nacht' || after === '24h';
    const trend = (i + 42) / 42;
    s.wellbeing[d] = {
      sleepH: r1(tired ? 4.5 + rnd() * 1.5 : 6.6 + rnd() * 1.5),
      sleepScore: Math.round(tired ? 45 + rnd() * 15 : 70 + rnd() * 20),
      hrv: Math.round((tired ? 46 : 56) + trend * 6 + rnd() * 8),
      rhr: Math.round((tired ? 54 : 49) - trend * 2 + rnd() * 3),
      bodyBattery: Math.round(tired ? 25 + rnd() * 20 : 65 + rnd() * 30),
      energy: tired ? 2 : 3 + Math.round(rnd() * 2), mood: 3 + Math.round(rnd() * 2), stress: sh === 'tag' ? 3 : 2, soreness: 1 + Math.round(rnd() * 2),
      weight: r1(77.4 - trend * 1.2 + rnd() * 0.4), steps: Math.round(sh === 'tag' ? 9000 + rnd() * 4000 : 6000 + rnd() * 5000),
    };
  }
  s.wellbeing[base] = { ...s.wellbeing[base], sleepH: 7.6, sleepScore: 84, hrv: 65, rhr: 47, bodyBattery: 88, energy: 4, mood: 4, stress: 2, soreness: 2 };
  s.profile.weightKg = s.wellbeing[base].weight;

  // Training: ~85 % der Einheiten erledigt, heute erst die erste
  for (let i = -42; i <= 0; i++) {
    const d = D(i); const plan = L.planForDate(s, d).sessions; const log = {};
    plan.forEach((x, idx) => {
      if (x.sport === 'rest') return;
      if (i === 0 && idx > 0) return;
      const p = x.key ? 0.88 : x.sport === 'mob' ? 0.5 : 0.74;
      if (rnd() < p) log[idx] = { done: true, min: Math.max(10, Math.round(x.min * (0.9 + rnd() * 0.2))), rpe: x.key ? 6 + Math.round(rnd() * 2) : 3 + Math.round(rnd() * 2) };
    });
    if (Object.keys(log).length) s.trainingLog[d] = log;
  }

  // Ernährung: 14 Tage Tagebuch aus Rezepten, heute Frühstück + Mittag
  const byType = (t) => RECIPES.filter((r) => r.type.includes(t));
  const entry = (r, time) => { const m = L.recipeMacros(r); return { id: L.uid(), time, name: r.name, grams: 0, kcal: m.kcal, p: m.p, c: m.c, f: m.f, fib: m.fib, src: 'rezept' }; };
  for (let i = -13; i <= 0; i++) {
    const d = D(i); const e = [entry(pick(byType('fr')), '07:10'), entry(pick(byType('mi')), '12:40')];
    if (i < 0) { e.push(entry(pick(byType('sn')), '16:00'), entry(pick(byType('ab')), '19:30')); if (rnd() < 0.5) e.push(entry(pick(byType('sn')), '21:00')); }
    if (i % 5 === 0 && i < 0) e.push({ id: L.uid(), time: '13:00', name: 'Kantine: Schnitzel mit Kartoffelsalat', grams: 450, kcal: 920, p: 42, c: 70, f: 50, fib: 5, src: 'manuell' });
    s.foodLog[d] = e;
  }
  const lvKeys = ['legumes', 'nuts', 'omega3', 'wholegrain', 'fermented', 'polyphenol', 'protein', 'noUPF', 'noAlc', 'window'];
  for (let i = -30; i <= 0; i++) {
    const l = { veg: i === 0 ? 3 : 3 + Math.round(rnd() * 3) };
    for (const k of lvKeys) if (rnd() < (i === 0 ? 0.4 : 0.78)) l[k] = true;
    s.longevity[D(i)] = l;
  }

  // Gewohnheiten mit Serien
  const habits = [['Trainingstasche am Vorabend packen', 0.85], ['Koffein-Stopp 14 Uhr', 0.7], ['30 g Protein zum Frühstück', 0.9], ['Bildschirm aus 22:30', 0.55]];
  s.habits = habits.map(([name, p], hi) => {
    const dd = [];
    for (let i = -40; i <= -1; i++) if (rnd() < p || (hi === 2 && i > -12)) dd.push(D(i));
    if (hi < 2) dd.push(base);
    return { id: L.uid(), name, cue: '', doneDates: dd };
  });

  // Aufgaben
  s.tasks = [
    { id: L.uid(), title: 'Morgen-Check-in: Schlaf, HRV, Ruhepuls', area: 'gesundheit', date: D(-40), recur: 'daily', doneDates: [base, D(-1), D(-2), D(-3)] },
    { id: L.uid(), title: 'Neoprenanzug anprobieren & bestellen', area: 'sport', date: base, recur: 'none', doneDates: [base] },
    { id: L.uid(), title: 'Fallvorstellung Röntgenbesprechung vorbereiten', area: 'arbeit', date: base, time: '07:30', recur: 'none', doneDates: [] },
    { id: L.uid(), title: 'Interview mit Physiotherapeut (Business-Idee)', area: 'business', date: base, time: '18:30', recur: 'none', doneDates: [] },
    { id: L.uid(), title: 'Meal-Prep: Chili für 3 Dienste', area: 'ernaehrung', date: D(1), recur: 'none', doneDates: [] },
    { id: L.uid(), title: 'Wochenplanung: Dienste, Training, Business-Blöcke', area: 'allgemein', date: L.addDays(L.weekStart(base), -36), recur: 'weekly', doneDates: [] },
    { id: L.uid(), title: 'Blutbild: Ferritin, Vitamin D, B12', area: 'gesundheit', date: D(-3), recur: 'none', doneDates: [] },
  ];

  // Ziele: Fortschritt in manuellen Schlüsselergebnissen
  const set = (gi, ki, v) => { const k = s.goals[gi]?.krs[ki]; if (k && !k.auto) k.current = v; };
  set(0, 1, 21); set(0, 2, 125); set(0, 3, 2.4);
  set(1, 0, 7); set(1, 2, 0);
  set(3, 0, 2);

  // Business & Arbeit
  for (let i = -42; i <= 0; i++) if (rnd() < 0.45) s.business.hours[D(i)] = pick([0.5, 1, 1, 1.5, 2]);
  s.business.ideas = [
    { id: L.uid(), title: 'Online-Sprechstunde für Sportverletzungen', problem: 'Hobbysportler warten Wochen auf eine fachliche Einschätzung', next: '5 Triathleten im Verein interviewen', stage: 'Validierung' },
    { id: L.uid(), title: 'Return-to-Sport-Programm nach Frakturen', problem: 'Unklare Belastungssteigerung nach der Reha', next: 'Physio-Partner finden', stage: 'Idee' },
    { id: L.uid(), title: 'Kurs „Notfallwissen für Trainer“', problem: 'Vereinstrainer fühlen sich bei Verletzungen unsicher', next: 'Pilot-Workshop im Frühjahr', stage: 'Prototyp/MVP' },
  ];
  s.business.options = [
    { id: L.uid(), name: 'Oberarzt Unfallchirurgie', sinn: 8, einkommen: 7, freiheit: 4, sicherheit: 9, sport: 4 },
    { id: L.uid(), name: 'Eigene Praxis (Sportorthopädie)', sinn: 8, einkommen: 8, freiheit: 7, sicherheit: 6, sport: 7 },
    { id: L.uid(), name: 'Health-Startup + Teilzeit Klinik', sinn: 9, einkommen: 6, freiheit: 9, sicherheit: 4, sport: 8 },
  ];
  s.work.cmeStart = '2024-01-01';
  s.work.cme = [
    { id: L.uid(), title: 'Unfallchirurgie-Kongress (3 Tage)', date: '2025-10-24', points: 24 },
    { id: L.uid(), title: 'Kurs Frakturversorgung', date: '2026-03-12', points: 32 },
    { id: L.uid(), title: 'Notfallmedizin-Refresher', date: '2026-09-05', points: 16 },
    { id: L.uid(), title: 'Online-Fortbildungen (gesammelt)', date: '2026-11-30', points: 38 },
  ];

  // Essensplan akzeptiert, Einkaufsliste für 2 Personen
  s.mealPlan = { created: base, days: L.suggestMealPlan(s, base, 4, 7) };
  s.shopping = { persons: 2, days: 4, items: [{ id: 'm:kaffee', name: 'Kaffeebohnen', qty: '1 kg', cat: 'sonst' }], checked: {} };

  // Beispiel-News (keine echten Meldungen)
  s.news = {
    datum: base, demo: true,
    fazit: 'Beispieltexte: Mit eigenem API-Key erscheint hier jeden Tag die echte Zusammenfassung.',
    welt: [
      { titel: 'Beispiel-Schlagzeile 1', text: 'Hier stehen in der echten App die wichtigsten Nachrichten des Tages, kurz in 2–3 Sätzen zusammengefasst, mit Link zur Quelle.', quelle: 'Demo' },
      { titel: 'Beispiel-Schlagzeile 2', text: 'Auswahl aus Deutschland, Österreich und der Welt – recherchiert per Websuche, nicht erfunden.', quelle: 'Demo' },
    ],
    longevity: [{ titel: 'Beispiel: Studie zu Ballaststoffen und Mortalität', text: 'In der echten App: aktuelle Studien mit Einordnung, z. B. Kohorte vs. RCT und Teilnehmerzahl.', evidenz: 'Studientyp · n = …', quelle: 'Demo' }],
    unfallchirurgie: [{ titel: 'Beispiel: Neues zur Versorgung von Fragilitätsfrakturen', text: 'Fachnews aus Unfallchirurgie und Orthopädie, kurz zusammengefasst.', quelle: 'Demo' }],
    ausdauer: [{ titel: 'Beispiel: Kohlenhydrate pro Stunde im Langdistanz-Triathlon', text: 'Trainings- und Ernährungsforschung für Ausdauersport.', quelle: 'Demo' }],
  };
  s.settings.onboarded = true;
  return s;
}
