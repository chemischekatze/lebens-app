// Reine Logik ohne Oberfläche (getestet in tests/unfall.test.js).
export const APP_VERSION = '1.0.0';

export const defaultState = () => ({ v: 1, settings: { apiKey: '', ack: false, lockEnabled: false, briefstil: '', hausstandard: '' } });
export function migrate(s) {
  const d = defaultState();
  return { ...d, ...(s || {}), settings: { ...d.settings, ...(s?.settings || {}) } };
}

/* ---------- Datenschutz: mögliche Personenangaben finden und schwärzen ---------- */
const NAME = "[A-ZÄÖÜ][\\p{L}'-]+";
const PATTERNS = [
  ['Geburtsdatum', /\b(?:geb(?:oren|\.)?|geburtsdatum|geb\.?-?datum|\*)\s*(?:am|:)?\s*\d{1,2}\.\s?\d{1,2}\.\s?\d{2,4}/giu, '[GEBDATUM]'],
  ['Name', new RegExp(`(?<!\\p{L})(?:Herrn?|Frau|Hr\\.|Fr\\.)\\s+(?:(?:Dr|Prof)\\.\\s*(?:med\\.\\s*)?)*(?:(?:von|van|de|zu)\\s+)?${NAME}(?:\\s+${NAME})?`, 'gu'), '[PATIENT]'],
  ['Name', new RegExp(`(?<!\\p{L})(?:Patient(?:in)?|Name|Nachname|Vorname|Pat\\.)\\s*:\\s*${NAME}(?:,?\\s+${NAME})?`, 'gu'), '[PATIENT]'],
  ['E-Mail', /[\w.+-]+@[\w-]+\.[\w.-]+/gu, '[ENTFERNT]'],
  ['Versichertennummer', /\b[A-Z]\d{9}\b/gu, '[ENTFERNT]'],
  ['Fallnummer', /\b(?:fall|patienten|pat|aufnahme|pid|versicherten)[-. ]?(?:nr|nummer|id)?\.?\s*:?\s*\d{5,}/giu, '[ENTFERNT]'],
  ['Telefon', /(?<![\d.,])(?:\+49|0)[1-9]\d{1,4}[\s/-]?\d{3,}(?:[\s-]?\d+)*/gu, '[ENTFERNT]'],
  ['Adresse', /(?<!\p{L})\p{Lu}[\p{L}-]*(?:straße|strasse|str\.|weg|allee|platz|gasse)\s*\d+\s?[a-z]?(?!\p{L})/gu, '[ENTFERNT]'],
  ['Adresse', /\b\d{5}\s+\p{Lu}\p{Ll}{2,}/gu, '[ENTFERNT]'],
];
// Datumsangaben, die mehr als 3 Jahre zurückliegen, könnten Geburtsdaten ohne Zusatz sein.
const OLD_DATE = /\b\d{1,2}\.\d{1,2}\.(\d{4})\b/gu;

export function findIdentifiers(text, year = new Date().getFullYear()) {
  const hits = [];
  for (const [kind, re] of PATTERNS) for (const m of String(text || '').matchAll(re)) hits.push({ kind, text: m[0] });
  for (const m of String(text || '').matchAll(OLD_DATE)) {
    if (+m[1] < year - 3 && !hits.some((h) => h.text.includes(m[0]))) hits.push({ kind: 'Älteres Datum', text: m[0] });
  }
  return hits;
}
export function redact(text, year = new Date().getFullYear()) {
  let t = String(text || '');
  for (const [, re, rep] of PATTERNS) t = t.replace(re, rep);
  return t.replace(OLD_DATE, (m, y) => (+y < year - 3 ? '[DATUM]' : m));
}
// Platzhalter werden erst auf dem Gerät ersetzt – die echten Angaben gehen nie an die KI.
export function fillPlaceholders(text, name, dob) {
  let t = String(text || '');
  if (name?.trim()) t = t.replaceAll('[PATIENT]', () => name.trim());
  if (dob?.trim()) t = t.replaceAll('[GEBDATUM]', () => dob.trim());
  return t;
}

/* ---------- Röntgen-Antwort ---------- */
// Alles, was nicht eindeutig lesbar ist, gilt als UNKLAR – nie als „keine Fraktur“.
export function parseXray(text) {
  const all = [...String(text || '').matchAll(/ERGEBNIS\s*:\s*[*_`]*\s*(FRAKTURVERDACHT|KEIN_NACHWEIS|UNKLAR)\b/g)].map((m) => m[1]);
  const verdict = all.length && all.every((x) => x === all[0]) ? all[0] : 'UNKLAR';
  const body = String(text || '').replace(/^.*ERGEBNIS\s*:.*$/gm, '').trim();
  return { verdict, body };
}
export function discrepancy(own, verdict) {
  if (own === 'fraktur' && verdict !== 'FRAKTURVERDACHT') return true;
  return own === 'keine' && verdict !== 'KEIN_NACHWEIS';
}

/* ---------- Rechner ---------- */
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };

export function cockcroft({ age, weight, krea, unit, female }) {
  const a = num(age), w = num(weight); let k = num(krea);
  if (!a || !w || !k || a < 18 || a > 120 || w < 25 || w > 350 || k < 0) return null;
  if (unit === 'umol') k /= 88.4;
  if (k < 0.2 || k > 20) return null; // vermutlich falsche Einheit
  return Math.round(((140 - a) * w) / (72 * k) * (female ? 0.85 : 1));
}
export function shockIndex(hf, rr) {
  const h = num(hf), r = num(rr);
  return h > 0 && r > 0 ? Math.round((h / r) * 100) / 100 : null;
}

const count = (on) => on.filter(Boolean).length;
export const SCORES = [
  { id: 'osg', name: 'Ottawa Ankle Rules (OSG)', who: 'Schmerz in der Malleolarregion. Nicht bei eingeschränkter Beurteilbarkeit (Intoxikation, Polyneuropathie, ablenkende Verletzung); bei Kindern nur eingeschränkt.',
    items: ['Druckschmerz Hinterkante (distale 6 cm) oder Spitze Außenknöchel', 'Druckschmerz Hinterkante (distale 6 cm) oder Spitze Innenknöchel', 'Keine 4 Schritte möglich – sofort nach Unfall und in der Notaufnahme'],
    eval: (on) => (count(on) ? ['warn', 'Röntgen OSG indiziert'] : ['good', 'Röntgen OSG nach Regel nicht nötig']) },
  { id: 'fuss', name: 'Ottawa Foot Rules (Mittelfuß)', who: 'Schmerz in der Mittelfußregion. Einschränkungen wie oben.',
    items: ['Druckschmerz Basis Metatarsale V', 'Druckschmerz Os naviculare', 'Keine 4 Schritte möglich – sofort nach Unfall und in der Notaufnahme'],
    eval: (on) => (count(on) ? ['warn', 'Röntgen Fuß indiziert'] : ['good', 'Röntgen Fuß nach Regel nicht nötig']) },
  { id: 'knie', name: 'Ottawa Knee Rule', who: 'Akutes Knietrauma, Erwachsene.',
    items: ['Alter ≥ 55 Jahre', 'Isolierter Druckschmerz der Patella', 'Druckschmerz Fibulaköpfchen', 'Flexion auf 90° nicht möglich', 'Keine 4 Schritte möglich – sofort nach Unfall und in der Notaufnahme'],
    eval: (on) => (count(on) ? ['warn', 'Röntgen Knie indiziert'] : ['good', 'Röntgen Knie nach Regel nicht nötig']) },
  { id: 'nexus', name: 'NEXUS (HWS)', who: 'Stumpfes Trauma. Bei älteren Menschen weniger zuverlässig – großzügig CT.',
    items: ['Druckschmerz HWS in der Mittellinie', 'Fokales neurologisches Defizit', 'Bewusstsein eingeschränkt', 'Intoxikation', 'Schmerzhafte ablenkende Verletzung'],
    eval: (on) => (count(on) ? ['warn', 'HWS-Bildgebung indiziert'] : ['good', 'HWS nach NEXUS klinisch freigebbar']) },
  { id: 'cchr', name: 'Canadian CT Head Rule', who: 'Nur bei GCS 13–15 mit Bewusstlosigkeit, Amnesie oder Desorientiertheit. NICHT anwendbar bei Antikoagulation/Gerinnungsstörung, Alter < 16, Krampfanfall, fokalem Defizit oder offener Schädelverletzung – dort großzügig CT.',
    items: ['GCS < 15 zwei Stunden nach Trauma', 'V. a. offene oder Impressionsfraktur', 'Zeichen der Schädelbasisfraktur', 'Erbrechen ≥ 2×', 'Alter ≥ 65 Jahre', 'Retrograde Amnesie ≥ 30 min', 'Gefährlicher Mechanismus (Fußgänger/Rad gegen Kfz, aus Kfz geschleudert, Sturz > 1 m oder 5 Stufen)'],
    eval: (on) => (count(on.slice(0, 5)) ? ['bad', 'Hohes Risiko → cCT indiziert'] : count(on) ? ['warn', 'Mittleres Risiko → cCT empfohlen'] : ['good', 'cCT nach Regel nicht nötig (nur wenn anwendbar)']) },
  { id: 'wells', name: 'Wells-Score TVT', who: 'V. a. tiefe Beinvenenthrombose.', points: [1, 1, 1, 1, 1, 1, 1, 1, 1, -2],
    items: ['Aktive Krebserkrankung', 'Lähmung oder kürzliche Immobilisation des Beins (z. B. Gips)', 'Bettruhe ≥ 3 Tage oder große OP < 12 Wochen', 'Schmerz entlang der tiefen Venen', 'Ganzes Bein geschwollen', 'Unterschenkel > 3 cm dicker als Gegenseite', 'Eindrückbares Ödem am symptomatischen Bein', 'Oberflächliche Kollateralvenen', 'Frühere TVT', 'Alternative Diagnose mindestens ebenso wahrscheinlich (−2)'],
    eval: (on, p) => (p >= 2 ? ['warn', `${p} Punkte → TVT wahrscheinlich: Kompressionssonografie`] : ['good', `${p} Punkte → TVT weniger wahrscheinlich: D-Dimere (postoperativ/nach Trauma oft unspezifisch erhöht)`]) },
  { id: 'kocher', name: 'Kocher-Kriterien (Kinderhüfte)', who: 'Kind mit Hüftschmerz: septische Arthritis vs. Coxitis fugax.',
    items: ['Fieber > 38,5 °C', 'Kann nicht belasten', 'BSG ≥ 40 mm/h', 'Leukozyten > 12 000/µl'],
    eval: (on) => { const n = count(on); return [n >= 2 ? 'bad' : n ? 'warn' : 'good', `${n} von 4 → Wahrscheinlichkeit in der Originalstudie ${['< 0,2', 'ca. 3', 'ca. 40', 'ca. 93', '> 99'][n]} %. CRP und Sonografie mit einbeziehen.`]; } },
];
export function evalScore(id, checked) {
  const s = SCORES.find((x) => x.id === id);
  const on = s.items.map((_, i) => !!checked?.[i]);
  const p = on.reduce((sum, x, i) => sum + (x ? (s.points?.[i] ?? 1) : 0), 0);
  const [cls, text] = s.eval(on, p);
  return { cls, text };
}

/* ---------- Nachschlagen ---------- */
export const PITFALLS = [
  ['Immer zuerst', ['pDMS vor und nach jeder Reposition/Ruhigstellung dokumentieren', 'Kompartmentsyndrom: unverhältnismäßiger Schmerz, Schmerz bei passiver Dehnung – Pulse können erhalten sein. Klinische Diagnose, sofort Oberarzt', 'Offene Fraktur: früh i.v.-Antibiose, Tetanusschutz, steriler Verband, Fotodokumentation', 'Zwei Ebenen, angrenzende Gelenke mitbeurteilen']],
  ['Handgelenk & Hand', ['Skaphoid: Röntgen initial oft negativ. Druckschmerz Tabatière → ruhigstellen, MRT/CT oder Kontrolle', 'Perilunäre Luxation: seitliches Bild, Lunatum in Kapitatum-Achse?', 'SL-Dissoziation: verbreiterter Spalt a.p.', 'Galeazzi: Radiusschaftfraktur → DRUG prüfen', 'Rotationsfehler bei Metakarpal-/Phalanxfraktur klinisch prüfen']],
  ['Ellenbogen & Unterarm', ['Hinteres Fettpolsterzeichen → okkulte Fraktur (Erwachsene: Radiusköpfchen, Kind: suprakondylär)', 'Monteggia: Ulnafraktur → Radiusköpfchen zentriert?', 'Suprakondylär beim Kind: A. brachialis, N. medianus/AIN']],
  ['Schulter', ['Hintere Luxation: a.p. leicht zu übersehen, Außenrotation gesperrt → axiale oder Y-Aufnahme', 'N. axillaris vor und nach Reposition', 'Proximaler Humerus: Head-split im CT ausschließen']],
  ['Becken & Hüfte', ['Okkulte Schenkelhalsfraktur: Röntgen negativ, aber nicht belastbar → MRT (oder CT)', 'Vordere Beckenringfraktur im Alter: oft hinterer Ring mitbetroffen → CT', 'Blutung unter Antikoagulation bedenken']],
  ['Knie & Unterschenkel', ['Tibiaplateau: Lipohämarthros, bei Verdacht CT', 'Segond-Fragment → VKB-Ruptur', 'Knieluxation (auch spontan reponiert): A. poplitea – ABI/CT-Angio', 'Streckapparat: aktives Anheben des gestreckten Beins prüfen']],
  ['Sprunggelenk & Fuß', ['Maisonneuve: proximale Fibula immer tasten', 'Syndesmose und medialer Gelenkspalt', 'Lisfranc: plantares Hämatom, belastete Aufnahme/CT', 'Kalkaneus nach Sturz aus Höhe → LWS mituntersuchen', 'Achillessehne: Thompson-Test']],
  ['Wirbelsäule', ['Dens-Fraktur im Alter nach banalem Sturz', 'M. Bechterew/DISH: bei Trauma instabile Fraktur bis zum Beweis des Gegenteils → CT, ggf. MRT', 'Blase/Mastdarm, Reithosenanästhesie prüfen']],
  ['Kinder', ['Epiphysenfugen: Salter-Harris I kann im Röntgen unsichtbar sein', 'Toddler-Fraktur der Tibia: initial oft unsichtbar', 'Hüfte: Epiphyseolyse kann sich als Knieschmerz zeigen', 'Anamnese passt nicht zur Verletzung → Kindesschutz mitdenken']],
];

/* ---------- KI-Text sicher anzeigen (nur Überschriften, Listen, fett, https-Links) ---------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
export function mdToHtml(text) {
  let html = ''; let list = '';
  const close = () => { if (list) { html += `</${list}>`; list = ''; } };
  for (const line of String(text || '').split('\n')) {
    let m;
    if (!line.trim()) continue; // Leerzeile beendet Listen nicht, sonst startet die Nummerierung neu
    if ((m = line.match(/^#{1,6}\s+(.*)/))) { close(); html += `<h3>${inline(m[1])}</h3>`; }
    else if ((m = line.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)/))) {
      const t = m[1] ? 'ul' : 'ol';
      if (list !== t) { close(); html += t === 'ol' ? `<ol start="${m[2]}">` : '<ul>'; list = t; }
      html += `<li>${inline(m[3])}</li>`;
    } else { close(); html += `<p>${inline(line)}</p>`; }
  }
  close();
  return html;
}
