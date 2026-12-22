// The volumes that are out for one series and aren't the reader's yet: what
// a New card opens when they're more than one behind (collected as an
// edition, its books: "Definitive 3, 4, 5"). Each row leads to that book's
// price. From the Chapters list, the English books holding
// their next chapter and on, each with its chapters, and word of the
// chapters out that no English volume holds yet. From the In Japan list,
// every volume out in Japan past theirs, each opening the stores in Japan
// selling it (JapanStoreRows). A native dialog: it brings its own focus trap, Escape
// and backdrop. On phones it's a sheet at the bottom, as tall as its list.
import { useEffect, useRef } from "react";
import { NavLink } from "react-router";
import KeepRanges from "../../components/keepRanges/KeepRanges";
import { chaptersOutText, chaptersText } from "../../lib/chapterWords";
import { chapterShelf } from "../../lib/chapterShelf";
import { volumePath } from "../../lib/prices";
import { volumesToGet } from "../../lib/releaseMath";
import { bookName } from "../../lib/bookName";
import type { Manga, ReleaseStatus } from "../../lib/types";
import JapanStoreRows from "./JapanStoreRows";
import { useShelfOnly } from "../../lib/prefs";
import type { ReleaseKind } from "./shelfViews";
import { homeStyles as styles } from "./styles";

type Props = {
  manga: Manga;
  found: ReleaseStatus;
  // where they are: "You own up to vol. 8"
  yours?: string;
  // which list's card opened it: volumes, chapters, or In Japan
  kind?: ReleaseKind;
  onClose: () => void;
};

const count = (n: number) => n.toLocaleString("en-US");

export default function ReleaseModal({
  manga,
  found,
  yours,
  kind = "volumes",
  onClose,
}: Props) {
  // shelf-only mode: each volume's page, never its price, and no stores
  const shelfOnly = useShelfOnly();
  const goWord = shelfOnly ? "See volume" : "See price";
  const dialog = useRef<HTMLDialogElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  // where this series' list was scrolled to when they left for a volume's
  // prices, so Back puts them at the same row (pricing 65 volumes meant
  // scrolling down again each time). Forgotten when the list is closed
  const spotKey = `releaseListSpot:${manga.id}`;

  useEffect(() => {
    // no closing on the way out: leaving the page takes it with it, and a close
    // here would come back as a close event and shut the next one
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    const spot = Number(sessionStorage.getItem(spotKey));
    if (rows.current && Number.isFinite(spot)) rows.current.scrollTop = spot;
  }, [spotKey]);
  const keepSpot = () =>
    sessionStorage.setItem(spotKey, String(rows.current?.scrollTop ?? 0));
  const close = () => {
    sessionStorage.removeItem(spotKey);
    onClose();
  };

  // every volume past theirs: the count the card gave. For a chapters card,
  // the books holding their next chapter and on
  const byChapter = kind === "chapters";
  // In Japan: the volumes out there past theirs, as the English list's
  const japan = kind === "japan" ? found.outJapanVolumes : null;
  // collected as an edition: its books they don't have, not single volumes
  const edition =
    byChapter || japan != null ? null : (found.editionBooks ?? null);
  const editionBooks = edition?.toGet ?? [];
  const volumes =
    byChapter || edition || japan != null ? [] : volumesToGet(found);
  // the books holding their next chapter and on, as they collect, theirs
  // and the next marked (lib/chapterShelf.ts)
  const shelf = byChapter ? chapterShelf(manga, found) : null;
  const books = shelf?.rows ?? [];
  const place = byChapter ? shelf?.place : yours;
  const pastEnglish = byChapter ? (found.chaptersPastEnglish ?? null) : null;
  // the chapters out past the books: known to be in none yet, or past
  // theirs where the chapter list can't say which volume holds them (said
  // so, never guessed)
  let out: { word: string; text: string } | null = null;
  const outText = pastEnglish
    ? chaptersOutText(pastEnglish)
    : byChapter && !books.length && found.nextChapter != null
      ? chaptersOutText({
          from: found.nextChapter,
          to: found.latestChapter ?? found.nextChapter,
        })
      : null;
  // (only a part chapter out: no card, nothing whole to read)
  if (japan != null)
    out = {
      word: "Japanese edition",
      // (shelf-only mode: no stores to name)
      text: shelfOnly ? "In Japanese." : "In Japanese, from stores in Japan.",
    };
  else if (outText)
    out = {
      word: pastEnglish ? "Not in a volume yet" : "Volume not known yet",
      text: outText,
    };
  // "On your shelf" over what they own; a reader's place otherwise ("Read
  // up to vol. 5" isn't anything on a shelf)
  const markWord =
    !byChapter && /^You (own|have)\b/.test(place ?? "")
      ? "On your shelf"
      : "You're here";
  let title = `${manga.name}: ${volumes.length} ${volumes.length === 1 ? "volume" : "volumes"} to get`;
  if (japan != null)
    title = `${manga.name}: ${japan.length} ${japan.length === 1 ? "volume" : "volumes"} in Japan`;
  else if (byChapter)
    title = `${manga.name}: ch. ${count(found.nextChapter ?? 0)} next`;
  else if (edition)
    title = `${manga.name}: ${editionBooks.length} ${editionBooks.length === 1 ? "book" : "books"} to get`;

  return (
    <dialog
      ref={dialog}
      className={`${styles.modal} app-sheet-dialog`}
      aria-labelledby="release-title"
      onClose={close}
      // the backdrop counts as the dialog itself; its contents are all children
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close();
      }}
    >
      <div className={styles.modalHead}>
        <h2 id="release-title" className={styles.modalTitle}>
          {title}
        </h2>
        <button
          type="button"
          className={styles.modalClose}
          onClick={() => dialog.current?.close()}
        >
          Close
        </button>
      </div>

      <ul className={styles.modalRows} ref={rows}>
        {/* first in the list: above the rows on a laptop, and at the foot
            on a phone, where the rows stack up from it */}
        {place && (
          <li className={styles.modalYours}>
            <span className={styles.modalMark}>
              {/* a reader's place; a collector's shelf */}
              <span className={styles.modalMarkWord}>{markWord}</span>
              <span className={styles.modalMarkText}>
                <KeepRanges text={place} />
              </span>
            </span>
          </li>
        )}
        {/* (shelf-only mode: no stores, each volume named on its own) */}
        {japan != null &&
          (shelfOnly ? (
            japan.map((v) => (
              <li key={v} className={styles.modalRow}>
                <span className={styles.modalName}>Vol. {v}</span>
              </li>
            ))
          ) : (
            <JapanStoreRows name={manga.name} volumes={japan} />
          ))}
        {books.map((b) => {
          // a chapter reader looks for their chapters, so they lead:
          // "Ch. 61–63 · Vol. 11"
          const name = (
            <span>
              {b.chapters && (
                <span className={styles.modalChapters}>
                  {chaptersText(b.chapters).replace(/^ch\./, "Ch.")}
                  {" · "}
                </span>
              )}
              <span className={b.chapters ? styles.modalBook : undefined}>
                {b.label}
              </span>
            </span>
          );
          const stamps = (b.next || b.mine) && (
            <span className={styles.modalStamps}>
              {b.next && (
                <span className={styles.modalStampNext}>Read next</span>
              )}
              {b.mine && <span className={styles.modalStamp}>Yours</span>}
            </span>
          );
          // theirs: to the series, to mark their place; else its price
          const to = b.mine
            ? `/details/${manga.id}`
            : b.isbn13
              ? volumePath(b.isbn13, "")
              : null;
          return (
            <li key={b.key} className={styles.modalRow}>
              {to ? (
                <NavLink
                  to={to}
                  className={styles.modalRowLink}
                  onClick={keepSpot}
                  viewTransition
                >
                  {name}
                  <span className={styles.modalStamps}>
                    {stamps}
                    {!b.mine && (
                      <span className={styles.modalRowGo}>{goWord}</span>
                    )}
                  </span>
                </NavLink>
              ) : (
                <span
                  className={`${styles.modalName} flex flex-1 items-center justify-between gap-4`}
                >
                  {name}
                  {stamps}
                </span>
              )}
            </li>
          );
        })}
        {editionBooks.map((b) => {
          // past their edition: another edition's book or a single volume,
          // named in full ("VIZBIG 5", "Vol. 37")
          const name = b.name ?? bookName(edition!.label, b.number);
          return (
            <li key={name} className={styles.modalRow}>
              {b.isbn13 ? (
                <NavLink
                  to={volumePath(b.isbn13, b.title ?? name)}
                  className={styles.modalRowLink}
                  onClick={keepSpot}
                  viewTransition
                >
                  {name}
                  <span className={styles.modalRowGo}>{goWord}</span>
                </NavLink>
              ) : (
                // out, but no catalog lists it to price
                <span className={styles.modalName}>{name}</span>
              )}
            </li>
          );
        })}
        {volumes.map((v) => (
          <li key={v.volume} className={styles.modalRow}>
            {v.isbn13 ? (
              <NavLink
                to={volumePath(v.isbn13, v.title ?? "")}
                className={styles.modalRowLink}
                onClick={keepSpot}
                viewTransition
              >
                Vol. {v.volume}
                <span className={styles.modalRowGo}>{goWord}</span>
              </NavLink>
            ) : (
              // out, but we have no book on file for it to price
              <span className={styles.modalName}>Vol. {v.volume}</span>
            )}
          </li>
        ))}
        {/* chapters out that no English volume holds (or that we can't
            place): last in the list, so under the rows on a laptop and at
            the top of a phone's sheet, whose rows stack up from the foot */}
        {out && (
          <li className={styles.modalOut}>
            <span className={styles.modalMarkWord}>{out.word}</span>
            <span className={styles.modalMarkText}>{out.text}</span>
          </li>
        )}
      </ul>

      <div className={styles.modalFoot}>
        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={() => dialog.current?.close()}
        >
          Close
        </button>
      </div>
    </dialog>
  );
}
