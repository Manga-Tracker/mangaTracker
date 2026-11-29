// Plain values Your year in manga's cards share (yearParts.tsx keeps only
// components, so the page reloads in place while it's worked on)
import { shortBookName, shortEditionName } from "../../lib/editionShort";
import type { JoinedBook } from "../../lib/year";

// the stamp inks the cards take in turn, as the light theme has them
// (index.css --stamp-*): a card is a printed page in every theme
export const INKS = ["#f8d46b", "#bfe6c8", "#cdd6fb", "#f2c9bf"];

// the books a haul or a month brought, for a strip
export const stripOf = (books: JoinedBook[]) =>
  books.map((b) => ({
    series: b.series,
    image: b.image,
    volume: b.volume,
    // a big book's tab: "Dlx 1", not a volume's number
    tab: b.edition
      ? b.edition.number === null
        ? shortEditionName(b.edition.label)
        : shortBookName(b.edition.label, b.edition.number)
      : b.holds
        ? `Vols. ${b.holds.from}–${b.holds.to}`
        : undefined,
  }));
