// KI-Funktionen über die Claude API – direkt vom Gerät an api.anthropic.com, nur mit eigenem Key, nur auf Knopfdruck.
import { extractJson, today, lines, fullName } from './logic.js';

const API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-opus-5-5';

async function post(apiKey, body, withFallback) {
  const headers = {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  const b = { ...body };
  if (withFallback) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; b.fallbacks = 'default'; }
  let res;
  try {
    res = await fetch(API_URL, { method: 'POST', headers, body: JSON.stringify(b) });
  } catch {
    throw new Error('Keine Verbindung – die KI-Funktionen brauchen Internet.');
  }
  let json = null;
  try { json = await res.json(); } catch { /* leer */ }
  if (!res.ok) {
    const msg = json?.error?.message || res.statusText;
    const err = new Error(
      res.status === 401 ? 'API-Key ungültig. Bitte unter Profil → Einstellungen prüfen.'
        : res.status === 429 ? 'Zu viele Anfragen oder Guthaben aufgebraucht – bitte später erneut versuchen.'
          : res.status === 529 || res.status === 503 ? 'Der KI-Dienst ist gerade überlastet – bitte gleich nochmal versuchen.'
            : `Fehler ${res.status}: ${msg}`);
    err.status = res.status; err.raw = msg;
    throw err;
  }
  return json;
}

export async function askClaude({ apiKey, system, content, tools, maxTokens = 16000, effort = 'medium', maxTurns = 8 }) {
  if (!apiKey) throw new Error('Kein API-Key hinterlegt (Profil → Einstellungen).');
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('Du bist offline – die KI-Funktionen brauchen Internet.');
  const messages = [{ role: 'user', content }];
  const body = { model: MODEL, max_tokens: maxTokens, system, messages, output_config: { effort } };
  if (tools) body.tools = tools;
  let useFallback = true; let resp; let container = null;
  for (let i = 0; i < maxTurns; i++) {
    const reqBody = { ...body, messages };
    if (container) reqBody.container = container;
    try {
      resp = await post(apiKey, reqBody, useFallback);
    } catch (e) {
      if (useFallback && e.status === 400 && /fallback|beta/i.test(e.raw || '')) { useFallback = false; i--; continue; }
      throw e;
    }
    if (resp.container?.id) container = resp.container.id;
    if (resp.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: resp.content });
  }
  if (resp.stop_reason === 'pause_turn') throw new Error('Die Recherche hat zu lange gedauert – bitte erneut versuchen.');
  if (resp.stop_reason === 'refusal') throw new Error('Die Anfrage wurde von der KI abgelehnt.');
  return (resp.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

const WEB_TOOLS = (searches, fetches) => [
  { type: 'web_search_20260318', name: 'web_search', max_uses: searches, user_location: { type: 'approximate', country: 'DE', timezone: 'Europe/Berlin' } },
  { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: fetches },
];

function candidateSummary(s) {
  const p = s.profile; const q = s.search;
  return `Kandidat: Arzt/Ärztin, ${p.erfahrung || 'Berufserfahrung siehe Lebenslauf'}.
${p.extras ? 'Weitere Qualifikationen: ' + p.extras + '\n' : ''}Gesuchte Rollen (Priorität von oben nach unten):
${lines(q.rollen).map((r) => '- ' + r).join('\n')}
Region: ${q.regionen || 'Deutschland'}.
Homeoffice-Wunsch: ${q.homeoffice === 'voll' ? 'möglichst vollständig remote' : q.homeoffice === 'teilweise' ? 'mindestens teilweise Homeoffice/hybrid' : 'egal'}.
Gehaltsziel: ca. ${Math.round((+q.wunschgehalt || 100000) / 1000)} T€ brutto/Jahr.
${q.ausschluss ? 'Ausschließen: ' + q.ausschluss + '\n' : ''}${p.cvText ? 'Lebenslauf (Auszug):\n' + p.cvText.slice(0, 5000) : ''}`;
}

const JOB_FORMAT = `{"jobs":[{"titel":"exakter Stellentitel","firma":"","ort":"Ort(e)","homeoffice":"remote|teilweise|nein|unbekannt",
"gehalt":"nur wenn in der Anzeige genannt, sonst leer","gehaltSchaetzung":95000,"url":"direkte URL der Stellenanzeige aus den Suchergebnissen",
"quelle":"z. B. StepStone, Roche Karriereseite","datum":"Veröffentlichungsdatum, falls erkennbar (YYYY-MM-DD)",
"beschreibung":"2–3 Sätze zu Aufgaben","anforderungen":["wichtigste Anforderungen"],"match":0,
"begruendung":"1–2 Sätze: warum passend/nicht passend für genau diesen Kandidaten, inkl. Lücken","bewerbungsweg":"portal|email|unbekannt","kontaktEmail":""}]}`;

// Eine Suchrunde: kind = 'portale' oder 'firmen' (mit Liste der Firmen dieser Runde)
export async function searchJobs(apiKey, s, kind, names, known = []) {
  const system = `Du bist ein erfahrener Personalberater für Ärzt:innen, die in Pharma, Medizintechnik, CROs, Gutachterwesen oder Digital Health wechseln wollen. Du recherchierst mit der Websuche AKTUELLE, offene Stellenanzeigen.
Strenge Regeln:
- Nenne NUR Stellen, die du in Suchergebnissen oder abgerufenen Seiten tatsächlich gesehen hast, mit der dort gefundenen URL. Erfinde niemals Stellen, URLs, Gehälter oder Kontaktdaten.
- Bevorzuge die direkte Anzeige (Karriereseite der Firma oder Portal-Anzeige) statt Übersichtsseiten.
- Lass erkennbar abgelaufene oder besetzte Stellen weg.
- "homeoffice" nur aus der Anzeige ableiten, sonst "unbekannt".
- "gehaltSchaetzung" ist eine realistische Schätzung (Jahresbrutto in Euro) für diese Rolle, Region und einen Arzt mit ~1,5 Jahren klinischer Erfahrung; Gehaltsangaben aus der Anzeige gehören in "gehalt".
- "match" (0–100) bewertet ehrlich, wie gut Kandidat und Stelle zusammenpassen (Erfahrung, Anforderungen, Homeoffice, Gehalt). Stellen, die z. B. 5+ Jahre Industrieerfahrung zwingend fordern, bekommen ein niedriges Match.
- Antworte am Ende ausschließlich mit einem JSON-Objekt.`;
  const where = kind === 'portale'
    ? `Durchsuche diese Jobportale/Stellenmärkte (z. B. mit site:-Suchen):\n${names.map((n) => '- ' + n).join('\n')}`
    : `Durchsuche die Karriereseiten/Stellenbörsen dieser Unternehmen (Standorte in der Wunschregion):\n${names.map((n) => '- ' + n).join('\n')}`;
  const text = `Heute ist ${today()}.
${candidateSummary(s)}

${where}

Finde möglichst viele passende, aktuell ausgeschriebene Stellen (Ziel: 8–20). Nutze mehrere Suchbegriffe, auch englische (z. B. "Medical Advisor", "MSL", "Drug Safety Physician", "Medical Manager", "Clinical Scientist"), und kombiniere mit "Arzt", "Homeoffice", "remote", "hybrid".
${known.length ? 'Diese Stellen sind schon bekannt – nur aufnehmen, wenn du neue Infos (z. B. Gehalt, Homeoffice) hast:\n' + known.slice(0, 40).map((k) => '- ' + k).join('\n') : ''}

Format:
${JOB_FORMAT}`;
  const out = await askClaude({ apiKey, system, content: text, tools: WEB_TOOLS(kind === 'portale' ? 14 : 12, 6), maxTokens: 32000, effort: 'medium', maxTurns: 12 });
  const j = extractJson(out);
  if (!j || !Array.isArray(j.jobs)) throw new Error('Die Antwort der Suche war nicht lesbar – bitte nochmal versuchen.');
  return j.jobs;
}

const APP_FORMAT = `{"betreff":"Bewerbung als … (Kennziffer, falls vorhanden)","anrede":"Sehr geehrte/r … ,",
"anschreiben":"Brieftext OHNE Anrede und OHNE Grußformel; Absätze durch eine Leerzeile getrennt",
"gruss":"Mit freundlichen Grüßen","anlagen":"Anlagen: …",
"empfaenger":{"firma":"","person":"Ansprechpartner:in, falls in der Anzeige genannt, sonst leer","adresse":["Straße Nr.","PLZ Ort"]},
"emailAn":"Bewerbungs-E-Mail-Adresse NUR wenn in der Anzeige genannt, sonst leer","emailBetreff":"","emailText":"kurzer, höflicher E-Mail-Text (4–6 Sätze), der auf die angehängten Unterlagen verweist",
"bewerbungsweg":"portal|email|unbekannt","portalUrl":"Link zum Bewerbungsformular, falls gefunden",
"gehaltsangabe":"Formulierungsvorschlag, falls die Anzeige Gehaltsvorstellung verlangt, sonst leer",
"tipps":["konkrete Tipps für genau diese Bewerbung"],"luecken":["Anforderungen, die der Kandidat (noch) nicht erfüllt – ehrlich"],
"cvTipps":["was im Lebenslauf für diese Stelle hervorgehoben werden sollte"]}`;

export async function generateApplication(apiKey, s, job, { current = null, wish = '' } = {}) {
  const p = s.profile;
  const system = `Du bist ein erfahrener Bewerbungscoach für Ärzt:innen beim Wechsel in Pharma, Medizintechnik, CRO, Gutachterwesen und Digital Health. Du schreibst überzeugende, moderne deutsche Anschreiben (Sie-Form, DIN-5008-nah, max. eine Seite ≈ 250–350 Wörter).
Regeln:
- Verwende NUR Fakten aus Lebenslauf und Profil. Erfinde keine Erfahrungen, Abschlüsse, Zahlen, Namen oder Kontaktdaten. Fehlt etwas, formuliere neutral.
- Kein Floskel-Bingo ("hiermit bewerbe ich mich", "mit großem Interesse habe ich gelesen"). Starker, konkreter Einstieg mit Bezug zur Firma/Rolle.
- Übersetze klinische Erfahrung aus der Unfallchirurgie in Nutzen für die Rolle (z. B. Indikationswissen, Evidenzbewertung, Kommunikation mit Ärzt:innen, Entscheidungen unter Druck, Dokumentation, Patientensicherheit).
- Erkläre die Motivation für den Wechsel positiv (Gestaltung, wissenschaftliche Tiefe, Wirkung über viele Patient:innen), ohne die Klinik schlechtzumachen.
- Anrede: konkrete Person aus der Anzeige, sonst "Sehr geehrte Damen und Herren,".
- Mit der Websuche bzw. Web-Fetch darfst du die Stellenanzeige und die Firma kurz recherchieren.
- Antworte am Ende ausschließlich mit einem JSON-Objekt.`;
  const text = `Stelle: ${job.titel} bei ${job.firma}${job.ort ? ' in ' + job.ort : ''}.
Anzeige: ${job.url}
Bekannte Infos: ${job.beschreibung || '-'}
Anforderungen: ${(job.anforderungen || []).join('; ') || '-'}
Homeoffice: ${job.homeoffice}. Gehalt laut Anzeige: ${job.gehalt || 'nicht genannt'}.
${job.notes ? 'Eigene Notizen zur Stelle: ' + job.notes + '\n' : ''}
Bewerber:in: ${fullName(p) || '(Name siehe Lebenslauf)'}, ${p.erfahrung}.
${p.extras ? 'Weitere Qualifikationen: ' + p.extras + '\n' : ''}Möglicher Eintritt: ${p.eintritt || 'nach Absprache'}.
Gehaltsziel: ca. ${Math.round((+s.search.wunschgehalt || 100000) / 1000)} T€ brutto/Jahr.

Lebenslauf:
${p.cvText || '(kein Lebenslauf hinterlegt – allgemein, aber ehrlich formulieren)'}
${current ? `\nAktueller Entwurf (überarbeiten, gute Teile behalten):\nBetreff: ${current.betreff}\n${current.anrede}\n${current.anschreiben}\n` : ''}${wish ? `\nÄnderungswunsch der Bewerber:in: ${wish}\n` : ''}
Rufe zuerst die Anzeige ab (web_fetch), um Ansprechpartner, Kennziffer, Bewerbungsweg und Anforderungen zu prüfen. Wenn die Anzeige nicht mehr erreichbar ist, schreibe das in "tipps".

Format:
${APP_FORMAT}`;
  const out = await askClaude({ apiKey, system, content: text, tools: WEB_TOOLS(3, 3), maxTokens: 16000, effort: 'high', maxTurns: 8 });
  const j = extractJson(out);
  if (!j || !j.anschreiben) throw new Error('Die KI-Antwort war nicht lesbar – bitte nochmal versuchen.');
  const arr = (v) => (Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean).slice(0, 10) : []);
  return {
    betreff: String(j.betreff || `Bewerbung als ${job.titel}`), anrede: String(j.anrede || 'Sehr geehrte Damen und Herren,'),
    anschreiben: String(j.anschreiben), gruss: String(j.gruss || 'Mit freundlichen Grüßen'), anlagen: String(j.anlagen || 'Anlagen: Lebenslauf, Zeugnisse'),
    empfaenger: { firma: String(j.empfaenger?.firma || job.firma), person: String(j.empfaenger?.person || ''), adresse: arr(j.empfaenger?.adresse) },
    emailAn: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(j.emailAn || '').trim()) ? String(j.emailAn).trim() : (job.kontaktEmail || ''),
    emailBetreff: String(j.emailBetreff || j.betreff || ''), emailText: String(j.emailText || ''),
    bewerbungsweg: ['portal', 'email'].includes(j.bewerbungsweg) ? j.bewerbungsweg : job.bewerbungsweg,
    portalUrl: /^https?:\/\//.test(String(j.portalUrl || '')) ? String(j.portalUrl) : '',
    gehaltsangabe: String(j.gehaltsangabe || ''), tipps: arr(j.tipps), luecken: arr(j.luecken), cvTipps: arr(j.cvTipps),
    updated: new Date().toISOString(),
  };
}

// Lebenslauf-PDF in bearbeitbaren Text umwandeln
export async function extractCv(apiKey, pdfBase64) {
  const system = 'Du wandelst Lebensläufe in sauberen, gut strukturierten Klartext um. Übernimm alle Inhalte vollständig und unverändert (keine Ergänzungen, keine Bewertung). Antworte nur mit dem Text.';
  return askClaude({
    apiKey, system, maxTokens: 8000, effort: 'low',
    content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } }, { type: 'text', text: 'Gib den Lebenslauf als strukturierten Klartext mit Abschnittsüberschriften wieder.' }],
  });
}
