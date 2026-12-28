// Settings kept in this browser. Some browsers and frames refuse storage: then they last until the page closes.
const kept = {};
export const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return kept[key] ?? null; } },
  set(key, value) { kept[key] = String(value); try { localStorage.setItem(key, value); } catch { /* kept above */ } },
};
