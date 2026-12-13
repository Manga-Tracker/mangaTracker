// The volume shelf by the title: each tick shows at once and saves in the
// background, one save at a time per manga. Ticks in quick succession send
// only where they ended up. A save that fails is followed by the newer state
// if one is waiting (it has the failed tick in it too); only when the last
// one fails does the shelf go back to what the server last said.
import { useRef, type Dispatch, type SetStateAction } from "react";
import {
  ownedChange,
  ownedOf,
  ownedVolumes,
  thenChange,
  toggleVolume,
  withChange,
  withOwned,
  type OwnedChange,
} from "../../lib/ownedVolumes";
import { isNetworkError, isOffline } from "../../lib/offline";
import { keepOwnedChange } from "../../lib/offlineChanges";
import { changeOwned, type Owned } from "../../lib/shelf";
import type { Manga } from "../../lib/types";
import { useShelf } from "../../store/shelf";

// `next`: what's changed since the last save was sent. Only that is saved:
// another device's volumes, added since this page opened, stay theirs
type Queue = { saved: Owned; next: OwnedChange | null; saving: boolean };

export function useOwnedVolumes({
  manga,
  setManga,
  onTick,
  onFailed,
  onSaved,
}: {
  manga: Manga | null;
  setManga: Dispatch<SetStateAction<Manga | null>>;
  // a tick, before it's saved (the page clears its notes)
  onTick: () => void;
  // the last save failed and the shelf went back
  onFailed: () => void;
  // a save reached the server: what it recorded there (an edition's book
  // that the tick completed) can be read again
  onSaved?: () => void;
}) {
  const queues = useRef(new Map<number, Queue>());
  // waiting for a manga's saves to be done (settled)
  const waiting = useRef(new Map<number, (() => void)[]>());

  const save = async (mangaId: number) => {
    const queue = queues.current.get(mangaId);
    if (!queue || queue.saving) return;
    queue.saving = true;
    let failed = false;
    while (queue.next) {
      const sending = queue.next;
      queue.next = null;
      try {
        if (isOffline()) throw new TypeError("offline");
        queue.saved = await changeOwned(mangaId, sending);
        failed = false;
      } catch (e) {
        // no connection: kept on this device, and sent when it's back
        // (lib/offlineChanges.ts). It shows as theirs meanwhile
        if (isOffline() || isNetworkError(e)) {
          const ended = withChange(queue.saved, sending);
          // (a browser with its storage blocked can't keep it: it goes back)
          failed = await keepOwnedChange(
            mangaId,
            ownedOf(queue.saved),
            ownedOf(ended),
          ).then(
            () => false,
            () => true,
          );
          if (!failed) queue.saved = ended;
        } else failed = true;
        // a tick waiting goes with the ones that failed, as it shows
        if (failed && queue.next) queue.next = thenChange(sending, queue.next);
      }
    }
    queue.saving = false;
    for (const done of waiting.current.get(mangaId) ?? []) done();
    waiting.current.delete(mangaId);
    if (failed) {
      setManga((m) => (m?.id === mangaId ? { ...m, ...queue.saved } : m));
      onFailed();
    } else {
      // the shelf's cards say what they own too
      useShelf.getState().saved(mangaId, queue.saved);
      // and here too: another device's volumes came back with the answer
      const { saved } = queue;
      setManga((m) => (m?.id === mangaId ? withOwned(m, saved) : m));
      onSaved?.();
    }
  };

  // shows what they own at once and queues its save
  const change = (next: Owned) => {
    if (!manga) return;
    if (!queues.current.has(manga.id))
      queues.current.set(manga.id, {
        saved: {
          volumesOwned: manga.volumesOwned ?? null,
          ownedList: manga.ownedList ?? [],
        },
        next: null,
        saving: false,
      });
    setManga(withOwned(manga, next));
    onTick();
    const queue = queues.current.get(manga.id)!;
    const changed = ownedChange(manga, next);
    queue.next = queue.next ? thenChange(queue.next, changed) : changed;
    void save(manga.id);
  };

  return {
    // ticks one volume, or unticks it
    toggle: (volume: number) => manga && change(toggleVolume(manga, volume)),
    // a slide across the shelf: everything they own now
    paint: (owned: number[]) => change(ownedVolumes(null, owned)),
    // once every save waiting is done: an Undo that records a book again
    // waits for the save that took it off
    settled: () =>
      new Promise<void>((resolve) => {
        const queue = manga && queues.current.get(manga.id);
        if (!manga || !queue || (!queue.saving && !queue.next))
          return resolve();
        waiting.current.set(manga.id, [
          ...(waiting.current.get(manga.id) ?? []),
          resolve,
        ]);
      }),
  };
}
