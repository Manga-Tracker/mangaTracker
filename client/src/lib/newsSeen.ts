// What the New tab has already shown on this device, so the bar's badge
// only counts news they haven't seen: opening New clears it, and a later
// book brings it back for that series alone. The tab itself still lists
// everything (lib/releaseMath.ts newsKey, shownNewCount)
import { create } from "zustand";
import { readLocal, writeLocal } from "./prefs";

const KEY = "newsSeen";
// enough for any shelf's news, so the list can't grow forever
const KEEP = 1000;

type Saved = { keys: string[]; lastUnseen: number | null };

function readSaved(): Saved {
  try {
    const saved = JSON.parse(readLocal(KEY) ?? "") as Saved;
    if (Array.isArray(saved.keys)) return saved;
  } catch {
    // never saved, or not readable: nothing seen yet
  }
  return { keys: [], lastUnseen: null };
}

type NewsSeen = {
  seen: ReadonlySet<string>;
  // what the badge said after the last full check: shown as the app opens,
  // until this visit's check is done (as releasesLastNewCount is)
  lastUnseen: number | null;
  markSeen: (keys: string[]) => void;
  keepUnseen: (count: number) => void;
};

function save(seen: ReadonlySet<string>, lastUnseen: number | null) {
  writeLocal(KEY, JSON.stringify({ keys: [...seen].slice(-KEEP), lastUnseen }));
}

// made on first use, not as the file loads: the app reads what's kept on the
// device only once it's started (its lib/deviceStore.ts)
const makeStore = () =>
  create<NewsSeen>((set, get) => {
    const saved = readSaved();
    return {
      seen: new Set(saved.keys),
      lastUnseen: saved.lastUnseen,
      markSeen: (keys) => {
        const list = [...get().seen];
        // already the newest seen: nothing to save. Otherwise these move to
        // the end, so news still showing is never the oldest dropped (KEEP)
        const newest = new Set(list.slice(-keys.length));
        if (get().lastUnseen === 0 && keys.every((k) => newest.has(k))) return;
        const marking = new Set(keys);
        const next = new Set([...list.filter((k) => !marking.has(k)), ...keys]);
        set({ seen: next, lastUnseen: 0 });
        save(next, 0);
      },
      keepUnseen: (count) => {
        if (get().lastUnseen === count) return;
        set({ lastUnseen: count });
        save(get().seen, count);
      },
    };
  });
let store: ReturnType<typeof makeStore> | null = null;
export const useNewsSeen = <T>(pick: (state: NewsSeen) => T): T =>
  (store ??= makeStore())(pick);

// signing in or out: the badge's last count was another account's, so it's
// not shown to the next one (store/shelf.ts clears releasesLastNewCount
// alike). What's been seen stays: a series' id is never another account's
export function forgetLastUnseen() {
  const keys = store ? [...store.getState().seen] : readSaved().keys;
  store?.setState({ lastUnseen: null });
  writeLocal(
    KEY,
    JSON.stringify({ keys: keys.slice(-KEEP), lastUnseen: null }),
  );
}
