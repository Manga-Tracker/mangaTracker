// What a series page was last told, kept in memory while the app is open:
// its Buy next list, its edition lines, the reader's books of it and its
// release news. Opened again within a few minutes, the page shows these at
// once (its shelf too, which waits for them) and asks again quietly,
// putting right anything that changed.
//
// A save forgets what's kept (lib/api.ts calls forgetSavedTo): a save to one
// series forgets its books and news, any other save forgets everything. So
// a page opened after a change never starts from what was there before it.
// Buy next's list and the edition lines are the catalog's, the same for
// every reader, so a save to one series leaves them be.

const KEEP_MS = 5 * 60_000;

// the catalog's, by the series' name; the reader's own, by the series' id
type Kind = "buy" | "lines" | "books" | "releases";
const OF_ONE_SERIES: Kind[] = ["books", "releases"];

const kept = new Map<string, { value: unknown; at: number }>();
// how many forgets there have been, and the count at each series' last one:
// an answer asked for before one isn't kept (it may be from before the save)
let forgets = 0;
let allForgottenAt = 0;
const forgottenAt = new Map<string, number>();

const keyOf = (kind: Kind, of: string | number) => `${kind}:${of}`;

// what was kept, while it's recent enough; undefined when nothing is
export function recalled<T>(kind: Kind, of: string | number): T | undefined {
  const found = kept.get(keyOf(kind, of));
  if (!found || Date.now() - found.at > KEEP_MS) return undefined;
  return found.value as T;
}

// called as the question is asked: keeps its answer, unless a save forgot
// that series (or everything) while it was on its way
export function keepWhenAnswered(kind: Kind, of: string | number) {
  const asked = forgets;
  const key = keyOf(kind, of);
  return <T>(value: T) => {
    if (Math.max(allForgottenAt, forgottenAt.get(String(of)) ?? 0) > asked)
      return value;
    kept.set(key, { value, at: Date.now() });
    return value;
  };
}

// a series' books and news forgotten; null: everything
function forget(seriesId: number | null) {
  forgets += 1;
  if (seriesId == null) {
    allForgottenAt = forgets;
    kept.clear();
    return;
  }
  forgottenAt.set(String(seriesId), forgets);
  for (const kind of OF_ONE_SERIES) kept.delete(keyOf(kind, seriesId));
}

// a request that saves something ("/api/manga/12/owned", a PUT): what was
// kept of that series, or of every series, is out of date
export function forgetSavedTo(path: string, method: string) {
  if (method === "GET") return;
  const id = /^\/api\/manga\/(\d+)(?:[/?]|$)/.exec(path)?.[1];
  forget(id ? Number(id) : null);
}
