import { newBook } from "../../lib/books";
import { nameKey } from "../../lib/searchText";
import { saveBooks } from "../../lib/booksApi";
import WatchedAnime from "../AfterAnime/WatchedAnime";
import { SortMenu } from "../Home/ShelfBar";
import { NavLink, useNavigate, useSearchParams } from "react-router";
import { formStyles as styles } from "../../styles/form";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  LinkIcon,
} from "../../components/icons/Icons";
import { apiFetch, errorMessages, signInPath } from "../../lib/api";
import { useAuth } from "../../store/auth";
import { GENRES } from "../../lib/content/genres";
import type { CoverHit } from "../../lib/anilist";
import { genreOfHit } from "../../lib/hitGenre";
import { useCoverSearch } from "../../components/coverPicker/useCoverSearch";
import { useFirstStep, useSearchSteps } from "../../lib/firstSteps";
import TitleField from "./TitleField";
import {
  firstProblemField,
  problemsIn,
  requestFor,
  type SeriesFormValues,
} from "../../lib/seriesFormRules";
import FormatField from "../../components/formatField/FormatField";
import { usePrivatePage } from "../../lib/seo";
import { useVolumePicker } from "../../components/volumePicker/VolumePicker";
import StatusField, {
  type Stage,
} from "../../components/statusField/StatusField";
import { useBuyOptions } from "../Details/useBuyOptions";
import { priceName } from "../../lib/prices";
import { ownedOf } from "../../lib/ownedVolumes";
import { useFormEdition } from "./useFormEdition";
import { findOnShelf } from "../../lib/shelf";
import PlaceField from "../../components/placeField/PlaceField";
import { tracksOf } from "../../lib/reading";
import { useTrackBy } from "../../lib/prefs";
import StarRating from "../../components/starRating/StarRating";
import type { ShelfMatch } from "../../lib/types";

const DESC_MAX = 450;
const GENRE_OPTIONS = [{ value: "", label: "Select a genre" }, ...GENRES];
// AniList's matches in the title dropdown, which scrolls
const MATCHES = 30;
// whether they left "More about it" open last time
const MORE_KEY = "addMoreOpen";

// the series already on their shelf under this title, found once the title
// is chosen: said before they fill the rest in, with the way to it (the
// server still refuses a second copy on saving). Null when it isn't there,
// or we couldn't tell
function useAlreadyOnShelf(title: string, chosen: boolean) {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const [already, setAlready] = useState<{
    title: string;
    match: NonNullable<ShelfMatch>;
  } | null>(null);
  useEffect(() => {
    const name = title.trim();
    if (!chosen || !name || !isSignedIn) return;
    const controller = new AbortController();
    findOnShelf(name, controller.signal)
      .then((match) => setAlready(match ? { title, match } : null))
      // can't tell: no note, and saving still says so
      .catch(() => {});
    return () => controller.abort();
  }, [chosen, title, isSignedIn]);
  return already;
}

// The add page, in two parts on one page: search the title and pick the
// series (or keep what they typed), then the rest opens under it. Only
// what's needed to save shows; everything optional is folded into "More
// about it", which remembers being left open
export function AddManga() {
  usePrivatePage("Add manga");
  const navigate = useNavigate();
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // still reading, finished it, or want to read (not started, so no chapter)
  const [stage, setStage] = useState<Stage>("reading");
  // kept here rather than in the box: the box goes when they press Change or
  // pick another status, and what they typed must survive that. 0 to start,
  // so a first save goes through
  // An "after the anime" page's link says where its season leaves them:
  // the last chapter it covered, and the last volume it covered all of
  const [fromAnime] = useState(() => {
    const place = new URLSearchParams(location.search);
    const whole = (key: string, most: number) => {
      const n = Number(place.get(key));
      return Number.isInteger(n) && n > 0 && n <= most ? String(n) : null;
    };
    return {
      chapter: whole("chapter", 100000),
      volume: whole("readVolume", 999),
    };
  });
  const [chapter, setChapter] = useState(fromAnime.chapter ?? "0");
  const [readVolume, setReadVolume] = useState(fromAnime.volume ?? "");
  // by the volume or the chapter: a light novel by the volume until they say
  const [byVolumeChoice, setByVolumeChoice] = useState<boolean | null>(null);
  const trackBy = useTrackBy();
  // stars, if they want to give some now (the details page rates too)
  const [rating, setRating] = useState(0);
  // said under the field it's about, rather than by the browser
  const [fieldErrors, setFieldErrors] = useState<{
    title?: string;
    bookmark?: string;
    image?: string;
  }>({});
  const [searchParams] = useSearchParams();
  // "Add to my shelf" from the price checker passes the series name along
  const fromPrices = (searchParams.get("title") ?? "").slice(0, 150);
  const [title, setTitle] = useState(fromPrices);
  // the series they picked from AniList's matches; null for as typed
  const [picked, setPicked] = useState<CoverHit | null>(null);
  // past the search: the rest of the form is open. A title from the price
  // checker starts there, and its own match is picked once AniList answers
  const [chosen, setChosen] = useState(Boolean(fromPrices));
  const [image, setImage] = useState("");
  // their own cover link, open only once they ask for it
  const [ownCover, setOwnCover] = useState(false);
  const [brokenCover, setBrokenCover] = useState<string | null>(null);
  const [genre, setGenre] = useState("");
  // set by the AniList title they pick, until they choose it themselves. A
  // light novel's price page says so up front (format=novel)
  const novelFromPrices = searchParams.get("format") === "novel";
  const [lightNovel, setLightNovel] = useState(novelFromPrices);
  const already = useAlreadyOnShelf(title, chosen);
  const formatTouched = useRef(novelFromPrices);
  const byVolume = byVolumeChoice ?? lightNovel;
  const tracks = tracksOf({ byVolume }, trackBy);
  // "978-1-4215-3444-2" typed as a title
  const digits = title.replace(/[\s-]/g, "");
  const typedIsbn = /^(97[89]\d{10}|\d{9}[\dXx])$/.test(digits) ? digits : null;
  const [genreFromAniList, setGenreFromAniList] = useState(false);
  // a genre the user picked by hand is never overwritten by a match
  const genreTouched = useRef(false);
  // the match whose genre is being asked for: an answer for an earlier one
  // is dropped
  const genreFor = useRef<number | null>(null);
  const [description, setDescription] = useState("");
  const [validationError, setValidationError] = useState<{ msg: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // from a volume's price page: they own that one volume (older links said
  // "up to" it)
  const fromVolume = Number(searchParams.get("ownedVolume")) || null;
  const volumesFromLink =
    fromVolume ?? (Number(searchParams.get("volumesOwned")) || null);
  // from an edition's book (VIZBIG 1, Deluxe 3): every volume it holds is
  // theirs, and the book is recorded once the series is added, so the shelf
  // knows its edition (pages/Prices/ShelfAction.tsx)
  const bookVolumes = (searchParams.get("ownedVolumes") ?? "")
    .split(",")
    .map(Number)
    .filter((v) => Number.isInteger(v) && v > 0)
    .slice(0, 60);
  const fromBook = bookVolumes.length
    ? {
        title: (searchParams.get("bookTitle") ?? "").slice(0, 200),
        isbn13: (searchParams.get("bookIsbn") ?? "").slice(0, 13),
      }
    : null;
  const ownBook = fromBook
    ? newBook(fromBook.title, bookVolumes, fromBook.isbn13 || undefined)
    : null;
  const [moreOpen, setMoreOpen] = useState(
    () => localStorage.getItem(MORE_KEY) === "1",
  );
  // once they've picked a series, how many volumes are out, so the picker
  // stops there and says "of 113"
  const series = useBuyOptions(
    picked ? priceName({ name: picked.title, lightNovel }) : null,
    { volumesOwned: null },
  );
  const startsWith = {
    volumesOwned: bookVolumes.length ? null : volumesFromLink,
    ownedList: bookVolumes.length
      ? bookVolumes
      : fromVolume
        ? [fromVolume]
        : [],
  };
  const out = series.latest?.volume ?? null;
  // the edition they collect, when it comes in more than single volumes:
  // the bookcase then holds its books. (`owned`: what's ticked in it)
  const [owned, setOwned] = useState(() => ownedOf(startsWith));
  const askedFor =
    picked && !lightNovel
      ? priceName({ name: picked.title, lightNovel })
      : null;
  // the series whose bookcase they've put a finger on, or typed in: from
  // then on it never turns into another edition's by itself
  const [touchedFor, setTouchedFor] = useState<string | null>(null);
  const touched = askedFor !== null && touchedFor === askedFor;
  const edition = useFormEdition({
    name: askedFor,
    out,
    listedIsbns: series.volumes.map((v) => v.isbn13),
    book: ownBook,
    untouched: !touched && owned.join() === ownedOf(startsWith).join(),
  });
  const volumes = useVolumePicker(startsWith, out, edition.shelf);
  if (volumes.owned.join() !== owned.join()) setOwned(volumes.owned);
  // the choice comes late, over a bookcase in use: the page moves with it,
  // so the spines stay under their finger
  const editionLine = useRef<HTMLDivElement>(null);
  const bookcase = useRef<HTMLDivElement>(null);
  const asksEdition = edition.options.length > 0;
  const inUse = useRef(false);
  useEffect(() => {
    inUse.current = touched;
  }, [touched]);
  useLayoutEffect(() => {
    if (!asksEdition || !inUse.current) return;
    const line = editionLine.current?.getBoundingClientRect();
    const shelf = bookcase.current?.firstElementChild?.getBoundingClientRect();
    if (line && shelf)
      window.scrollBy({ top: shelf.top - line.top, behavior: "instant" });
  }, [asksEdition]);

  // the price checker's title gets its match picked once, unless they've
  // chosen something themselves first
  const autoPick = useRef(Boolean(fromPrices));
  const pickTitle = (hit: CoverHit) => {
    autoPick.current = false;
    setTitle(hit.title);
    setPicked(hit);
    setChosen(true);
    setFieldErrors({});
    // their own link wins over the match's cover
    if (!ownCover) setImage(hit.cover);
    if (!formatTouched.current) setLightNovel(hit.lightNovel);
    // the match's genre (the server's pick), or none: never one left from
    // an earlier match, nor one that comes back after another was picked
    if (!genreTouched.current) {
      setGenre("");
      setGenreFromAniList(false);
      genreFor.current = hit.id;
      void genreOfHit(hit).then((found) => {
        if (genreTouched.current || genreFor.current !== hit.id) return;
        setGenre(found);
        setGenreFromAniList(Boolean(found));
      });
    }
  };
  // looked up while they search, and for the price checker's title until
  // its match is picked; not once the rest of the form is open
  const searching = !chosen || (!picked && title === fromPrices);
  const search = useCoverSearch(searching ? title : "", {
    perPage: MATCHES,
    // the price checker's title: its own match, picked for them
    onFound: (hits, query) => {
      if (!autoPick.current || query !== fromPrices.trim()) return;
      // by the name's key: the price check's ' and AniList's ’ are one name
      const same = hits.find((h) => nameKey(h.title) === nameKey(query));
      if (same) pickTitle(same);
    },
  });
  // for the owner's stats: how far someone new got (never what they typed)
  useFirstStep("add");
  useFirstStep("picked", chosen);
  useSearchSteps(
    !chosen && search.status === "done",
    search.hits.length,
    search.query,
  );

  // signed-out visitors go to sign in, then come back here. null means the
  // server hasn't answered yet, so wait rather than bounce a signed-in user
  useEffect(() => {
    if (isSignedIn === false) {
      navigate(signInPath(`/add?${searchParams}`), { replace: true });
    }
  }, [isSignedIn, navigate, searchParams]);

  const asTyped = () => {
    autoPick.current = false;
    // an earlier match's type doesn't carry over to a title it isn't
    if (!formatTouched.current) setLightNovel(novelFromPrices);
    setPicked(null);
    genreFor.current = null;
    if (!genreTouched.current) {
      setGenre("");
      setGenreFromAniList(false);
    }
    setChosen(true);
    setFieldErrors({});
    if (!ownCover) setImage("");
  };
  // back to the search, with what they had in the box
  const change = () => {
    autoPick.current = false;
    setChosen(false);
    setPicked(null);
    requestAnimationFrame(() => document.getElementById("name")?.focus());
  };
  const closeOwnCover = () => {
    setOwnCover(false);
    setImage(picked?.cover ?? "");
    setFieldErrors((e) => ({ ...e, image: undefined }));
  };

  const handleFormSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setValidationError([]);
    const form = new FormData(e.currentTarget);
    const values: SeriesFormValues = {
      title,
      stage,
      chapter,
      readVolume,
      tracks,
      byVolume,
      rating,
      image,
      ownCover,
      genre,
      description,
      lightNovel,
      volumesOwned: String(form.get("volumesOwned") ?? ""),
      ownedList: String(form.get("ownedList") ?? ""),
    };
    const problems = problemsIn(values);
    setFieldErrors(problems);
    // no title: back to the search
    if (problems.title) {
      change();
      return;
    }
    const fieldId = firstProblemField(problems);
    if (fieldId) {
      const field = document.getElementById(fieldId);
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
      return;
    }
    const sendReq = {
      ...requestFor(values),
      ...edition.request(owned.length > 0),
    };

    setSubmitting(true);
    try {
      const response = await apiFetch("/api/manga", {
        method: "POST",
        body: sendReq,
      });
      if (response.ok) {
        const { id } = (await response.json()) as { id: number };
        // an edition's book they own: recorded now its volumes are theirs.
        // Untick one and the server drops the book (bookQueries.booksOf)
        if (ownBook) await saveBooks(id, [ownBook]).catch(() => {});
        // (added: its page offers the next one, Details.tsx)
        navigate(`/details/${id}`, {
          viewTransition: true,
          replace: true,
          state: { added: true },
        });
      } else {
        const messages = await errorMessages(response);
        setValidationError(messages.map((msg) => ({ msg })));
      }
    } catch {
      setValidationError([
        { msg: "Couldn't reach the server. Are you signed in?" },
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const genreName = GENRES.find((g) => g.value === genre)?.label;
  const meta = [
    lightNovel ? "Light novel" : "Manga",
    picked?.year,
    genreName,
  ].filter(Boolean);
  const coverShows = Boolean(image) && brokenCover !== image;

  return (
    <div className={`${styles.addPage} fade-in`}>
      <form
        className={`${styles.addSheet} ${styles.sheetCaptioned} app-plain-sheet`}
        onSubmit={handleFormSubmit}
        noValidate
      >
        {/* the page's title set into the box's top edge, like a manga
            panel's caption, with the way back in the other corner: one row
            instead of a header above the form */}
        {/* in the app the top bar already says it: kept for screen readers
            only (index.css .app-said-above) */}
        <div className={`${styles.caption} app-said-above`}>
          <h1 className={styles.captionTitle}>Add a manga</h1>
          <NavLink
            to="/shelf"
            // the app's top bar has its own back arrow (index.css web-back)
            className={`${styles.captionBack} web-back`}
            aria-label="Back to the shelf"
            viewTransition
          >
            <ChevronLeftIcon aria-hidden />
            Shelf
          </NavLink>
        </div>

        {!chosen ? (
          <div className={styles.field}>
            <label htmlFor="name" className={styles.label}>
              Title <b>*</b>
            </label>
            <TitleField
              value={title}
              error={fieldErrors.title}
              onChange={(next) => {
                setTitle(next);
                setFieldErrors((e) => ({ ...e, title: undefined }));
              }}
              hits={search.query === title.trim() ? search.hits : []}
              guessed={search.guessed}
              status={search.status}
              onPick={pickTitle}
              onTyped={asTyped}
              isAddPage
            />
            {fieldErrors.title ? (
              <p id="name-error" className={styles.fieldError}>
                {fieldErrors.title}
              </p>
            ) : typedIsbn ? (
              // a barcode's number, not a name: the scanner knows what it is
              <p className={styles.alreadyNote} role="status">
                That's an ISBN.{" "}
                <NavLink
                  to={`/shelf?scan=${typedIsbn}`}
                  className={styles.textLink}
                >
                  Add the book it belongs to
                </NavLink>
              </p>
            ) : (
              <p className={styles.hint}>
                Choose a match and we fill in the cover, type and genre.
              </p>
            )}
          </div>
        ) : (
          <>
            <div className={styles.picked}>
              {coverShows ? (
                <span className={styles.pickedCover}>
                  <img
                    src={image}
                    alt=""
                    onError={() => setBrokenCover(image)}
                  />
                </span>
              ) : (
                <span className={styles.pickedBlank}>
                  {image ? "link not loading" : "no cover"}
                </span>
              )}
              <div className="min-w-0">
                <h2 className={styles.pickedName}>{title}</h2>
                <p className={styles.pickedMeta}>
                  {picked ? meta.join(" · ") : "As you typed it"}
                </p>
                <div className={styles.pickedActs}>
                  <button
                    type="button"
                    className={styles.textLink}
                    onClick={change}
                  >
                    Change
                  </button>
                  {!ownCover && (
                    <button
                      type="button"
                      className={styles.textLink}
                      onClick={() => {
                        setOwnCover(true);
                        setImage("");
                        requestAnimationFrame(() =>
                          document.getElementById("cover-link")?.focus(),
                        );
                      }}
                    >
                      <LinkIcon />
                      {picked ? "Use my own cover" : "Add a cover image"}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {already?.title === title && (
              <p className={styles.alreadyNote} role="status">
                Already on your shelf as <b>{already.match.name}</b>.{" "}
                <NavLink
                  to={`/details/${already.match.id}`}
                  className={styles.textLink}
                  viewTransition
                >
                  Open it
                </NavLink>
              </p>
            )}

            {ownCover && (
              <div className={styles.field}>
                <label htmlFor="cover-link" className={styles.label}>
                  Your own cover{" "}
                  <span className={styles.optional}>· an image link</span>
                </label>
                <div className={styles.linkRow}>
                  <input
                    className={`${styles.input} ${fieldErrors.image ? styles.invalid : ""}`}
                    type="url"
                    id="cover-link"
                    name="image"
                    placeholder="https://…"
                    value={image}
                    onChange={(e) => {
                      setImage(e.target.value.trim());
                      setFieldErrors((er) => ({ ...er, image: undefined }));
                    }}
                    aria-invalid={Boolean(fieldErrors.image) || undefined}
                    aria-describedby={
                      fieldErrors.image ? "cover-link-error" : undefined
                    }
                  />
                  <button
                    type="button"
                    className={styles.textLink}
                    onClick={closeOwnCover}
                  >
                    {picked ? "Use theirs" : "Remove link"}
                  </button>
                </div>
                {fieldErrors.image && (
                  <p id="cover-link-error" className={styles.fieldError}>
                    {fieldErrors.image}
                  </p>
                )}
              </div>
            )}

            {/* what they own, before anything else: everything the shelf can
                tell them (what's next, what's missing, prices) goes by it */}
            {asksEdition && (
              <div className={styles.editionLine} ref={editionLine}>
                <SortMenu
                  lead="Edition"
                  menuLabel="Collect as"
                  alignLeft="auto"
                  wordy
                  sortBy={edition.picked}
                  onSort={edition.pick}
                  options={edition.options}
                />
              </div>
            )}
            <div
              ref={bookcase}
              onPointerDownCapture={() => setTouchedFor(askedFor)}
              onFocusCapture={() => setTouchedFor(askedFor)}
            >
              {volumes.field}
            </div>

            {/* the chapter, when it's asked for, beside the choice that
                asks for it (under it on phones) */}
            <div
              className={
                stage === "reading" ? styles.statusRow : styles.statusAlone
              }
            >
              <StatusField
                stage={stage}
                onChange={(next) => {
                  setStage(next);
                  // a chapter it asked for may not be asked for now
                  setFieldErrors((e) => ({ ...e, bookmark: undefined }));
                }}
                required
              />
              {stage === "reading" && (
                <PlaceField
                  mode={trackBy}
                  byVolume={byVolume}
                  onByVolume={setByVolumeChoice}
                  chapter={chapter}
                  onChapter={(next) => {
                    setChapter(next);
                    setFieldErrors((er) => ({ ...er, bookmark: undefined }));
                  }}
                  volume={readVolume}
                  onVolume={setReadVolume}
                  chapterError={fieldErrors.bookmark}
                  optional
                  classes={{ ...styles, field: styles.chapterField }}
                />
              )}
            </div>

            {/* someone coming from the anime: a season fills in their place */}
            {stage === "reading" && chosen && !lightNovel && (
              <WatchedAnime
                seriesName={title.trim()}
                onPick={(place) => {
                  if (place.chapter !== null) setChapter(String(place.chapter));
                  if (place.volume !== null)
                    setReadVolume(String(place.volume));
                  setFieldErrors((e) => ({ ...e, bookmark: undefined }));
                }}
              />
            )}

            {/* stars for something they've read some of; tap again to clear */}
            {stage !== "planned" && (
              <div className={styles.field}>
                <span className={styles.label} id="add-rating">
                  Your rating{" "}
                  <span className={styles.optional}>(optional)</span>
                </span>
                <span className="inline-block w-fit">
                  <StarRating
                    value={rating}
                    onChange={(stars) =>
                      setRating(stars === rating ? 0 : stars)
                    }
                  />
                </span>
              </div>
            )}

            <details
              className={styles.more}
              open={moreOpen}
              onToggle={(e) => {
                const open = e.currentTarget.open;
                setMoreOpen(open);
                localStorage.setItem(MORE_KEY, open ? "1" : "0");
              }}
            >
              <summary className={styles.moreSummary}>
                <span className={styles.moreTitle}>More about it</span>
                <span className={styles.moreSub}>Notes, type, genre</span>
                <span className={styles.moreArrow} aria-hidden>
                  <ChevronDownIcon />
                </span>
              </summary>
              <div className={styles.moreBody}>
                <div className={styles.row}>
                  <FormatField
                    lightNovel={lightNovel}
                    onChange={(value) => {
                      formatTouched.current = true;
                      setLightNovel(value);
                    }}
                  />
                  <div className={styles.field}>
                    <label htmlFor="genre" className={styles.label}>
                      Genre{" "}
                      {genreFromAniList && (
                        <span className={styles.optional}>(from AniList)</span>
                      )}
                    </label>
                    <div className={styles.pick}>
                      <SortMenu
                        box
                        id="genre"
                        menuLabel="Genre"
                        options={GENRE_OPTIONS}
                        sortBy={genre}
                        onSort={(value) => {
                          genreTouched.current = true;
                          setGenre(value);
                          setGenreFromAniList(false);
                        }}
                      />
                    </div>
                  </div>
                </div>
                <div className={styles.field}>
                  <div className={styles.labelRow}>
                    <label htmlFor="description" className={styles.label}>
                      Notes
                    </label>
                    <span className={styles.counter}>
                      {description.length}/{DESC_MAX}
                    </span>
                  </div>
                  <textarea
                    className={styles.textarea}
                    id="description"
                    name="description"
                    placeholder={
                      lightNovel
                        ? "Your thoughts on the novel…"
                        : "Your thoughts on the manga…"
                    }
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={DESC_MAX}
                  />
                </div>
              </div>
            </details>

            {validationError.length != 0 && (
              <ul className={styles.errorList} role="alert">
                {validationError.map((e) => (
                  <li key={e.msg}>{e.msg}</li>
                ))}
              </ul>
            )}

            <div className={styles.addActions}>
              <NavLink
                to="/shelf"
                className="btn btn-ghost"
                viewTransition
                replace
              >
                Cancel
              </NavLink>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                {submitting ? "Adding…" : "Put it on the shelf"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
