// The edition they collect, asked as a series is added: single volumes, or
// one of the lines it also comes in. The bookcase under it then holds that
// line's books, as the edit form's does, and the series is saved as it.
//
// Asked only once there's something to pick: the lines can take a while
// (looked up from the publishers), and the form never waits for them. What
// they tick is volumes whichever is picked, so changing it loses nothing.
import { useEffect, useState } from "react";
import { getJson } from "../../lib/api";
import type { NewBook } from "../../lib/books";
import { todayOf } from "../../lib/editionNews";
import { slotsOf, type EditionShelf } from "../../lib/editionShelf";
import {
  collectAsOptions,
  editionChoice,
  type EditionLine,
} from "../../lib/editions";
import { keepWhenAnswered, recalled } from "../../lib/seriesMemory";
import type { MangaForm } from "../../lib/types";

// each is for the series it names: another one picked starts again
type For<T> = { name: string | null; value: T };
const NO_LINES: EditionLine[] = [];

export function useFormEdition({
  name,
  out,
  listedIsbns,
  book,
  untouched,
}: {
  // the series as the price list knows it; null: nothing to ask about (a
  // light novel, or a title as typed)
  name: string | null;
  // how many volumes are out. An edition's shelf is drawn against it, so
  // there's no choice until it's known
  out: number | null;
  // the ISBN of each volume listed (useEditions)
  listedIsbns: (string | null)[];
  // the book they came from its price page with
  book: NewBook | null;
  // the bookcase is as the form opened it, and no finger or typing in it
  untouched: boolean;
}) {
  const [asked, setAsked] = useState<For<EditionLine[]>>({
    name: null,
    value: NO_LINES,
  });
  useEffect(() => {
    if (!name) return;
    const controller = new AbortController();
    const keep = keepWhenAnswered("lines", name);
    getJson<{ lines: EditionLine[] }>(
      `/api/prices/editions?${new URLSearchParams({ name })}`,
      controller.signal,
    )
      .then(({ lines }) => keep(lines ?? NO_LINES))
      // no answer: what it said a moment ago still stands
      .catch(() => recalled<EditionLine[]>("lines", name) ?? NO_LINES)
      .then((value) => {
        if (!controller.signal.aborted) setAsked({ name, value });
      });
    return () => controller.abort();
  }, [name]);
  const known =
    asked.name === name
      ? asked.value
      : name
        ? recalled<EditionLine[]>("lines", name)
        : undefined;
  const lines = (name && out && known) || NO_LINES;

  const [picked, setPicked] = useState<For<string | null>>({
    name: null,
    value: null,
  });
  // until they pick, the one the series' page would guess: the line of the
  // book they came with, or the only one it's sold as. Settled once, as the
  // lines come: with volumes ticked by then it stays single volumes, so the
  // spines never turn into books under their finger
  const [guess, setGuess] = useState<For<string | null>>({
    name: null,
    value: null,
  });
  const choice = editionChoice(
    null,
    lines,
    book ? [book] : [],
    book?.volumes ?? [],
    listedIsbns,
  );
  if (lines.length && guess.name !== name)
    setGuess({ name, value: untouched ? choice.key : null });

  const chosen = picked.name === name ? picked.value : null;
  const key = chosen ?? (guess.name === name ? guess.value : null);
  const line = lines.find((l) => l.key === key) ?? null;
  const shelf: EditionShelf | null =
    line && out ? { line, slots: slotsOf(line, out, todayOf()) } : null;

  return {
    // empty: nothing to pick from, and nothing is shown
    options: lines.length ? collectAsOptions(lines, choice.noSingles) : [],
    picked: line?.key ?? "singles",
    label: line?.label ?? "Single volumes",
    pick: (value: string) => setPicked({ name, value }),
    shelf,
    // what goes with the form. One guessed for them is saved once they've
    // books on it: they ticked them as that edition's
    request: (
      ownsAny: boolean,
    ): Pick<MangaForm, "edition" | "today" | "named"> => {
      // what the form shows, never a pick no longer offered. Showing single
      // volumes where the series' page would guess an edition, it's said
      let edition: string | undefined;
      if (chosen === "singles") edition = chosen;
      else if (line) edition = chosen || ownsAny ? line.key : undefined;
      else if (ownsAny && choice.key) edition = "singles";
      if (!lines.length || !edition) return {};
      return {
        edition,
        today: todayOf(),
        // (the book they came with is recorded by its own name)
        ...(book ? { named: book.volumes } : {}),
      };
    },
  };
}
