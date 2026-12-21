// KI-Funktionen über die Claude API – direkt vom Gerät an api.anthropic.com, nur mit eigenem Key, nur auf Knopfdruck.
import { extractJson, normalizeApp } from './logic.js';
import { SEARCH_SYSTEM, searchPrompt, APP_SYSTEM, appPrompt } from './prompts.js';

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

// Eine Suchrunde: kind = 'portale' oder 'firmen' (mit Liste der Firmen dieser Runde)
export async function searchJobs(apiKey, s, kind, names, known = []) {
  const out = await askClaude({ apiKey, system: SEARCH_SYSTEM, content: searchPrompt(s, kind, names, known), tools: WEB_TOOLS(kind === 'portale' ? 14 : 12, 6), maxTokens: 32000, effort: 'medium', maxTurns: 12 });
  const j = extractJson(out);
  if (!j || !Array.isArray(j.jobs)) throw new Error('Die Antwort der Suche war nicht lesbar – bitte nochmal versuchen.');
  return j.jobs;
}

export async function generateApplication(apiKey, s, job, opts = {}) {
  const out = await askClaude({ apiKey, system: APP_SYSTEM, content: appPrompt(s, job, opts), tools: WEB_TOOLS(3, 3), maxTokens: 16000, effort: 'high', maxTurns: 8 });
  const app = normalizeApp(extractJson(out), job);
  if (!app) throw new Error('Die KI-Antwort war nicht lesbar – bitte nochmal versuchen.');
  return app;
}

// Lebenslauf-PDF in bearbeitbaren Text umwandeln
export async function extractCv(apiKey, pdfBase64) {
  const system = 'Du wandelst Lebensläufe in sauberen, gut strukturierten Klartext um. Übernimm alle Inhalte vollständig und unverändert (keine Ergänzungen, keine Bewertung). Antworte nur mit dem Text.';
  return askClaude({
    apiKey, system, maxTokens: 8000, effort: 'low',
    content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } }, { type: 'text', text: 'Gib den Lebenslauf als strukturierten Klartext mit Abschnittsüberschriften wieder.' }],
  });
}
