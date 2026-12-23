// Automatische Suche: Anzeigentexte auswerten und Passung nach festen Regeln berechnen (ohne KI, ohne Kosten).
// Wird von der täglichen Suche (job/auto/build-feed.mjs) und von der App genutzt.

export function stripHtml(h) {
  return String(h || '')
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<li[^>]*>/gi, '\n• ').replace(/<br\s*\/?>|<\/(p|div|li|ul|ol|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&rsquo;/g, "'")
    .replace(/&auml;/g, 'ä').replace(/&ouml;/g, 'ö').replace(/&uuml;/g, 'ü').replace(/&Auml;/g, 'Ä').replace(/&Ouml;/g, 'Ö').replace(/&Uuml;/g, 'Ü').replace(/&szlig;/g, 'ß')
    .replace(/&#(\d+);/g, (m, n) => (+n < 0x110000 ? String.fromCodePoint(+n) : ' ')).replace(/&amp;/g, '&')
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}

// Rollen, die für Ärzt:innen ohne Facharzt außerhalb der Klinik infrage kommen
const ROLES = [
  [/medical (science )?liaison|\bmsl\b/i, 'MSL'],
  [/medical (advis[oe]r|manager|lead\b)|medizinische[rn]? (berater|manager)|medical affairs|clinical affairs/i, 'Medical Affairs'],
  [/drug safety|pharmacovigilan|pharmakovigilan|arzneimittelsicherheit|patient safety|safety (physician|scientist|officer)/i, 'Arzneimittelsicherheit'],
  [/clinical (research|development|trial|science|scientist)|medical monitor|study physician|studien(arzt|ärzt)|prüf(arzt|ärzt)|klinische (forschung|entwicklung|studien)/i, 'Klinische Forschung'],
  [/gutacht|medizinischer dienst|sozialmedizin|beratungs(arzt|ärzt)|beratende[rn]? (arzt|ärzt)|leistungsprüfung|versicherungsmedizin|(arzt|ärzt).*(versicherung|versorgungs)/i, 'Begutachtung'],
  [/medical writ|medical information|medizinische information|medical editor|medizinredakt|medical content|(arzt|ärzt).*(autor|redakt)/i, 'Medical Writing/Information'],
  [/health economics|\bhta\b|market access|\bheor\b|evidence (generation|manager)/i, 'Market Access/HTA'],
  [/telemedizin|telearzt|digital health|e-?health|clinical (lead|specialist|content)|medical (expert|director|officer|consultant|reviewer|project ?manager)/i, 'Digital Health/Medizin-Experte'],
];
export const roleOf = (title) => ROLES.find(([re]) => re.test(title || ''))?.[1] || '';
const NURSE = /pflege|mfa\b|medizinische[rn]? fachangestellte|sekret|assistenz der|werkstudent|praktik|ausbildung|apotheker|\bpta\b|tierarzt|tierärzt|zahnarzt|zahnärzt|codier|kodier|laborant|physiotherap|engineer|ingenieur|\bIT\b|software|regulatory affairs|quality|qualität|data ?manager|datenmanager|\bCRA\b|clinical research (associate|assistant)|klinischer monitor|study (nurse|coordinator)|studien(koordinat|assisten)|(?<!medical )project ?manager|projektmanager|risk manager/i;
export const isRelevantTitle = (t) => !NURSE.test(t || '') && (!!roleOf(t) || /\b(arzt|ärztin|physician|mediziner)/i.test(t || ''));

const SOFT = /wünschenswert|von vorteil|vorteilhaft|idealerweise|\bgerne?\b|bevorzugt|optional|nice to have|preferred|is a plus|an advantage|ideally|desirable|keine voraussetzung|nicht (zwingend|erforderlich)|kein(e)? facharzt|in weiterbildung|weiterbildung zu[mr]?|angehende|begonnene|oder (vergleichbar|mehrjährig|klinische)/i;
// Nur Einzahl/Qualifikation zählt – „Austausch mit Fachärzten“ ist keine Anforderung.
const FA = /fach(arzt|ärztin)(?!nen|prax|besuch|zentr|kontakt|gruppe)|board[- ]certif|specialist (qualification|certification|training completed)/i;

export function facharztStatus(title, text) {
  const t = String(title || '');
  if (/ober(arzt|ärzt)|chef(arzt|ärzt)|leitende[rn]? (arzt|ärzt)/i.test(t)) return 'pflicht';
  if (/fach(arzt|ärzt)/i.test(t) && !/assistenz(arzt|ärzt)|weiterbildung|(^|[^h])arzt\b.*(oder|\/).*facharzt/i.test(t)) return 'pflicht';
  let soft = false;
  for (const s of String(text || '').split(/\n|(?<=[.;!?])\s+/)) {
    if (!FA.test(s)) continue;
    if (SOFT.test(s)) soft = true; else return 'pflicht';
  }
  return soft ? 'wunsch' : 'nein';
}

export function homeofficeOf(text) {
  const t = String(text || '');
  if (/(kein(e)?|nicht|no) (home[- ]?office|remote|mobiles? arbeit)/i.test(t)) return 'nein';
  if (/100 ?% ?(remote|home[- ]?office|mobil)|(fully|full|vollständig|komplett|rein) remote|remote[- ]first/i.test(t)) return 'remote';
  if (/home[- ]?office|homeoffice|mobile[ns]? arbeit|mobile working|hybrid|\bremote\b|telearbeit|home[- ]based|field[- ]based/i.test(t)) return 'teilweise';
  return 'unbekannt';
}

export function yearsRequired(text) {
  let max = 0;
  for (const s of String(text || '').split(/\n|(?<=[.;!?])\s+/)) {
    if (!/erfahrung|experience/i.test(s) || SOFT.test(s)) continue;
    const m = s.match(/(\d{1,2})\s*(?:\+|(?:-|–|bis|to)\s*\d{1,2})?\s*(?:\+\s*)?(?:jahre|years)/i);
    if (m && +m[1] <= 15) max = Math.max(max, +m[1]);
    else if (/mehrjährig|several years|langjährig/i.test(s)) max = Math.max(max, 3);
  }
  return max;
}

export function salaryText(text) {
  const num = '(\\d{2,3}[.,]\\d{3})(?:[.,]\\d{2})?';
  const m = String(text || '').match(new RegExp(`(?:€|EUR|Euro)?\\s*${num}\\s*(?:€|EUR|Euro)?\\s*(?:-|–|bis|to)\\s*(?:€|EUR|Euro)?\\s*${num}\\s*(?:€|EUR|Euro)?`, 'i'));
  const val = (x) => +String(x).replace(/[.,]/g, '');
  if (m && /€|EUR|Euro/i.test(m[0]) && val(m[1]) >= 35000 && val(m[2]) <= 400000 && val(m[2]) >= val(m[1])) return `${m[1].replace(',', '.')} – ${m[2].replace(',', '.')} €`;
  return '';
}

// Fakten aus einer Anzeige (öffentlich, ohne Bezug zur Person)
export function analyze(titel, text) {
  const all = `${titel}\n${text}`;
  return {
    rolle: roleOf(titel), facharzt: facharztStatus(titel, text), homeoffice: homeofficeOf(all),
    jahre: yearsRequired(text), gehalt: salaryText(text),
    arzt: /approb|humanmedizin|medizinstudium|studium der medizin|\b(arzt|ärzt)|physician|medical degree|\bM\.?D\.?\b/i.test(all),
    klinik: /assistenz(arzt|ärzt)|weiterbildungsassistent|stationsarzt/i.test(titel) || /arzt|ärzt/i.test(titel) && /krankenhaus|klinik|\bmvz\b|versorgungszentrum|praxis|stationäre versorgung|justizvollzug|sozialpsychiatr|schulamt|arbeitsmedizin/i.test(all) && !roleOf(titel),
    ortho: /orthop|unfallchir|trauma|osteo|chirurg|implant/i.test(all),
  };
}

// Persönliche Passung – läuft nur auf dem Gerät. Liefert { match, begruendung }.
export function scoreJob(j, state) {
  const p = state.profile; const q = state.search; const plus = []; const minus = [];
  let m = 35; let cap = 95;
  if (j.rolle) { m += 25; plus.push('Rolle ' + j.rolle); }
  if (j.arzt) { m += 10; plus.push('ärztlicher Hintergrund gefragt'); } else minus.push('Arztprofil nicht ausdrücklich gefragt');
  if (j.ortho) { m += 8; plus.push('Bezug zu Ortho/Unfallchirurgie'); }
  if (['remote', 'teilweise'].includes(j.homeoffice)) { m += 12; plus.push(j.homeoffice === 'remote' ? 'remote' : 'Homeoffice möglich'); }
  else if (q.homeoffice !== 'egal') { m -= j.homeoffice === 'nein' ? 15 : 4; minus.push(j.homeoffice === 'nein' ? 'kein Homeoffice' : 'Homeoffice nicht erwähnt'); }
  if (!p.facharzt && j.facharzt === 'pflicht') { cap = Math.min(cap, 15); minus.push('Facharzt wird verlangt'); }
  if (!p.facharzt && j.facharzt === 'wunsch') { m -= 5; minus.push('Facharzt nur erwünscht'); }
  if (j.jahre >= 5) { cap = Math.min(cap, 40); minus.push(j.jahre + ' Jahre Erfahrung verlangt'); }
  else if (j.jahre >= 3) { m -= 12; minus.push('mehrjährige Erfahrung verlangt'); }
  if (/junior|trainee|associate|einstieg|berufseinst|entry/i.test(j.titel)) { m += 8; plus.push('Einstiegslevel'); }
  if (/\b(senior|head|director|direktor|principal|leiter|leitung|vice president|vp)\b/i.test(j.titel)) { m -= 20; minus.push('eher Senior-Level'); }
  if (j.klinik) { m -= 30; minus.push('Klinik/Praxis'); }
  const g = String(j.gehalt || '').match(/(\d{2,3})[.,]\d{3}(?!.*\d{2,3}[.,]\d{3})/);
  if (g) { if (+g[1] * 1000 >= (+q.wunschgehalt || 100000)) { m += 5; plus.push('Gehalt passt'); } else { m -= 5; minus.push('Gehalt unter Wunsch'); } }
  return { match: Math.max(0, Math.min(cap, Math.round(m))), begruendung: [plus.length ? '✓ ' + plus.join(', ') : '', minus.length ? '✗ ' + minus.join(', ') : ''].filter(Boolean).join(' · ') };
}
