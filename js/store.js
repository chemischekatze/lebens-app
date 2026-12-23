// Lokale Speicherung auf dem Gerät. Optional AES-GCM-256-verschlüsselt (Schlüssel aus Code via PBKDF2-SHA-256).
// Es werden keine Daten an einen Server gesendet.
import { defaultState, migrate } from './logic.js';

// Demo-Modus (?demo in der Adresse): komplett getrennter Speicher, echte Daten bleiben unberührt.
// Reine Demo-Seite (eigene Adresse): <html data-demo-only="1">
export const DEMO_ONLY = typeof document !== 'undefined' && document.documentElement?.dataset?.demoOnly === '1';
export const DEMO = DEMO_ONLY || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo'));
export const KEY_PLAIN = DEMO ? 'lifeos.demo.v1' : 'lifeos.data.v1';
export const KEY_ENC = DEMO ? 'lifeos.demo.enc.v1' : 'lifeos.enc.v1';
const ITER = 310000;

export const store = { state: null, key: null, salt: null, locked: false };

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); };
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJson(obj, key, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return JSON.stringify({ v: 1, alg: 'AES-GCM-256/PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) });
}

export async function decryptJson(blob, pass) {
  const o = JSON.parse(blob);
  const salt = unb64(o.salt);
  const key = await deriveKey(pass, salt);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.ct));
  return { data: JSON.parse(dec.decode(pt)), key, salt };
}

export function isEncrypted() { return !!localStorage.getItem(KEY_ENC); }

export function loadPlain() {
  const raw = localStorage.getItem(KEY_PLAIN);
  if (!raw) return null;
  try { return migrate(JSON.parse(raw)); } catch { return null; }
}

export async function unlock(pass) {
  const { data, key, salt } = await decryptJson(localStorage.getItem(KEY_ENC), pass);
  store.key = key; store.salt = salt; store.state = migrate(data); store.locked = false;
  return store.state;
}

let chain = Promise.resolve();
let timer = null;
export function save(immediate = false) {
  clearTimeout(timer);
  if (immediate) return persist();
  timer = setTimeout(persist, 250);
  return chain;
}

function persist() {
  const snapshot = JSON.parse(JSON.stringify(store.state));
  chain = chain.then(async () => {
    try {
      if (store.key) {
        localStorage.setItem(KEY_ENC, await encryptJson(snapshot, store.key, store.salt));
        localStorage.removeItem(KEY_PLAIN);
      } else {
        localStorage.setItem(KEY_PLAIN, JSON.stringify(snapshot));
      }
    } catch (e) {
      console.error('Speichern fehlgeschlagen', e);
      window.dispatchEvent(new CustomEvent('save-error', { detail: String(e?.message || e) }));
    }
  });
  return chain;
}

export async function enableLock(pass) {
  store.salt = crypto.getRandomValues(new Uint8Array(16));
  store.key = await deriveKey(pass, store.salt);
  store.state.settings.lockEnabled = true;
  await save(true);
}

export async function disableLock() {
  store.key = null; store.salt = null;
  store.state.settings.lockEnabled = false;
  localStorage.removeItem(KEY_ENC);
  await save(true);
}

export function newState() { store.state = defaultState(); return store.state; }

export function wipeAll() {
  localStorage.removeItem(KEY_PLAIN);
  localStorage.removeItem(KEY_ENC);
  store.state = null; store.key = null;
}

// Backup: bei aktiver Sperre verschlüsselt, sonst Klartext-JSON
export async function exportBackup() {
  if (store.key) return { name: 'lebens-app-backup-verschluesselt.json', text: await encryptJson(store.state, store.key, store.salt) };
  return { name: 'lebens-app-backup.json', text: JSON.stringify({ app: 'lebens-app', exported: new Date().toISOString(), data: store.state }) };
}

export async function importBackup(text, pass) {
  const o = JSON.parse(text);
  if (o.ct) {
    if (!pass) throw new Error('Dieses Backup ist verschlüsselt – bitte Code eingeben.');
    const { data } = await decryptJson(text, pass);
    return migrate(data);
  }
  if (o.data) return migrate(o.data);
  return migrate(o);
}

export async function requestPersistence() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch { /* ignorieren */ }
  return false;
}
