// What a scanned book is called, on the website's scanner and the app's: as
// the shelf and New name it. A VIZBIG is "VIZBIG 11", with the volumes inside
// it said beside it, never only "Vols. 31–33"
import { bookName } from "./bookName";
import { rangesText } from "./ownedVolumes";
import type { ScannedBook } from "./types";

type Book = Pick<ScannedBook, "edition" | "bookNumber" | "volumes">;

// "vol. 3", "vols. 31–33"
export const scannedVolumes = (volumes: number[]) =>
  `${volumes.length === 1 ? "vol." : "vols."} ${rangesText(volumes)}`;

// its name as an edition's book: "VIZBIG 11", "3-in-1 Book 4", "Box set" (a
// set's number says nothing worth reading). Null for a plain volume
function editionName({ edition, bookNumber }: Book) {
  if (!edition) return null;
  return edition === "Box set" || bookNumber == null
    ? edition
    : bookName(edition, bookNumber);
}

// "Vagabond · VIZBIG 11", "One Piece · Vol. 12". A book whose volumes aren't
// known goes by its edition alone, or just its series
export function scanTitle(series: string, book: Book) {
  const volumes = book.volumes.length ? scannedVolumes(book.volumes) : "";
  const what =
    editionName(book) ?? volumes.charAt(0).toUpperCase() + volumes.slice(1);
  return what ? `${series} · ${what}` : series;
}

// what's inside an edition's book, for after its note: " · vols. 31–33".
// Nothing for a plain volume, whose title says it already
export const scanInside = (book: Book) =>
  editionName(book) && book.volumes.length
    ? ` · ${scannedVolumes(book.volumes)}`
    : "";
