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
  s.createdAt = D(-160);
  Object.assign(s.profile, { name: 'Alex', sex: 'm', age: 34, weightKg: 76, heightCm: 182, maxHr: 188, restHr: 48, ftp: 262, cssSec: 102, weeklyHoursMax: 13, diet: 'omnivor', snacks: 1, likes: 'Curry, Lachs, Avocado, Süßkartoffel, Beeren', exclude: 'Pilze, Leber' });

  // Dienste: Mo–Fr Tagdienst, pro Woche ein Nachtdienst (+ freier Folgetag), alle 3 Wochen ein 24-h-Dienst am Samstag
  for (let i = -91; i <= 21; i++) {
    const d = D(i); const wd = L.weekday(d);
    const week = Math.floor((i + 91) / 7);
    if (wd < 5) s.shifts[d] = 'tag';
    if (wd === 2 && week % 3 === 0) { s.shifts[d] = 'nacht'; s.shifts[D(i + 1)] = 'post'; }
    if (wd === 5 && week % 4 === 1) { s.shifts[d] = '24h'; s.shifts[D(i + 1)] = 'post'; }
  }
  // Demo-„Heute“ ist ein freier Tag, damit der volle Trainingsplan zu sehen ist
  delete s.shifts[base]; if (s.shifts[D(1)] === 'post') s.shifts[D(1)] = 'tag';
  if (s.shifts[D(-1)] === 'nacht' || s.shifts[D(-1)] === '24h') s.shifts[D(-1)] = 'tag';
  for (const k of Object.keys(s.shifts)) if (s.shifts[k] === 'tag' && L.weekday(k) === 3 && s.shifts[L.addDays(k, -1)] === 'nacht') s.shifts[k] = 'post';

  // Wellbeing: HRV steigt langsam (Formaufbau), Dienste drücken Schlaf/HRV
  for (let i = -90; i <= 0; i++) {
    const d = D(i); const sh = s.shifts[d]; const after = s.shifts[D(i - 1)];
    const tired = after === 'nacht' || after === '24h';
    const trend = (i + 90) / 90;
    s.wellbeing[d] = {
      sleepH: r1(tired ? 4.5 + rnd() * 1.5 : 6.6 + rnd() * 1.5),
      sleepScore: Math.round(tired ? 45 + rnd() * 15 : 70 + rnd() * 20),
      hrv: Math.round((tired ? 46 : 56) + trend * 6 + rnd() * 8),
      rhr: Math.round((tired ? 54 : 49) - trend * 2 + rnd() * 3),
      bodyBattery: Math.round(tired ? 25 + rnd() * 20 : 65 + rnd() * 30),
      energy: tired ? 2 : 3 + Math.round(rnd() * 2), mood: 3 + Math.round(rnd() * 2), stress: sh === 'tag' ? 3 : 2, soreness: 1 + Math.round(rnd() * 2),
      weight: r1(77.4 - trend * 1.2 + rnd() * 0.4), steps: Math.round(sh === 'tag' ? 9000 + rnd() * 4000 : 6000 + rnd() * 5000),
      stressGarmin: Math.round(tired ? 45 + rnd() * 15 : 22 + rnd() * 14), src: 'garmin',
      vo2max: r1(51.6 + trend * 2.3 + (rnd() - 0.5) * 0.3), spo2: Math.round(95 + rnd() * 3), respiration: r1(13.2 + rnd() * 1.6 + (tired ? 0.8 : 0)),
    };
    const w = s.wellbeing[d];
    w.sleepDeep = r1(w.sleepH * (0.16 + rnd() * 0.06)); w.sleepRem = r1(w.sleepH * (0.19 + rnd() * 0.06));
    w.trainingReadiness = Math.round(Math.min(100, Math.max(8, (w.sleepScore - 60) * 0.9 + (w.hrv - 50) * 1.6 + (w.bodyBattery - 50) * 0.3 + 30)));
  }
  s.wellbeing[base] = { ...s.wellbeing[base], sleepH: 7.6, sleepScore: 84, hrv: 65, rhr: 47, bodyBattery: 88, energy: 4, mood: 4, stress: 2, soreness: 2, steps: 3480, stressGarmin: 21, src: 'garmin', sleepDeep: 1.4, sleepRem: 1.7, trainingReadiness: 82 };
  // Simulierte Garmin-Verbindung (nur Demo)
  s.demoGarmin = { device: 'Garmin Forerunner 965', lastSync: '06:42', days: 91 };
  // Challenges mit (erfundenen) Freunden
  s.settings.nick = 'Alex';
  const cv = (c) => L.challengeValue(s, c, base);
  const ch1 = { id: 'demo7steps', title: '7 Tage · 70.000 Schritte', metric: 'steps', target: 70000, start: L.addDays(base, -4), end: L.addDays(base, 2), people: [] };
  const ch2 = { id: 'demo30train', title: '30 Tage · 25 h Training', metric: 'trainH', target: 25, start: L.addDays(base, -17), end: L.addDays(base, 12), people: [] };
  const ch3 = { id: 'demosleep', title: 'Schlaf-Challenge · 14 Nächte ≥ 7 h', metric: 'sleep7', target: 14, start: L.addDays(base, -30), end: L.addDays(base, -17), people: [] };
  s.challenges = [ch1, ch2, ch3];
  const v1 = cv(ch1), v2 = cv(ch2), v3 = cv(ch3);
  ch1.people = [{ name: 'Lena', value: Math.round(v1 * 1.12), at: L.addDays(base, -1) }, { name: 'Max', value: Math.round(v1 * 0.86), at: base }, { name: 'Tom', value: Math.round(v1 * 0.64), at: L.addDays(base, -2) }];
  ch2.people = [{ name: 'Lena', value: Math.round(v2 * 0.9 * 10) / 10, at: base }, { name: 'Max', value: Math.round(v2 * 1.07 * 10) / 10, at: L.addDays(base, -1) }];
  ch3.people = [{ name: 'Tom', value: Math.max(0, v3 - 3), at: ch3.end }, { name: 'Lena', value: Math.min(14, v3 + 1), at: ch3.end }];
  // ausgeheilte Verletzung als Beispiel (Plan läuft normal)
  s.injuries = [{ id: 'demoinj', part: 'Achillessehne', side: 'rechts', from: L.addDays(base, -58), healed: L.addDays(base, -37), avoid: ['run'], note: 'Nach Tempoläufen gereizt, Physio + exzentrisches Training.', pain: { [L.addDays(base, -58)]: 5, [L.addDays(base, -51)]: 4, [L.addDays(base, -44)]: 2, [L.addDays(base, -38)]: 1 } }];
  s.profile.weightKg = s.wellbeing[base].weight;

  // Training: ~85 % der Einheiten erledigt, heute erst die erste
  for (let i = -150; i <= 0; i++) {
    const d = D(i); const plan = L.planForDate(s, d).sessions; const log = {};
    plan.forEach((x, idx) => {
      if (x.sport === 'rest') return;
      if (i === 0 && idx > 0) return;
      const sl = s.wellbeing[d]?.sleepH; const p = (x.key ? 0.94 : x.sport === 'mob' ? 0.5 : 0.84) * (sl && sl < 7 ? 0.72 : 1);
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
    { id: L.uid(), title: 'Journal Club: Artikel zu distalen Radiusfrakturen lesen', area: 'arbeit', date: base, time: '18:30', recur: 'none', doneDates: [] },
    { id: L.uid(), title: 'Meal-Prep: Chili für 3 Dienste', area: 'ernaehrung', date: D(1), recur: 'none', doneDates: [] },
    { id: L.uid(), title: 'Wochenplanung: Dienste, Training, Erholung', area: 'allgemein', date: L.addDays(L.weekStart(base), -36), recur: 'weekly', doneDates: [] },
    { id: L.uid(), title: 'Blutbild: Ferritin, Vitamin D, B12', area: 'gesundheit', date: D(-3), recur: 'none', doneDates: [] },
  ];

  // Ziele: Fortschritt in manuellen Schlüsselergebnissen
  const set = (gi, ki, v) => { const k = s.goals[gi]?.krs[ki]; if (k && !k.auto) k.current = v; };
  set(0, 1, 21); set(0, 2, 125); set(0, 3, 2.4);
  set(3, 0, 2);

  // Business & Arbeit
  // Demo ohne Business-Bereich (bewerbungstauglich): Ziel 2 wird Fortbildung
  s.goals[1] = { id: L.uid(), title: 'Fachliche Weiterentwicklung Unfallchirurgie', area: 'arbeit', deadline: '2027-12-31', krs: [
    { id: L.uid(), title: 'Fortbildungspunkte (aus App)', current: 0, target: 250, unit: 'Punkte', auto: 'cmePoints' },
    { id: L.uid(), title: 'Journal Clubs vorbereitet', current: 5, target: 12, unit: '' },
    { id: L.uid(), title: 'Kurse/Zertifikate abgeschlossen', current: 1, target: 2, unit: '' },
  ] };
  s.work.cmeStart = '2024-01-01';
  s.work.cme = [
    { id: L.uid(), title: 'Unfallchirurgie-Kongress (3 Tage)', date: '2025-10-24', points: 24 },
    { id: L.uid(), title: 'Kurs Frakturversorgung', date: '2026-03-12', points: 32 },
    { id: L.uid(), title: 'Notfallmedizin-Refresher', date: '2026-09-05', points: 16 },
    { id: L.uid(), title: 'Online-Fortbildungen (gesammelt)', date: '2026-11-30', points: 38 },
  ];

  // Essensplan akzeptiert, Einkaufsliste für 2 Personen
  s.cravings = { week: L.weekStart(base), items: ['Curry', 'Lachs', 'Pasta'] };
  s.mealPlan = { created: base, days: L.suggestMealPlan(s, base, 4, 7) };
  s.shopping = { persons: 2, days: 4, items: [{ id: 'm:kaffee', name: 'Kaffeebohnen', qty: '1 kg', cat: 'sonst' }], checked: {} };

  // Echte News vom 23.12.2026 (per Websuche recherchiert, mit Quellen)
  s.news = {
    datum: '2026-12-23',
    fazit: 'Kurz vor Weihnachten: Grenzkontrollen werden ab Januar reduziert, SpaceX fängt erstmals beide Starship-Stufen. Forschung: Zuckerart und Mittelmeer-Kost hängen mit Lebenserwartung zusammen; in der Unfallchirurgie Neues zu Aspirin nach Hüftfraktur und Spülung offener Frakturen.',
    welt: [
      { titel: 'Weniger feste Grenzkontrollen ab Januar', text: 'An den deutschen Grenzen soll es ab Januar weniger stationäre Kontrollen geben.', quelle: 'Rhein-Zeitung', url: 'https://www.rhein-zeitung.de/was-geschah-am-23-dezember_arid-4179587.html' },
      { titel: 'Anschlag auf Rüstungsfirma offenbar vereitelt', text: 'In Südbaden wurde laut Tagesschau ein Anschlag auf ein Rüstungsunternehmen offenbar verhindert. Außerdem: Das Verfassungsgericht wies eine Beschwerde zu Pflegeheimkosten ab.', quelle: 'Tagesschau (Übersicht)', url: 'https://www.etwasverpasst.de/tagesschau/23-dezember-2026-2327464' },
      { titel: 'SpaceX fängt beide Starship-Stufen auf', text: 'Erstmals wurden sowohl Booster als auch Oberstufe der Starship-Rakete nach dem Flug wieder aufgefangen.', quelle: 'Newsticker', url: 'https://www.saalewelle-schlager.de/nachrichten/newsticker-eilmeldungen-23-12-2026-immer-aktuell-91' },
      { titel: 'Wirtschaftstermine des Tages', text: 'Heute erscheinen u. a. Außenhandelspreise sowie Daten zum Bauhauptgewerbe und zu Wohnimmobilien.', quelle: 'finanzen.net', url: 'https://www.finanzen.net/nachricht/aktien/tagesvorschau-termine-am-23-dezember-2026-16129665' },
    ],
    longevity: [
      { titel: 'Freier Zucker vs. natürlicher Zucker und Sterblichkeit', text: 'In der UK Biobank (142.606 Erwachsene) sagte ein höherer Anteil freier Zucker gegenüber Zucker aus ganzen Lebensmitteln eine höhere Gesamtsterblichkeit voraus. Praxis: Obst ja, Softdrinks und Süßes nein.', evidenz: 'Prospektive Kohorte · n = 142.606 · AJCN, online 09.12.2026', quelle: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/43160492' },
      { titel: 'Blut-Signatur der Mittelmeer-Kost sagt Überleben voraus', text: 'Eine Signatur aus 67 Stoffwechselprodukten im Blut, die Mittelmeer-Ernährung widerspiegelt, war in PREDIMED und 3 US-Kohorten mit geringerer Sterblichkeit verbunden. Beobachtungsdaten – kein Kausalbeweis.', evidenz: '4 Kohorten · AJCN Dez. 2026', quelle: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/43119523/' },
      { titel: 'Ernährungsempfehlungen einhalten = längeres Leben?', text: 'Eine kanadische Modellrechnung schätzt bei optimaler Umsetzung der nationalen Ernährungsempfehlungen ein um 21 % geringeres Sterberisiko über 13 Jahre.', evidenz: 'Modellierungsstudie · Am J Prev Med', quelle: 'Medical Xpress', url: 'https://medicalxpress.com/news/2026-12-greater-adherence-national-dietary-guidelines.html' },
    ],
    unfallchirurgie: [
      { titel: 'Aspirin vs. Antikoagulanzien nach Hüftfraktur-OP', text: 'Propensity-gematchte Kohortenstudie zu niedrig dosiertem Aspirin vs. anderen Thromboseprophylaxen, stratifiziert nach VTE-Ausgangsrisiko.', evidenz: 'Kohorte · J Orthop Trauma, 07.12.2026', quelle: 'Journal of Orthopaedic Trauma', url: 'https://www.ovid.com/jnls/jorthotrauma' },
      { titel: 'Spüllösung bei offenen Tibia-/Femurfrakturen', text: 'RCT aus Äthiopien vergleicht kolloidales Silber, verdünnte Dakin-Lösung (0,025 %) und Kochsalz zur Prävention frakturassoziierter Infektionen.', evidenz: 'RCT · J Orthop Trauma, 16.12.2026', quelle: 'Journal of Orthopaedic Trauma', url: 'https://www.ovid.com/jnls/jorthotrauma' },
      { titel: 'Offene Tibiafrakturen: Orthoplastisches Zentrum schneller', text: 'Mit Plastischer Chirurgie im Haus erfolgte das erste Débridement im Mittel nach 19,3 statt 25,2 Stunden (p = 0,042).', evidenz: 'Retrospektive Kohorte · Surgeon, 01.12.2026', quelle: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/43119858/' },
      { titel: 'Die zweite Fraktur nicht übersehen', text: 'Review zu typischen Begleitfrakturen an der unteren Extremität – plädiert für verletzungsmusterbasierte Algorithmen in der Erstversorgung.', evidenz: 'Review · JBJS Reviews, 16.12.2026', quelle: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/43197816' },
    ],
    ausdauer: [
      { titel: 'Krafttraining boomt (+50 %)', text: 'Laut Strava „Year in Sport 2026“ ist Krafttraining jetzt die dritthäufigste Aktivität – passt zur Empfehlung von 1–2 Krafteinheiten pro Woche im Triathlon.', quelle: 'Triatlón Noticias', url: 'https://en.triatlonnoticias.com/entrenamientos-triatlon/strava-entrenamiento-fuerza-2026/' },
      { titel: 'Schnellste und langsamste IRONMAN-Rennen 2026', text: 'Auswertung von rund 62.000 Finishern; in Frankfurt wurden Rad und Lauf wegen Hitze verkürzt.', quelle: 'Triathlete', url: 'https://triathlete.com/culture/news/fastest-and-slowest-ironman-races-of-2026' },
    ],
  };
  // Wetter: Ort München; wird beim Öffnen live aktualisiert (Startwerte, falls offline)
  s.settings.weatherLoc = { name: 'München, Bayern', lat: 48.14, lon: 11.58 };
  s.weather = { at: Date.now() - 20 * 60000, lat: 48.14, lon: 11.58, data: { now: { temp: 3, feels: -1, code: 2, wind: 14, rain: 0, hum: 78 },
    days: [0, 1, 2, 3].map((i) => ({ date: D(i), code: [2, 61, 3, 0][i], max: [5, 6, 4, 2][i], min: [-1, 2, 0, -4][i], pop: [10, 70, 30, 0][i], rain: [0, 4.2, 0.3, 0][i], uv: 1, wind: [18, 26, 15, 9][i], sunrise: '08:02', sunset: '16:23' })) } };
  // Geschmack, Wasser, zweites Arbeitsziel
  s.water[base] = 5; for (let i = 1; i <= 14; i++) s.water[D(-i)] = 7 + Math.round(rnd() * 4);
  s.goals.splice(2, 0, { id: L.uid(), title: 'Facharztprüfung Orthopädie & Unfallchirurgie', area: 'arbeit', deadline: '2027-10-31', krs: [
    { id: L.uid(), title: 'Logbuch-Eingriffe dokumentiert', current: 214, target: 300, unit: '' },
    { id: L.uid(), title: 'Prüfungsthemen gelernt', current: 17, target: 40, unit: 'Themen' },
    { id: L.uid(), title: 'Probeprüfungen', current: 1, target: 3, unit: '' } ] });
  s.settings.onboarded = true;
  return s;
}
