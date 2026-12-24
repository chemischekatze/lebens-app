import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { RECIPES, FOODS } from '../js/data.js';

const st = () => L.seedState(L.defaultState());

test('Datumsfunktionen', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.addDays('2027-03-28', 1), '2027-03-29'); // Zeitumstellung
  assert.equal(L.daysBetween('2026-12-21', '2027-06-13'), 174);
  assert.equal(L.weekday('2026-12-21'), 0); // Montag
  assert.equal(L.weekday('2026-12-27'), 6); // Sonntag
  assert.equal(L.weekStart('2026-12-24'), '2026-12-21');
});

test('Phasen rückwärts vom Renntag', () => {
  const p = { raceDate: '2027-06-13' };
  assert.equal(L.phaseFor(p, '2027-06-13').key, 'race');
  assert.equal(L.phaseFor(p, '2027-06-10').key, 'taper');
  assert.equal(L.phaseFor(p, '2027-05-01').key, 'peak');
  assert.equal(L.phaseFor(p, '2027-02-01').key, 'build');
  assert.equal(L.phaseFor(p, '2026-12-21').key, 'base');
  assert.equal(L.phaseFor(p, '2026-03-01').key, 'offseason');
  assert.equal(L.phaseFor(p, '2027-06-20').key, 'recovery');
});

test('Trainingsplan: sinnvolle Wochenumfänge in jeder Phase', () => {
  const s = st();
  for (let d = '2026-12-21'; d <= '2027-06-13'; d = L.addDays(d, 1)) {
    const plan = L.planForDate(s, d);
    assert.ok(plan.sessions.length >= 1, d);
    for (const x of plan.sessions) {
      assert.ok(Number.isFinite(x.min) && x.min >= 0, d + ' min');
      assert.ok(x.title && typeof x.desc === 'string', d + ' text');
    }
  }
  // Peak-Woche ≈ max. Stunden
  const ws = L.weekStart('2027-04-26');
  let m = 0; for (let i = 0; i < 7; i++) m += L.trainingMinutes(s, L.addDays(ws, i));
  assert.ok(m / 60 > 9 && m / 60 < 14, 'Peak-Woche ' + m / 60);
});

test('Dienste passen den Plan an', () => {
  const s = st(); const d = '2027-03-06'; // Samstag
  const normal = L.trainingMinutes(s, d);
  s.shifts[d] = 'nacht';
  assert.ok(L.trainingMinutes(s, d) <= 15 && normal > 120);
  s.shifts[d] = 'frueh';
  assert.ok(L.trainingMinutes(s, d) <= 75);
  s.shifts[d] = 'post';
  assert.equal(L.planForDate(s, d).sessions[0].sport, 'mob');
});

test('Tag tauschen und rückgängig', () => {
  const s = st(); const a = '2027-03-06', b = '2027-03-08';
  const ta = L.basePlan(s, a).sessions[0].title, tb = L.basePlan(s, b).sessions[0].title;
  L.swapTraining(s, a, b);
  assert.equal(L.basePlan(s, a).sessions[0].title, tb);
  assert.equal(L.basePlan(s, b).sessions[0].title, ta);
  L.swapTraining(s, a, b);
  assert.deepEqual(s.trainingSwaps, {});
});

test('Ernährungsziele plausibel', () => {
  const s = st();
  const t = L.nutritionTargets(s, '2027-03-06');
  assert.ok(t.kcal > 2500 && t.kcal < 5500, t.kcal);
  assert.equal(t.kcal, t.protein * 4 + t.fat * 9 + t.carbs * 4);
  assert.ok(t.carbs >= 75 * 3);
  s.shifts['2027-03-06'] = 'nacht';
  assert.ok(L.nutritionTargets(s, '2027-03-06').kcal < t.kcal);
});

test('Alle Rezepte referenzieren existierende Lebensmittel', () => {
  for (const r of RECIPES) {
    for (const i of r.ing) if (Array.isArray(i)) assert.ok(FOODS[i[0]], r.id + ': ' + i[0]);
    const m = L.recipeMacros(r);
    assert.ok(m.kcal > 100 && m.kcal < 1300, r.id + ' ' + m.kcal);
    // kcal aus Makros ≈ kcal-Summe (Plausibilität der Datenbank)
    const calc = m.p * 4 + m.c * 4 + m.f * 9 + m.fib * 2;
    assert.ok(Math.abs(calc - m.kcal) / m.kcal < 0.15, r.id + ` ${calc} vs ${m.kcal}`);
  }
});

test('Lebensmittel-Datenbank: kcal passen zu Makros', () => {
  for (const [k, f] of Object.entries(FOODS)) {
    if (['bier', 'wein'].includes(k)) continue; // Alkohol 7 kcal/g
    const calc = f.p * 4 + f.c * 4 + f.f * 9 + f.fib * 2;
    const tol = Math.max(12, f.kcal * 0.12);
    assert.ok(Math.abs(calc - f.kcal) <= tol, `${k}: ${calc} vs ${f.kcal}`);
  }
});

test('Essensplan respektiert Ernährungsform und Ausschlüsse', () => {
  const s = st(); s.profile.diet = 'vegan'; s.profile.exclude = 'Tofu';
  const plan = L.suggestMealPlan(s, '2027-01-04', 7, 1);
  assert.equal(plan.length, 7);
  for (const day of plan) {
    assert.ok(day.meals.length >= 3);
    for (const id of day.meals) {
      const r = L.findRecipe(s, id);
      assert.equal(r.diet, 'vegan');
      assert.ok(!r.ing.some((i) => Array.isArray(i) && i[0] === 'tofu'));
    }
  }
});

test('Einkaufsliste skaliert mit Personen und Tagen', () => {
  const s = st();
  const plan = [{ date: '2027-01-04', meals: ['oats'] }, { date: '2027-01-05', meals: ['oats'] }];
  const one = L.buildShopping(s, plan, 1, 1).find((x) => x.id === 'f:hafer');
  const four = L.buildShopping(s, plan, 2, 2).find((x) => x.id === 'f:hafer');
  assert.equal(one.qty, '70 g');
  assert.equal(four.qty, '280 g');
  const eggs = L.buildShopping(s, [{ date: 'x', meals: ['ruehrei'] }], 2, 1).find((x) => x.id === 'f:ei');
  assert.match(eggs.qty, /^6 Stk/);
});

test('Aufgaben-Wiederholungen', () => {
  const t = { date: '2026-12-21', recur: 'weekdays' };
  assert.ok(L.taskOccurs(t, '2026-12-25'));
  assert.ok(!L.taskOccurs(t, '2026-12-26'));
  assert.ok(!L.taskOccurs(t, '2026-12-20'));
  assert.ok(L.taskOccurs({ date: '2026-12-21', recur: 'weekly' }, '2026-12-28'));
  assert.ok(L.taskOccurs({ date: '2026-12-21', recur: 'monthly' }, '2027-01-21'));
  assert.ok(!L.taskOccurs({ date: '2026-12-21', recur: 'daily', until: '2026-12-22' }, '2026-12-23'));
});

test('Gewohnheits-Streak', () => {
  const h = { doneDates: ['2026-12-19', '2026-12-20', '2026-12-21'] };
  assert.equal(L.habitStreak(h, '2026-12-21'), 3);
  assert.equal(L.habitStreak(h, '2026-12-22'), 3); // heute noch offen
  assert.equal(L.habitStreak(h, '2026-12-23'), 0);
});

test('Garmin-CSV-Import (deutsch & englisch)', () => {
  const s = st();
  const de = 'Datum;Schlafdauer;Schlaf-Score;HRV (ms);Ruhepuls;Body Battery;Stress\n20.12.2026;7h 30min;82;61;47;85;28\n21.12.2026;6:45;70;55;50;60;40\n';
  const r = L.importCsvWellbeing(s, de);
  assert.equal(r.imported, 2);
  assert.equal(s.wellbeing['2026-12-20'].sleepH, 7.5);
  assert.equal(s.wellbeing['2026-12-21'].sleepH, 6.8);
  assert.equal(s.wellbeing['2026-12-20'].sleepScore, 82);
  assert.equal(s.wellbeing['2026-12-20'].hrv, 61);
  assert.equal(s.wellbeing['2026-12-20'].stressGarmin, 28);
  const en = 'Date,Resting Heart Rate,Weight\n"2026-12-19",49,"74,5"\n';
  assert.equal(L.importCsvWellbeing(s, en).imported, 1);
  assert.equal(s.wellbeing['2026-12-19'].rhr, 49);
  assert.equal(s.wellbeing['2026-12-19'].weight, 74.5);
  assert.ok(L.importCsvWellbeing(s, 'foo,bar\n1,2').error);
});

test('Text-Import aus Kurzbefehl', () => {
  const s = st();
  const r = L.importTextWellbeing(s, 'Schlaf: 7,4\nHRV: 58\nRuhepuls: 47 bpm\nBody Battery: 80', '2026-12-21');
  assert.equal(r.imported, 1);
  assert.deepEqual({ ...s.wellbeing['2026-12-21'], src: undefined }, { sleepH: 7.4, hrv: 58, rhr: 47, bodyBattery: 80, src: undefined });
  assert.equal(L.importTextWellbeing(s, '{"date":"2026-12-20","sleepH":420}', 'x').date, '2026-12-20');
  assert.equal(s.wellbeing['2026-12-20'].sleepH, 7);
  assert.ok(L.importTextWellbeing(s, 'hallo', '2026-12-21').error);
});

test('Readiness und Empfehlungen', () => {
  const s = st(); const d = '2026-12-21';
  for (let i = 1; i <= 7; i++) s.wellbeing[L.addDays(d, -i)] = { hrv: 60, rhr: 48, sleepH: 7.5 };
  s.wellbeing[d] = { hrv: 45, rhr: 56, sleepH: 5.2, energy: 2 };
  const r = L.readiness(s, d);
  assert.equal(r.level, 'rot');
  const recs = L.recommendations(s, d).map((x) => x.txt).join(' ');
  assert.match(recs, /HRV/); assert.match(recs, /Ruhepuls/); assert.match(recs, /Schlaf/);
  s.wellbeing[d] = { hrv: 66, rhr: 47, sleepH: 8, energy: 5 };
  assert.equal(L.readiness(s, d).level, 'gruen');
});

test('Zahlen-Parser', () => {
  assert.equal(L.parseNumber('7,5'), 7.5);
  assert.equal(L.parseNumber('1.234'), 1234);
  assert.equal(L.parseNumber('12,345'), 12345);
  assert.equal(L.parseNumber('7h 32min'), 7.5);
  assert.equal(L.parseNumber('--'), null);
  assert.equal(L.parseNumber('62 ms'), 62);
});

test('JSON aus KI-Antwort extrahieren', () => {
  assert.deepEqual(L.extractJson('Hier:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(L.extractJson('Text {"a":{"b":2}} Ende'), { a: { b: 2 } });
  assert.equal(L.extractJson('kein json'), null);
});

test('Migration ergänzt fehlende Felder ohne Datenverlust', () => {
  const old = { tasks: [{ id: 'x', title: 'a', date: '2026-01-01', recur: 'none', doneDates: [] }], profile: { name: 'Max' } };
  const m = L.migrate(old);
  assert.equal(m.tasks.length, 1);
  assert.equal(m.profile.name, 'Max');
  assert.equal(m.profile.raceDate, '2027-06-13');
  assert.ok(m.business.ideas);
});

test('Fortschritt des Tages', () => {
  const s = st(); const d = L.today();
  const p0 = L.dayProgress(s, d);
  assert.ok(p0.total >= 1);
  const t = L.tasksForDate(s, d)[0]; t.doneDates.push(d);
  assert.ok(L.dayProgress(s, d).done === p0.done + 1);
});

test('Demo-Daten sind vollständig und plausibel', async () => {
  const { buildDemoState } = await import('../js/demo.js');
  const d = L.today(); const s = buildDemoState(d);
  assert.equal(s.demoBase, d);
  assert.ok(Object.keys(s.trainingLog).length > 25);
  assert.ok(Object.keys(s.wellbeing).length === 91);
  assert.ok(s.foodLog[d].length >= 2);
  assert.ok(s.mealPlan.days.length === 4 && s.mealPlan.days.every((x) => x.meals.length >= 3));
  const wk = L.weekTraining(s, d); assert.ok(wk.pct >= 0 && wk.pct <= 100);
  const c = L.trainingCompliance(s, d, 28); assert.ok(c.pct > 50 && c.pct <= 100, 'compliance ' + c.pct);
  const n = L.nutritionPct(s, d); assert.ok(n > 0 && n <= 100);
  assert.ok(L.readiness(s, d).score >= 60);
  for (const g of s.goals) assert.ok(L.goalProgress(g) >= 0 && L.goalProgress(g) <= 100);
  for (const t of s.tasks) assert.ok(L.isYmd(t.date), t.title);
  assert.equal(L.weekday(s.tasks.find((t) => t.recur === 'weekly').date), 6);
  assert.ok(!s.goals.some((g) => g.area === 'business') && !s.tasks.some((t) => t.area === 'business'), 'Demo ohne Business');
  assert.ok(s.demoGarmin && s.wellbeing[d].src === 'garmin');
  for (const k of ['welt', 'longevity', 'unfallchirurgie', 'ausdauer']) for (const n of s.news[k]) assert.ok(/^https:\/\//.test(n.url), n.titel);
  // Demo ist deterministisch
  assert.equal(JSON.stringify(buildDemoState(d).wellbeing), JSON.stringify(s.wellbeing));
});

test('Rennprognose aus VO2max (VDOT) plausibel', () => {
  // VDOT 50 ≈ 5 km 19:57, Marathon ≈ 3:10:49 (Daniels-Tabelle)
  const t5 = L.predictRunSec(50, 5000), tm = L.predictRunSec(50, 42195);
  assert.ok(Math.abs(t5 - 1197) < 15, 't5 ' + t5);
  assert.ok(Math.abs(tm - 11449) < 90, 'tm ' + tm);
  assert.equal(L.predictRunSec(0, 5000), null);
  assert.equal(L.fmtDur(3725), '1:02:05');
  const v = L.bikeSpeedKmh(200, 84); assert.ok(v > 33 && v < 38, 'bike ' + v);
});

test('Belastung, Umfang und HRV-Basis', async () => {
  const { buildDemoState } = await import('../js/demo.js');
  const d = L.today(); const s = buildDemoState(d);
  const ls = L.loadSeries(s, d, 90); assert.equal(ls.length, 90); assert.ok(ls[89].ctl > 20, 'ctl ' + ls[89].ctl);
  const vb = L.volumeBySport(s, d, 12); assert.equal(vb.length, 12); assert.ok(vb.slice(0, 11).every((w) => w.swim + w.bike + w.run > 1));
  const b = L.hrvBaseline(s, d); assert.ok(b && b.lo < b.hi);
  const im = L.ironmanEstimate(s, d); assert.ok(im.total > 9 * 3600 && im.total < 15 * 3600, 'im ' + L.fmtDur(im.total));
  assert.ok(L.importTextWellbeing(s, 'Training Readiness: 71\nVO2max: 53\nTiefschlaf: 84', d).imported === 1);
  assert.equal(s.wellbeing[d].trainingReadiness, 71); assert.equal(s.wellbeing[d].sleepDeep, 1.4);
});

test('Wetter: Parsing und Trainingstipps', async () => {
  const W = await import('../js/weather.js');
  const w = W.parseWeather({ current: { temperature_2m: 31.2, apparent_temperature: 33, weather_code: 0, wind_speed_10m: 8 }, daily: { time: ['2027-06-01', '2027-06-02'], weather_code: [0, 63], temperature_2m_max: [32, 20], temperature_2m_min: [18, 12], precipitation_probability_max: [70, 80], uv_index_max: [8, 3], wind_speed_10m_max: [10, 20], sunrise: ['2027-06-01T05:10'], sunset: ['2027-06-01T21:00'] } });
  assert.equal(w.now.temp, 31.2); assert.equal(w.days[0].sunrise, '05:10'); assert.equal(w.days.length, 2);
  const tips = W.weatherTips(w, [{ sport: 'bike' }]).join(' ');
  assert.ok(/Rolle/.test(tips) && /Hitze/.test(tips) && /UV/.test(tips));
  assert.throws(() => W.parseWeather({}));
  assert.deepEqual(W.weatherTips(null), []);
  assert.equal(W.wmo(999)[1], 'Wetter');
});

test('Business-Startziel wird zum Arbeitsziel, Vorlieben und Erfolge', async () => {
  const old = L.defaultState(); old.goals = [{ id: 'x', title: 'Business aufbauen / Karriereweg klären', area: 'business', krs: [{ id: 'a', title: 'G', current: 0, target: 20 }] }, { id: 'y', title: 'Business aufbauen / Karriereweg klären', area: 'business', krs: [{ id: 'b', title: 'G', current: 3, target: 20 }] }];
  delete old.water;
  const m = L.migrate(old);
  assert.equal(m.goals[0].area, 'arbeit'); assert.equal(m.goals[1].id, 'y', 'Ziel mit Fortschritt bleibt'); assert.deepEqual(m.water, {});
  const s = L.seedState(L.defaultState()); assert.ok(!s.goals.some((g) => g.area === 'business'));
  s.profile.exclude = 'Lachs'; s.profile.likes = 'Linsen';
  const pool = (await import('../js/data.js')).RECIPES;
  assert.ok(pool.filter((r) => /lachs/i.test(L.recipeText(r))).every((r) => !L.recipeAllowed(s, r)));
  assert.ok(pool.some((r) => L.likedRecipe(s, r)));
  assert.deepEqual(L.prefList(' a, b ;c\n'), ['a', 'b', 'c']);
  const { buildDemoState } = await import('../js/demo.js');
  const a = L.achievements(buildDemoState(L.today())); assert.ok(a.length >= 12 && a.some((x) => x.done) && a.some((x) => !x.done));
});

test('Erkenntnisse aus Demo-Daten', async () => {
  const { buildDemoState } = await import('../js/demo.js');
  const d = L.today(); const ins = L.insights(buildDemoState(d), d);
  assert.ok(ins.length >= 4, 'nur ' + ins.length);
  assert.ok(ins.some((x) => x.key === 'hrvNight' && /-\d+ %/.test(x.title)));
  for (const x of ins) assert.ok(x.icon && x.title && x.text && !/NaN|undefined/.test(x.title + x.text), x.title);
  assert.equal(L.insights(L.seedState(L.defaultState()), d).length, 0);
});

test('Was-wäre-wenn: plausible Richtungen', () => {
  const s = L.seedState(L.defaultState()); s.profile.weightKg = 76;
  const b = L.whatIf(s, { vo2: 52, ftp: 250, cssSec: 105, weightKg: 76 });
  assert.ok(b.total > 0 && b.effVo2 === 52);
  assert.ok(L.whatIf(s, { vo2: 56, ftp: 250, cssSec: 105, weightKg: 76 }).total < b.total, 'höhere VO2max schneller');
  assert.ok(L.whatIf(s, { vo2: 52, ftp: 290, cssSec: 105, weightKg: 76 }).bike < b.bike, 'mehr FTP schneller');
  assert.ok(L.whatIf(s, { vo2: 52, ftp: 250, cssSec: 95, weightKg: 76 }).swim < b.swim, 'schnellere CSS');
  const light = L.whatIf(s, { vo2: 52, ftp: 250, cssSec: 105, weightKg: 72 }); assert.ok(light.effVo2 > 52 && light.run < b.run);
});

test('Befinden → Trainingsniveau passt den Plan an', () => {
  const s = L.seedState(L.defaultState()); s.profile.raceDate = L.addDays(L.today(), 200);
  let d = L.today(); for (let i = 0; i < 7 && !L.planForDate(s, d).sessions.some((x) => !['rest', 'mob'].includes(x.sport)); i++) d = L.addDays(d, 1);
  const base = L.planForDate(s, d); const mins = base.sessions.filter((x) => !['rest', 'mob'].includes(x.sport)).reduce((a, x) => a + x.min, 0);
  assert.equal(L.feelSuggestion({ stress: 2, energy: 9, soreness: 2 }).factor, 1.1);
  assert.equal(L.feelSuggestion({ stress: 9, energy: 2, soreness: 9 }).factor, 0);
  assert.equal(L.feelSuggestion({ stress: 7, energy: 4, soreness: 6 }).factor, 0.6);
  s.trainingAdjust[d] = { factor: 0.6 };
  const adj = L.planForDate(s, d); const m2 = adj.sessions.filter((x) => !['rest', 'mob'].includes(x.sport)).reduce((a, x) => a + x.min, 0);
  assert.ok(m2 < mins && adj.adjusted === 0.6 && adj.sessions.every((x) => !x.key) && /angepasst/i.test(adj.note));
  s.trainingAdjust[d] = { factor: 0 }; const r = L.planForDate(s, d); assert.equal(r.sessions.length, 1); assert.equal(r.sessions[0].sport, 'mob');
});

test('Schlafenszeit: Aufstehen 1 h vor Dienst, Schlafschuld verlängert', () => {
  const s = L.seedState(L.defaultState()); s.profile.raceDate = L.addDays(L.today(), 200);
  const d = L.today(); const tm = L.addDays(d, 1);
  s.shifts[tm] = 'frueh';
  let b = L.bedtimeAdvice(s, d); assert.equal(b.wake, '05:30'); assert.equal(b.mode, 'work');
  const bed0 = b.bed;
  for (let i = 0; i < 7; i++) s.wellbeing[L.addDays(d, -i)] = { sleepH: 6 };
  b = L.bedtimeAdvice(s, d); assert.ok(b.need > 480 && b.bed < bed0, b.bed + ' vs ' + bed0);
  s.shifts[tm] = 'frei'; assert.equal(L.bedtimeAdvice(s, d).wake, '07:30');
  s.shifts[tm] = 'nacht'; assert.equal(L.bedtimeAdvice(s, d).mode, 'night');
  s.shifts[tm] = 'tag'; s.settings.shiftTimes.tag = '08:00'; assert.equal(L.bedtimeAdvice(s, d).wake, '07:00');
  assert.equal(L.feelSuggestion({ stress: 2, energy: 9, soreness: 6, fatigue: 10 }).factor, 0.8);
  assert.ok(L.feelSuggestion({ stress: 2, energy: 9, soreness: 2, fatigue: 10 }).factor < L.feelSuggestion({ stress: 2, energy: 9, soreness: 2, fatigue: 2 }).factor);
});

test('Verletzung ersetzt Laufen durch Alternative, nur im Zeitraum', () => {
  const s = L.seedState(L.defaultState()); s.profile.raceDate = L.addDays(L.today(), 200);
  let d = L.today(); for (let i = 0; i < 14 && !L.planForDate(s, d).sessions.some((x) => x.sport === 'run'); i++) d = L.addDays(d, 1);
  const before = L.planForDate(s, d).sessions;
  s.injuries.push({ id: 'k', part: 'Knie', from: L.today(), avoid: ['run'], pain: {} });
  const after = L.planForDate(s, d);
  assert.ok(!after.sessions.some((x) => x.sport === 'run') && after.sessions.length === before.length && /Verletzung/.test(after.note));
  assert.ok(L.planForDate(s, L.addDays(L.today(), -3)).sessions.every((x, i) => x.sport === L.planForDate({ ...s, injuries: [] }, L.addDays(L.today(), -3)).sessions[i].sport), 'Vergangenheit unverändert');
  s.injuries[0].avoid = ['run', 'bike']; assert.ok(L.planForDate(s, d).sessions.every((x) => !['run', 'bike'].includes(x.sport)));
  s.injuries[0].healed = L.today(); assert.deepEqual(L.planForDate(s, d).sessions.map((x) => x.sport), before.map((x) => x.sport));
});

test('Challenge-Link: Kodieren, Prüfen, Zusammenführen', async () => {
  const { buildDemoState } = await import('../js/demo.js');
  const d = L.today(); const s = buildDemoState(d); const c = s.challenges[0];
  const code = L.encodeChallenge(s, c, d); const inc = L.decodeChallenge(code);
  assert.equal(inc.title, c.title); assert.equal(inc.people[0].name, 'Alex');
  const f = L.seedState(L.defaultState()); f.settings.nick = 'Lena'; L.mergeChallenge(f, inc);
  assert.equal(f.challenges.length, 1); assert.ok(f.challenges[0].people.some((p) => p.name === 'Alex') && !f.challenges[0].people.some((p) => p.name === 'Lena'));
  const b = L.challengeBoard(s, c, d); assert.ok(b[0].rank === 1 && b.some((r) => r.me) && b.every((r) => r.pct >= 0 && r.pct <= 100));
  assert.equal(L.decodeChallenge('kaputt!!'), null);
  const evil = btoa(JSON.stringify({ id: 'x1', title: '<img src=x onerror=alert(1)>', metric: 'steps', target: 5, start: d, end: d, p: [{ n: '<script>', v: 'abc' }] }));
  const e = L.decodeChallenge(evil); assert.ok(!/[<>]/.test(e.title) && !/[<>]/.test(e.people[0].name) && e.people[0].value === 0);
  assert.equal(L.decodeChallenge(btoa(JSON.stringify({ id: 'x', title: 't', metric: 'hack', target: 5, start: d, end: d }))), null);
});

test('Lust der Woche kommt in den Plan', () => {
  const s = L.seedState(L.defaultState()); s.profile.raceDate = L.addDays(L.today(), 200); s.profile.diet = 'omnivor';
  s.cravings = { week: L.weekStart(L.today()), items: ['Curry', 'Lachs', 'Sushi'] };
  const plan = L.suggestMealPlan(s, L.today(), 3, 1);
  const ids = plan.flatMap((d) => d.meals).map((id) => L.findRecipe(s, id));
  for (const c of ['Curry', 'Lachs']) assert.ok(ids.some((r) => L.cravingMatch(r, [c]).length), c + ' fehlt');
  assert.deepEqual(L.unmatchedCravings(s), ['Sushi']);
  s.cravings.week = L.addDays(L.weekStart(L.today()), -7); assert.equal(L.activeCravings(s).length, 0, 'alte Woche verfällt');
});

test('Alltagstaugliche Einheiten in Rezept und Einkaufsliste', () => {
  assert.deepEqual([L.friendlyAmount('avocado', 70).amount, L.friendlyAmount('avocado', 70).name], ['½', 'Avocado']);
  assert.equal(L.friendlyAmount('ei', 120).name, 'Eier');
  assert.equal(L.friendlyAmount('olivenoel', 10).amount, '1 EL');
  const s = L.seedState(L.defaultState());
  const items = L.buildShopping(s, [{ date: 'x', meals: ['chickenbowl'] }], 4, 1);
  const av = items.find((x) => x.id === 'f:avocado'); assert.match(av.qty, /^\d+ Stk/);
  const tins = L.buildShopping(s, [{ date: 'x', meals: ['chili'] }], 2, 1).find((x) => x.id === 'f:kidney'); assert.match(tins.qty, /Dose/);
});

test('Ernährungs-Score: Teile, Überessen zählt weniger', () => {
  const s = L.seedState(L.defaultState()); const d = L.today(); const t = L.nutritionTargets(s, d);
  s.foodLog[d] = [{ name: 'x', kcal: t.kcal, p: t.protein, c: 0, f: 0, fib: t.fiber }]; s.water[d] = Math.ceil(t.water / 0.25);
  assert.equal(L.nutritionScore(s, d).pct, 100);
  s.foodLog[d][0].kcal = Math.round(t.kcal * 1.5); const over = L.nutritionScore(s, d); assert.ok(over.pct < 100 && over.parts[0].over);
  assert.equal(L.nutritionScore(s, L.addDays(d, 1)).parts.length, 4);
});
