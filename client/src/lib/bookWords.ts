// A book's name and volumes as they wrap on a small screen, or at large text

// A long series gives way, never the book: "That Time I Got Reincarnated as
// a Slime · Omnibus 2" cut by the screen would lose the only part that says
// which book it is
export function fitTitle(title: string, most: number) {
  const at = title.lastIndexOf(" · ");
  if (title.length <= most || at < 0) return title;
  const book = title.slice(at);
  const room = Math.max(8, most - book.length - 1);
  // at a word's end, unless that would leave next to nothing
  const word = title.lastIndexOf(" ", room);
  const series = title
    .slice(0, word > room / 2 ? word : room)
    .replace(/[\s,:;.\-–—]+$/, "");
  return `${series}…${book}`;
}

// "1–6", "vol. 4" and "VIZBIG 11" stay whole: phones break a line after the
// dash or at the space before a number. A list still breaks at its commas
export const unbroken = (text: string) =>
  text.replace(/–/g, "⁠–⁠").replace(/([\p{L}.]) (?=\d)/gu, "$1 ");
