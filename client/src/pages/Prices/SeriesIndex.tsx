import {
  CHEAP_SERIES_LINK,
  CHEAP_SERIES_PATH,
} from "../../lib/content/cheapSeries";
import { SortMenu } from "../Home/ShelfBar";
import type { SeriesIndexEntry } from "../../lib/types";
import { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, useSearchParams } from "react-router";
import {
  getSeriesIndex,
  keptSeriesIndex,
  seriesCanonicalPath,
} from "../../lib/prices";
import { offersBudgets } from "../../lib/cheapSeries";
import { useShelfOnly } from "../../lib/prefs";
import { usePageMeta } from "../../lib/seo";
import SeriesCard from "./SeriesCard";
import Mascot from "../../components/mascot/Mascot";
import SlowLoadQuote from "../../components/slowLoadQuote/SlowLoadQuote";
import RangePager from "../../components/rangePager/RangePager";
import { pricesStyles as styles } from "./styles";

const PAGE_SIZE = 24;

// the letter a series files under: "The Apothecary Diaries" under A, and
// anything not starting with a letter under #
const letterOf = (name: string) => {
  const first =
    name
      .replace(/^the\s+/i, "")
      .trim()[0]
      ?.toUpperCase() ?? "#";
  return /[A-Z]/.test(first) ? first : "#";
};
const sortName = (name: string) => name.replace(/^the\s+/i, "").toLowerCase();

// the ways to order the list; the first is the one with no ?sort= in the URL
const SORTS = [
  ["popular", "Popular"],
  ["rated", "Top rated"],
  ["az", "A to Z"],
] as const;
type Sort = (typeof SORTS)[number][0];

// most read first; AniList ranks only its most read, the rest go by score
const byPopularity = (a: SeriesIndexEntry, b: SeriesIndexEntry) =>
  (a.popularityRank ?? Infinity) - (b.popularityRank ?? Infinity) ||
  (b.score ?? 0) - (a.score ?? 0);
// highest score first. A score from only a few raters can look better than
// it is, so those come after the rest; a series with no score goes last
const scoreGroup = (s: SeriesIndexEntry) =>
  s.score == null ? 2 : s.fewRaters ? 1 : 0;
const byScore = (a: SeriesIndexEntry, b: SeriesIndexEntry) =>
  scoreGroup(a) - scoreGroup(b) ||
  (b.score ?? 0) - (a.score ?? 0) ||
  byPopularity(a, b);
const byName = (a: SeriesIndexEntry, b: SeriesIndexEntry) =>
  sortName(a.name).localeCompare(sortName(b.name));
const ORDER: Record<Sort, typeof byName> = {
  popular: byPopularity,
  rated: byScore,
  az: byName,
};

// every series we know volumes for, by popularity, score or A to Z, with a genre
// filter. The choices live in the URL so a filtered list can be shared
export default function SeriesIndex() {
  const [params, setParams] = useSearchParams();
  const shelfOnly = useShelfOnly();
  const sort: Sort =
    SORTS.find(([value]) => value === params.get("sort"))?.[0] ?? "popular";
  const genre = params.get("genre") ?? "";
  const [state, setState] = useState<{
    series: SeriesIndexEntry[] | null;
    error: boolean;
    // the list from a moment ago, if there is one: Back to this page opens
    // where they left it (lib/prices.ts keptSeriesIndex)
  }>(() => ({ series: keptSeriesIndex(), error: false }));

  useEffect(() => {
    const controller = new AbortController();
    getSeriesIndex(controller.signal)
      .then((series) => setState({ series, error: false }))
      .catch((e) => {
        if (e.name !== "AbortError") setState({ series: [], error: true });
      });
    return () => controller.abort();
  }, []);

  const all = state.series;
  const genres = useMemo(
    () => [...new Set((all ?? []).flatMap((s) => s.genres))].sort(),
    [all],
  );
  const shown = useMemo(() => {
    const list = (all ?? []).filter((s) => !genre || s.genres.includes(genre));
    return list.sort(ORDER[sort]);
  }, [all, sort, genre]);

  // each page of the full list is its own page to search engines (its own
  // address and title), so the series on it get found
  const pageNumber = Math.max(Math.floor(Number(params.get("page")) || 1), 1);
  const ofPage = pageNumber > 1 ? ` (page ${pageNumber})` : "";
  usePageMeta({
    title: `${genre ? `${genre} manga series` : "All manga series"}${ofPage}`,
    description: `Browse ${all?.length || "every"} manga series and compare what US stores charge for each volume${genre ? `, filtered to ${genre}` : ""}.`,
    path: pageNumber > 1 ? `/series?page=${pageNumber}` : "/series",
    // a filtered list is the same page; only the full list gets indexed
    noindex: Boolean(genre || params.get("sort")),
    jsonLd: all?.length
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "Manga series",
          numberOfItems: shown.length,
          itemListElement: shown.slice(0, 200).map((s, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: s.name,
            url: new URL(seriesCanonicalPath(s.name), location.origin).href,
          })),
        }
      : undefined,
  });

  // a new sort or genre starts again from the first page
  const setChoice = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    // the page stays where it is (the router would put it back at the top):
    // a new page scrolls where goToPage says, if anywhere
    setParams(next, { replace: true, preventScrollReset: true });
  };

  // 24 at a time, the page in the URL so it can be shared
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page =
    Math.min(Math.max(Number(params.get("page")) || 1, 1), pages) - 1;
  const pageItems = shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const scrollTo = useRef<string | null>(null);
  // (null: stay put, as a page picked on the top pager is already in view)
  const goToPage = (index: number, then: string | null = "series-list") => {
    scrollTo.current = then;
    setChoice("page", index ? String(index + 1) : "");
  };
  // once the new page has drawn: to a letter on it, or to the top of the list
  useEffect(() => {
    if (!scrollTo.current) return;
    document
      .getElementById(scrollTo.current)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
    scrollTo.current = null;
  }, [page, sort]);
  // above the list and under it: a long list is changed page from either
  // end. Each its own name, so a screen reader tells the two apart
  const pager = (where: "top" | "bottom") => (
    <RangePager
      total={shown.length}
      pageSize={PAGE_SIZE}
      page={page}
      // the top one is where the list starts: the page changes under it,
      // nothing moves. From the bottom one, back up to the top of the list
      onChange={(index) =>
        goToPage(index, where === "top" ? null : "series-list")
      }
      // real links, so search engines reach every series, not just page 1's
      hrefFor={(index) => {
        const next = new URLSearchParams(params);
        if (index) next.set("page", String(index + 1));
        else next.delete("page");
        const query = next.toString();
        return query ? `/series?${query}` : "/series";
      }}
      label={where === "top" ? "Series pages" : "Series pages, end of list"}
      labelFor={(start, end) =>
        sort === "az"
          ? `${letterOf(shown[start]!.name)}–${letterOf(shown[Math.min(end, shown.length - 1)]!.name)}`
          : `${start + 1}–${Math.min(end + 1, shown.length)}`
      }
    />
  );

  // A to Z: grouped under letter headings, with a bar to jump between them
  const groups = useMemo(() => {
    if (sort !== "az") return null;
    const map = new Map<string, SeriesIndexEntry[]>();
    for (const s of pageItems) {
      const l = letterOf(s.name);
      if (!map.has(l)) map.set(l, []);
      map.get(l)!.push(s);
    }
    return [...map];
  }, [pageItems, sort]);
  // every letter, wherever it is: tapping one opens its page
  const letters = useMemo(() => {
    if (sort !== "az") return [];
    const first = new Map<string, number>();
    shown.forEach((s, i) => {
      const l = letterOf(s.name);
      if (!first.has(l)) first.set(l, i);
    });
    return [...first];
  }, [shown, sort]);

  return (
    <div className={`${styles.page} fade-in`}>
      <header className={styles.indexHead}>
        <h1 className={styles.title}>All series</h1>
        <p className={styles.sub}>
          Every series we have volumes for
          {all?.length ? ` (${all.length})` : ""}.
          {/* (prices hidden: no stores to compare) */}
          {!shelfOnly && " Pick one to compare its volumes across US stores."}
        </p>
        {/* the omnibus and deluxe lines, which volumes each book holds */}
        <div className="flex flex-wrap gap-x-6 gap-y-3 [&>a]:mt-0">
          <NavLink
            to="/editions"
            className={styles.editionsMore}
            viewTransition
          >
            Omnibus and deluxe editions →
          </NavLink>
          {offersBudgets() && !shelfOnly && (
            <NavLink
              to={CHEAP_SERIES_PATH}
              className={styles.editionsMore}
              viewTransition
            >
              {CHEAP_SERIES_LINK} →
            </NavLink>
          )}
        </div>

        <div className={styles.indexControls}>
          <div className={styles.segmented} role="group" aria-label="Sort">
            {SORTS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={sort === value}
                onClick={() =>
                  setChoice("sort", value === "popular" ? "" : value)
                }
              >
                {label}
              </button>
            ))}
          </div>
          {genres.length > 0 && (
            <div className={styles.genrePick}>
              <label htmlFor="index-genre">Genre</label>
              <SortMenu
                box
                id="index-genre"
                menuLabel="Genre"
                options={[
                  { value: "", label: "All genres" },
                  ...genres.map((g) => ({ value: g, label: g })),
                ]}
                sortBy={genre}
                onSort={(value) => setChoice("genre", value)}
              />
            </div>
          )}
        </div>
      </header>

      {all === null ? (
        <div className={styles.grid} aria-busy="true" aria-label="Loading">
          <SlowLoadQuote />
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className={`skeleton ${styles.cardSkeleton}`} />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className={styles.empty} role={state.error ? "alert" : undefined}>
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood="confused" />
          </span>
          <p className={styles.emptyTitle}>
            {state.error
              ? "The list didn't load."
              : "Nothing in that genre yet."}
          </p>
          <p>
            {state.error
              ? "Try again in a moment, or search for a series directly."
              : "Series show up here once someone looks them up."}
          </p>
          <NavLink to="/" className="btn btn-secondary" viewTransition>
            Search for a series
          </NavLink>
        </div>
      ) : groups ? (
        <>
          <nav className={styles.letterBar} aria-label="Jump to letter">
            {letters.map(([letter, index]) => (
              <a
                key={letter}
                href={`#letter-${letter}`}
                onClick={(e) => {
                  e.preventDefault();
                  goToPage(Math.floor(index / PAGE_SIZE), `letter-${letter}`);
                }}
              >
                {letter}
              </a>
            ))}
          </nav>
          {/* where a new page scrolls to, holding the top pager (an empty
              anchor of its own would add a second gap above it) */}
          <div id="series-list" className="scroll-mt-4">
            {pager("top")}
          </div>
          {groups.map(([letter, list]) => (
            <section
              key={letter}
              id={`letter-${letter}`}
              className={styles.letterGroup}
              aria-labelledby={`letter-${letter}-title`}
            >
              <h2 id={`letter-${letter}-title`} className={styles.sectionTitle}>
                {letter}
              </h2>
              <ul className={styles.grid}>
                {list.map((s) => (
                  <li key={s.name}>
                    <SeriesCard
                      canonical
                      series={{
                        name: s.name,
                        coverUrl: s.coverUrl,
                        score: s.score,
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {pager("bottom")}
        </>
      ) : (
        <>
          {/* where a new page scrolls to, holding the top pager (an empty
              anchor of its own would add a second gap above it) */}
          <div id="series-list" className="scroll-mt-4">
            {pager("top")}
          </div>
          <ul className={styles.grid}>
            {pageItems.map((s) => (
              <li key={s.name}>
                <SeriesCard
                  canonical
                  series={{
                    name: s.name,
                    coverUrl: s.coverUrl,
                    score: s.score,
                  }}
                />
              </li>
            ))}
          </ul>
          {pager("bottom")}
        </>
      )}
    </div>
  );
}
