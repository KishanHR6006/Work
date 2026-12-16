// Settings in localStorage; pack, notes and sessions in IndexedDB. Nothing leaves the browser.

const DEFAULTS = {
  claudeKey: '', deepgramKey: '', model: 'claude-opus-5-5', language: 'multi',
  style: 'bullets', autoSuggest: true, onlyOthers: true, includeMyMic: true, keepAwake: true,
};

export function getSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('mm.settings') || '{}') }; }
  catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) { localStorage.setItem('mm.settings', JSON.stringify(s)); }

let dbp;
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('meetmate', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv');
      r.result.createObjectStore('sessions', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
  });
}

export const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const saveSession = (s) => tx('sessions', 'readwrite', (st) => st.put(s));
export const deleteSession = (id) => tx('sessions', 'readwrite', (st) => st.delete(id));
export async function listSessions() {
  const all = (await tx('sessions', 'readonly', (s) => s.getAll())) || [];
  return all.sort((a, b) => b.start - a.start);
}
