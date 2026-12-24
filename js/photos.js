// Eigene Essensfotos: lokal in IndexedDB (nicht im Backup, verlassen nie das Gerät)
import { DEMO } from './store.js';
const DB = DEMO ? 'lifeos-demo-photos' : 'lifeos-photos';
const ST = 'photos';
export const photoUrls = {};
function db() {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function tx(mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(ST, mode); const out = fn(t.objectStore(ST)); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); }); }
export async function loadPhotos() {
  try {
    const d = await db();
    await new Promise((res) => { const t = d.transaction(ST, 'readonly'); const c = t.objectStore(ST).openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return res(); if (cur.value instanceof Blob) photoUrls[cur.key] = URL.createObjectURL(cur.value); cur.continue(); }; c.onerror = () => res(); });
  } catch { /* kein IndexedDB: ohne Fotos weiter */ }
}
// Bild verkleinern (max. 720 px, JPEG) – spart Speicher, entfernt dabei auch Metadaten wie GPS
export async function shrink(file, max = 720) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.78));
}
export async function setPhoto(id, file) {
  const blob = await shrink(file); if (!blob) throw new Error('Bild konnte nicht gelesen werden');
  await tx('readwrite', (s) => s.put(blob, id));
  if (photoUrls[id]) URL.revokeObjectURL(photoUrls[id]); photoUrls[id] = URL.createObjectURL(blob);
}
export async function delPhoto(id) { await tx('readwrite', (s) => s.delete(id)); if (photoUrls[id]) URL.revokeObjectURL(photoUrls[id]); delete photoUrls[id]; }
export async function wipePhotos() { try { await tx('readwrite', (s) => s.clear()); } catch { /* egal */ } for (const k of Object.keys(photoUrls)) delete photoUrls[k]; }
