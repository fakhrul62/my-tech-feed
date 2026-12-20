// Personal state kept in this browser: favorites, saved items, read items and settings.
import { useSyncExternalStore } from "react";

type Settings = { commits: boolean; buzz: boolean; minor: boolean; notify: boolean; watchNotify: boolean };
type State = { fav: string[]; saved: string[]; read: string[]; watch: string[]; settings: Settings };

const KEY = "my-feed:v1";
const DEFAULT: State = {
  fav: ["openai", "anthropic", "google-deepmind", "deepseek", "nvidia"],
  saved: [], read: [], settings: { commits: false, buzz: true, minor: true, notify: false, watchNotify: false },
  watch: ["rate limit", "usage limit", "limits reset", "quota", "outage", "Antigravity", "Claude Code"],
};

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return s ? { ...DEFAULT, ...s, settings: { ...DEFAULT.settings, ...s.settings } } : DEFAULT;
  } catch { return DEFAULT; }
}

let state = load();
const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  state = { ...state, ...next };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  listeners.forEach(l => l());
}
addEventListener("storage", e => { if (e.key === KEY) { state = load(); listeners.forEach(l => l()); } });

export function useStore() {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => state);
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [id, ...list]);
export const actions = {
  toggleFav: (id: string) => set({ fav: toggle(state.fav, id) }),
  toggleSaved: (id: string) => set({ saved: toggle(state.saved, id) }),
  markRead: (id: string) => { if (!state.read.includes(id)) set({ read: [id, ...state.read].slice(0, 3000) }); },
  addWatch: (t: string) => { const v = t.trim(); if (v && !state.watch.some(w => w.toLowerCase() === v.toLowerCase())) set({ watch: [...state.watch, v].slice(0, 20) }); },
  removeWatch: (t: string) => set({ watch: state.watch.filter(w => w !== t) }),
  setting: <K extends keyof Settings>(k: K, v: Settings[K]) => set({ settings: { ...state.settings, [k]: v } }),
};
