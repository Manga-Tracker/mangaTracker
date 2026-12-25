// A series' price page: its cover and facts, box sets or an edition beside
// the title, every English volume as a card with its last known price, and
// the series' other editions. For someone with the series on their shelf it
// marks what's theirs and can list only what isn't. Its parts:
//   useSeriesData.ts     what it asks the server for (three hooks)
//   seriesPageRules.ts   cards, subtitles, pages of the list (pure)
//   SeriesPageParts.tsx  one card of the list, loading and not-found
//   SetsBox (BoxSets), OtherEditions, SeriesCostBox, SeriesFacts
//   AfterAnime/AfterAnimeBar    the way to where the anime leaves off
import ShelfSpines from "./ShelfSpines";
import { bookHolding } from "../../lib/ownedStamps";
import { useRecordedBooks } from "./useRecordedBooks";
import { cheaperEdition, cheaperWords } from "../../lib/finishWays";
import { todayOf } from "../../lib/editionNews";
import GrowOnSight from "../../components/growOnSight/GrowOnSight";
import { inApp } from "../../lib/inApp";
import { useVisitState } from "../../lib/visitState";
import Cover from "../../components/cover/Cover";
import LightNovelBand from "../../components/cover/LightNovelBand";
import { SeriesScoreBadge } from "./SeriesScore";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  NavLink,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import DealsStrip from "../../components/deals/DealsStrip";
import { marginColumn } from "../../components/whatsNew/styles";
import RangePager from "../../components/rangePager/RangePager";
import ToReadButton from "../../components/toRead/ToReadButton";
import { lineFor, otherLines, type EditionLine } from "../../lib/editions";
import {
  countsInRun,
  finishCost,
  lineCost,
  runTotal,
  seriesCost,
  stillToGet,
  usedCopies,
  type SeriesCost,
} from "../../lib/finishCost";
import { useFromShelf } from "../../lib/fromShelf";
import { useNextFor, useShelfOnly } from "../../lib/prefs";
import {
  buyNextOf,
  ownedOf,
  shelfCount,
  rangesText,
} from "../../lib/ownedVolumes";
import {
  formatCents,
  novelParts,
  seriesPath,
  wholeMoney,
} from "../../lib/prices";
import { onSale } from "../../lib/releaseDate";
import { usePageMeta } from "../../lib/seo";
import { useAuth } from "../../store/auth";
import AfterAnimeBar from "../AfterAnime/AfterAnimeBar";
import BackToNew from "./BackToNew";
import { BoxSetSearch } from "./BoxSets";
import HumanCheck from "../../components/humanCheck/HumanCheck";
import SetsBox from "./SetsBox";
import { shownSets } from "./boxSetRules";
import OtherEditions from "./OtherEditions";
import { editionMeta, seriesMeta } from "./pageMeta";
import SeriesCostBox from "./SeriesCostBox";
import SeriesFacts from "./SeriesFacts";
import {
  SeriesNotOpened,
  SeriesPageSkeleton,
  SeriesVolumeCard,
} from "./SeriesPageParts";
import {
  addChecked,
  booksToGet,
  cardsOf,
  editionToGet,
  editionUsed,
  editionWay,
  markOf,
  PAGE_SIZE,
  pricedNow,
  unlistedNumbers,
  volumesOnPage,
  type Checked,
} from "./seriesPageRules";
import { pricesStyles as styles } from "./styles";
import { useBoxSetScan, useSeriesLoad, useShelfMatch } from "./useSeriesData";
import Mascot from "../../components/mascot/Mascot";

// to the top of the list, after its page changes
const scrollToVolumes = () =>
  document
    .getElementById("volumes-title")
    ?.scrollIntoView({ behavior: "smooth", block: "start" });

export default function PriceSeries() {
  const fromShelf = useFromShelf();
  // the route always has a :slug; an edition's own page adds its key
  // (/prices/series/vagabond/vizbig)
  const { slug: routeSlug, edition: pathEdition } = useParams();
  const slug = routeSlug!;
  const [params] = useSearchParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  // the link carries the real name; a bare slug still works as a search
  const name = params.get("name") ?? slug.replace(/-/g, " ");
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // a bare address is held to the series' own names (/prices/series/zz-not-a-series)
  const series = useSeriesLoad(name, !params.get("name"));
  // the series on their shelf, if it is: which volumes are theirs
  const mine = useShelfMatch(name);
  // the edition books they've recorded, for the little shelf and the
  // covers' stamps alike
  const recordedBooks = useRecordedBooks(mine?.id ?? null);
  // which they buy first, the next or their gaps (Settings, Next in line)
  const nextFor = useNextFor();
  // prices hidden: no deals, box sets or costs, and the cards unpriced
  const shelfOnly = useShelfOnly();
  // (no box sets with prices hidden, so none are looked for)
  const scannedSets = useBoxSetScan(
    name,
    series.key,
    Boolean(series.data) && !shelfOnly,
  );

  // which block of volumes is showing; resets when the series changes, and
  // comes back with Back (lib/visitState.ts)
  const [page, setPage] = useVisitState("volumes-block", { name, index: 0 });
  const pageIndex = page.name === name ? page.index : 0;
  // a series with other editions shows them on a tab of their own beside
  // its volumes, so a long run never pushes them out of reach; the tab
  // comes back with Back
  const [seriesTab, setSeriesTab] = useVisitState("series-tab", {
    name,
    tab: "volumes" as "volumes" | "editions",
  });
  // an edition asked for: its tab. On the series page (?edition=, from "See
  // all 12 books" or a search for "berserk deluxe") the top of that tab
  // too; an edition's own page opens at its top, named for it
  const askedEdition = pathEdition ?? params.get("edition");
  useEffect(() => {
    if (!askedEdition) return;
    setSeriesTab({ name, tab: "editions" });
    if (pathEdition) return;
    requestAnimationFrame(() =>
      document
        .getElementById("series-tabs")
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
    // setSeriesTab is a fresh function each render; the asked edition decides
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedEdition, name]);
  // in the app: no pages, one list that grows as its end comes into view;
  // how far it has grown comes back with Back, so the place can too
  const [grown, setGrown] = useVisitState("volumes-grown", {
    key: "",
    count: PAGE_SIZE,
  });
  // "Not on your shelf" on or off, and which of its pages, for this series
  // only: another series starts afresh. ?toget=1 (the details page's Buy it
  // card) opens on it
  const [filter, setFilter] = useVisitState<{
    name: string;
    on: boolean;
    page: number;
  } | null>("not-on-your-shelf", null);
  const filterIsForThisSeries = filter?.name === name;
  const toGetOnly = filterIsForThisSeries
    ? filter.on
    : params.get("toget") === "1";
  const toGetPageIndex = filterIsForThisSeries ? filter.page : 0;
  // the list's height when "Not on your shelf" was turned on: held while
  // it's on, so 2 covers of 45 don't pull the footer up and the page jump
  const grid = useRef<HTMLUListElement>(null);
  const [heldHeight, setHeldHeight] = useState<{
    name: string;
    height: number;
  } | null>(null);
  const setToGetOnly = (on: boolean) => {
    const height = grid.current?.offsetHeight;
    setHeldHeight(on && height ? { name, height } : null);
    setFilter({ name, on, page: 0 });
  };
  const setToGetPageIndex = (index: number) =>
    setFilter({ name, on: toGetOnly, page: index });
  // the series' other editions, once OtherEditions has them
  // prices the stores were asked for from the cost box (useStores.ts): the
  // whole page goes by them, so its totals and the list agree
  const [checked, setChecked] = useState<Checked>({});
  const onChecked = useCallback(
    (found: Checked) => setChecked((before) => addChecked(before, found)),
    [],
  );
  const [editions, setEditions] = useState<{
    name: string;
    lines: EditionLine[];
  }>({ name: "", lines: [] });

  const linesNow = editions.lines.map((line) => ({
    ...line,
    books: pricedNow(line.books, checked),
  }));
  // an edition's own page, once the series' lines are in: the line its
  // address names, by its key exactly, as the site server finds it. Any
  // other word leaves the plain series page
  const linesKnown = editions.name === name;
  const editionPage =
    (pathEdition &&
      linesKnown &&
      linesNow.find((line) => line.key === pathEdition)) ||
    null;

  // no such series: never indexed, as the site server already says. A
  // lookup that failed (offline, "slow down") leaves the server's own tags,
  // so a busy moment never marks a real series as one to drop
  // an edition's own page waiting for its lines says nothing yet, so the
  // tags the site server gave it (its own title and address) stay
  let meta: Parameters<typeof usePageMeta>[0] = null;
  if (!series.loading && !(pathEdition && !linesKnown))
    meta = series.data
      ? editionPage
        ? editionMeta(series.data, editionPage)
        : seriesMeta(series.data)
      : series.missing
        ? { title: "Series not found", noindex: true }
        : null;
  // with prices hidden the tab is named for the series alone, not its prices
  if (shelfOnly && meta?.screen) meta = { ...meta, title: meta.screen };
  usePageMeta(meta);

  if (series.loading) return <SeriesPageSkeleton />;
  if (series.error || !series.data)
    return <SeriesNotOpened error={series.error} onRetry={series.retry} />;
  const retry = series.retry;

  const data = series.data;
  const { info, incomplete } = data;
  const volumes = pricedNow(data.volumes, checked);
  const unlisted = unlistedNumbers(volumes);
  // ranges go by volume number, so gaps in the catalog don't skew them
  const lastNumber = Math.max(
    info?.volumes ?? 0,
    ...volumes.map((v) => v.volume),
  );
  const rangeStart = pageIndex * PAGE_SIZE + 1;
  const rangeEnd = rangeStart + PAGE_SIZE - 1;
  // what goes beside the title: box sets when one is priced, else an edition
  // every line the series has, its own books' too: the box sets go by
  // these, so a book of a line is never taken for a set
  const allLines = editions.name === name ? linesNow : [];
  // and the ones that are another way to own it (lib/editions.ts
  // otherLines): the Editions tab, the cheaper way, the spines
  const editionLines = otherLines(allLines, volumes, askedEdition);
  const boxSets = scannedSets ?? data.boxSets ?? [];
  const hasSets = shownSets(boxSets, allLines.length > 0).length > 0;
  // the one to buy next, by Buy next's own rule (buyNextOf). A preorder
  // isn't next to buy, nor part of what finishing costs
  const next = mine
    ? (buyNextOf(
        mine,
        onSale(volumes).map((v) => v.volume),
        nextFor === "gap",
        Boolean(mine.planned),
      ) ?? undefined)
    : undefined;
  // the series as theirs for the cost box: owned, not just on their To
  // read list (that's still collecting all of it, not finishing it)
  const owner = mine && !mine.planned ? mine : null;
  const toGet = mine ? stillToGet(volumes, mine) : volumes;
  // the volumes every total in the cost box counts, and the count of what's
  // left, and the edition comparison: whole ones out, a vol. 0 prequel
  // included (lib/finishCost.ts countsInRun), so they all cover the same
  const run = onSale(volumes).filter(countsInRun);
  const toGetWhole = onSale(toGet).filter(countsInRun);
  // the little shelf's length: its newest whole volume out (a vol. 0, a
  // .5 extra or a preorder isn't a spine of its own)
  const shelfLength = Math.max(0, ...run.map((v) => v.volume));
  // what the rest costs, at stored prices only (lib/finishCost.ts)
  const finish = owner ? finishCost(toGetWhole, onSale(volumes)) : null;
  // not on their shelf: what collecting all of it costs, to help decide
  const singles = seriesCost(run);
  // on an edition's own page, what its books cost instead (none until its
  // lines are in, so the singles' box never shows first)
  const waitingForLine = Boolean(pathEdition) && !linesKnown;
  // an edition's page shows what its books cost to anyone; the series'
  // own page, all of it to someone who doesn't own it yet
  const cost = waitingForLine
    ? null
    : editionPage
      ? lineCost(editionPage.books)
      : owner
        ? null
        : singles;
  // and the used copies found for those same books, added up. An edition out
  // of print can have those alone
  const used = editionPage
    ? editionUsed(editionPage.books)
    : cost
      ? usedCopies(run)
      : null;
  const usedLeft = owner ? usedCopies(toGetWhole) : null;
  // the singles' totals the box shows, new and used: theirs to finish, or
  // all of it
  const finishNew = finish && {
    cents: finish.exact ? finish.cents : finish.estimateCents,
    exact: finish.exact,
  };
  const boxUsed = owner ? usedLeft : used;
  // and an edition's books, when they're clearly cheaper than those very
  // totals (lib/finishWays.ts)
  const cheaper = editionPage
    ? null
    : cheaperEdition(
        (owner ? toGetWhole : run).map((v) => v.volume),
        onSale(volumes),
        editionLines,
        todayOf(),
        {
          // unrounded: the box rounds an estimate to $10 for show only
          newCents: owner
            ? (finishNew?.cents ?? null)
            : cost && !editionPage
              ? cost.complete
                ? cost.cents
                : cost.estimateCents
              : null,
          usedCents: boxUsed?.estimateCents ?? null,
        },
      );
  const cheaperShown = cheaper && cheaperWords(cheaper);
  const cheaperBooks = cheaper
    ? editionWay(cheaper, owner ? toGetWhole : run)
    : undefined;
  // "Not on your shelf" pages through just those, 30 at a time, in place of
  // the volume ranges, so the controls keep their shape
  // the catalog was slow, but is the list missing anything? Only a gap in
  // the numbers (vol. 4 with no vol. 3) says so: a whole run from 1 to the
  // newest reads as complete, and the page asks again on the next visit
  const wholeNumbers = volumes
    .map((v) => v.volume)
    .filter((n): n is number => n != null && Number.isInteger(n));
  const newestNumber = Math.max(0, ...wholeNumbers);
  const hasHole = new Set(wholeNumbers).size < newestNumber;
  const toGetShown = Boolean(mine) && toGetOnly;
  const toGetPage = Math.min(
    toGetPageIndex,
    Math.max(0, Math.ceil(toGet.length / PAGE_SIZE) - 1),
  );
  const app = inApp();
  const tabbed = editionLines.length > 0;
  // the website's tabs name the lists themselves, so the count of volumes
  // shares the "Not on your shelf" line when there is one
  const folderTabs = tabbed && !app;
  const toGetRow = Boolean(mine && toGet.length < volumes.length);
  const countInRow = folderTabs && toGetRow;
  const volumeCount = volumes.length > 0 && (
    <span className={styles.checked}>
      {volumes.length} {volumes.length === 1 ? "volume" : "volumes"} in English
    </span>
  );
  const onEditions =
    tabbed && seriesTab.name === name && seriesTab.tab === "editions";
  const grownKey = `${name}|${toGetShown}`;
  const grownCount = grown.key === grownKey ? grown.count : PAGE_SIZE;
  const appList = toGetShown ? toGet : volumes;
  let shown = toGetShown
    ? toGet.slice(toGetPage * PAGE_SIZE, (toGetPage + 1) * PAGE_SIZE)
    : volumesOnPage(volumes, pageIndex);
  if (app) shown = appList.slice(0, grownCount);
  const changePage = (index: number) => {
    setPage({ name, index });
    scrollToVolumes();
  };

  // the volume ranges' pager, above the covers and again under them, so a
  // long series' next range is there at either end (website only: the app
  // shows every volume in one list). The same pager twice, so the two agree
  const manyPages = (toGetShown ? toGet.length : lastNumber) > PAGE_SIZE;
  const pagerAt = (where: "top" | "end") =>
    app ? null : toGetShown ? (
      <RangePager
        total={toGet.length}
        pageSize={PAGE_SIZE}
        page={toGetPage}
        onChange={(index) => {
          setToGetPageIndex(index);
          scrollToVolumes();
        }}
        label={`Volumes not on your shelf${where === "end" ? ", end of list" : ""}`}
        // by the volume numbers each page holds, gaps and all
        labelFor={(start, end) =>
          `${toGet[start]?.volume}–${toGet[end]?.volume}`
        }
      />
    ) : (
      <RangePager
        total={lastNumber}
        pageSize={PAGE_SIZE}
        page={pageIndex}
        onChange={changePage}
        label={`Volume ranges${where === "end" ? ", end of list" : ""}`}
        // short, so a phone's row of them isn't cut off mid-word
        labelFor={(start, end) => `${start + 1}–${end + 1}`}
      />
    );

  // a light novel's series is "Overlord Light Novel": shown as Overlord, tagged
  const named = novelParts(info?.name ?? data.name);
  // the add form, with this series in it
  const addPath = `/add?${new URLSearchParams({
    title: named.title,
    ...(named.lightNovel && { format: "novel" }),
  })}`;
  return (
    <div className={`${styles.page} fade-in`}>
      {fromShelf && <BackToNew />}
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <NavLink to={shelfOnly ? "/shelf" : "/"} className="tap" viewTransition>
          {shelfOnly ? "My shelf" : "Price check"}
        </NavLink>
        <span aria-hidden>/</span>
        {editionPage ? (
          <>
            <NavLink
              to={seriesPath(info?.name ?? data.name)}
              className="tap"
              viewTransition
            >
              {named.title}
            </NavLink>
            <span aria-hidden>/</span>
            <span aria-current="page">{editionPage.label}</span>
          </>
        ) : (
          <span aria-current="page">{named.title}</span>
        )}
      </nav>
      {/* the sales strip and the header share one box, so the margin column
          beside them starts level with the strip, or with the header when
          there's no strip (as the price home's frontBand) */}
      <div className={styles.frontBand}>
        {!shelfOnly && <DealsStrip page="series" spot="top" />}

        <header className={styles.seriesHead}>
          {/* the US edition's first volume; AniList's cover is the Japanese one */}
          {(volumes[0]?.coverUrl || info?.coverUrl) && (
            <span className={styles.seriesCoverBox}>
              {/* if the volume's own cover won't load: AniList's, then
                nothing rather than a broken image */}
              <Cover
                className={styles.seriesCover}
                url={volumes[0]?.coverUrl ?? info?.coverUrl}
                fallbackUrl={volumes[0]?.coverUrl ? info?.coverUrl : null}
                sizes="(max-width: 720px) 94px, 178px"
                eager
              />
              {named.lightNovel && <LightNovelBand />}
              {/* its score as stars, hung on the cover's corner */}
              <SeriesScoreBadge
                percent={info?.score}
                overBand={named.lightNovel}
              />
            </span>
          )}
          <div className={styles.seriesCopy}>
            <h1 className={styles.volumeTitle}>
              {named.title}
              {editionPage && (
                <>
                  {" "}
                  <span className="whitespace-nowrap">{editionPage.label}</span>
                </>
              )}
            </h1>
            {info && (
              <SeriesFacts
                info={info}
                completeInEnglish={data.completeInEnglish}
                annUrl={data.annUrl}
              />
            )}
            {/* on their shelf: a little shelf of it, by the edition on show;
              else the To read button */}
            {mine && !mine.planned ? (
              <ShelfSpines
                mangaId={mine.id}
                total={shelfLength}
                withZero={run.some((v) => v.volume === 0)}
                owned={ownedOf(mine)}
                recorded={recordedBooks}
                line={
                  onEditions
                    ? (lineFor(editionLines, askedEdition) ??
                      editionLines[0] ??
                      null)
                    : null
                }
              />
            ) : (
              <ToReadButton
                name={info?.name ?? data.name}
                altNames={info?.altNames}
                cover={info?.coverUrl ?? null}
                genre={info?.genre}
                addPath={addPath}
              />
            )}
          </div>
          {/* beside the title: a whole run in one buy, its box sets (the
            editions are on the Editions tab) */}
          {!shelfOnly && (
            <SetsBox
              sets={boxSets}
              links={data.boxSetLinks ?? []}
              lines={allLines}
            />
          )}
        </header>
        {!shelfOnly && (
          <div className={marginColumn}>
            <DealsStrip page="series" spot="margin" />
          </div>
        )}
      </div>

      {/* Cloudflare's question, if it asks before looking for box sets */}
      <HumanCheck />

      {/* for someone coming from the anime, before what collecting costs */}
      {info && data.hasAnimeAnswer && <AfterAnimeBar seriesName={info.name} />}

      {!shelfOnly &&
        owner &&
        !editionPage &&
        !waitingForLine &&
        toGetWhole.length > 0 && (
          <SeriesCostBox
            cost={null}
            title="Finish your series"
            // what they still need, counted as the little shelf counts it
            left={
              shelfCount(
                ownedOf(owner),
                shelfLength,
                run.some((v) => v.volume === 0),
              ).left
            }
            newTotal={finishNew}
            used={usedLeft}
            isSignedIn={isSignedIn}
            comingSoon={false}
            books={booksToGet(toGetWhole)}
            addPath={addPath}
            onChecked={onChecked}
            cheaper={cheaperShown}
            edition={cheaperBooks}
          />
        )}
      {!shelfOnly && (cost || (editionPage && used)) && (
        <SeriesCostBox
          cost={cost}
          used={used}
          cheaper={cheaperShown}
          edition={cheaperBooks}
          isSignedIn={isSignedIn}
          // another edition's page is another list to buy
          key={editionPage?.key ?? "series"}
          books={
            editionPage ? editionToGet(editionPage.books) : booksToGet(run)
          }
          unlisted={editionPage?.books
            .filter((b) => !b.isbn13)
            .map((b) => `Book ${b.number}`)}
          addPath={addPath}
          onChecked={onChecked}
          comingSoon={!editionPage && onSale(volumes).length < volumes.length}
          {...(editionPage && {
            title: `Collect all ${editionPage.books.length} ${editionPage.label} books`,
            also: singlesLine(singles),
          })}
        />
      )}

      {tabbed && (
        // in the app Android's tabs (index.css .app-tabs); on the website
        // folder tabs, the open one joined to the list under it
        <div
          id="series-tabs"
          className={app ? "app-tabs" : styles.folderTabs}
          role="tablist"
          aria-label="Show"
        >
          {(
            [
              ["volumes", "Volumes"],
              ["editions", "Editions"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={(value === "editions") === onEditions}
              className={app ? undefined : styles.folderTab}
              onClick={() => {
                setSeriesTab({ name, tab: value });
                // the volumes are the series page's: an edition's own
                // address goes back to the series' own
                if (value === "volumes" && pathEdition)
                  navigate(`/prices/series/${slug}${search}`, {
                    replace: true,
                    preventScrollReset: true,
                  });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <section aria-labelledby="volumes-title" hidden={onEditions}>
        {countInRow ? (
          <h2 id="volumes-title" className="sr-only">
            Volumes
          </h2>
        ) : (
          <div
            className={`${styles.sectionHeadRow} ${folderTabs ? "justify-end!" : ""}`}
          >
            {/* on the website with tabs, the Volumes tab names it */}
            <h2
              id="volumes-title"
              className={folderTabs ? "sr-only" : styles.sectionTitle}
            >
              Volumes
            </h2>
            {volumeCount}
          </div>
        )}
        {/* said before the covers, so a gap in the numbers isn't a puzzle */}
        {unlisted.length > 0 && (
          <p className={styles.sectionNote} role="status">
            {unlisted.length === 1 ? "Vol." : "Vols."} {rangesText(unlisted)}{" "}
            {unlisted.length === 1 ? "is" : "are"} missing from our list.
          </p>
        )}
        {/* what's left of their series, and what it costs at stored prices */}
        {toGetRow && (
          // the tour's "what the series costs" step, for one on the shelf
          <div
            className={`${styles.toGetRow} ${countInRow ? "w-full!" : ""}`}
            data-tour="series-cost"
          >
            {mine && toGet.length < volumes.length && (
              <button
                type="button"
                className={styles.toGet}
                aria-pressed={toGetOnly}
                onClick={() => setToGetOnly(!toGetOnly)}
              >
                Not on your shelf ({toGet.length})
              </button>
            )}
            {countInRow && <span className="ml-auto">{volumeCount}</span>}
          </div>
        )}
        {pagerAt("top")}
        {!app && !toGetShown && volumes.length > 0 && shown.length === 0 && (
          <p className={styles.note}>
            The catalog doesn't have volumes {rangeStart}–
            {Math.min(rangeEnd, lastNumber)} in English yet.
            {!shelfOnly && " Search a volume by name or ISBN to price it."}
          </p>
        )}
        {volumes.length ? (
          <>
            <ul
              ref={grid}
              // four to a row in the app (index.css .app-cover-grid)
              className={`${styles.grid} app-cover-grid`}
              style={
                toGetShown && heldHeight?.name === name
                  ? { minHeight: heldHeight.height }
                  : undefined
              }
            >
              {cardsOf(shown).map((card) => {
                const mark = markOf(card, mine, next);
                // a volume of theirs inside one of their books says which:
                // "Yours · Def. 3", not "Yours" as if a single
                const holder =
                  card.length === 1 && mark === "yours"
                    ? bookHolding(card[0]!.volume, recordedBooks)
                    : null;
                return (
                  <SeriesVolumeCard
                    key={card[0]!.volume}
                    card={card}
                    mark={holder ? "in" : mark}
                    markAs={holder ?? undefined}
                    seriesCoverUrl={info?.coverUrl ?? null}
                    seriesName={info?.name ?? data.name}
                    lightNovel={named.lightNovel}
                    pricesHidden={shelfOnly}
                  />
                );
              })}
            </ul>
            {/* the same pager again, so the next range is right here */}
            {manyPages && <div className="mt-6">{pagerAt("end")}</div>}
            {app && grownCount < appList.length && (
              <GrowOnSight
                key={grownCount}
                onSight={() =>
                  setGrown({ key: grownKey, count: grownCount + PAGE_SIZE })
                }
              />
            )}
          </>
        ) : incomplete ? (
          <div className={styles.note} role="alert">
            <p>
              The book catalog is slow to answer right now, so volumes didn't
              load. It usually works on the next try.
            </p>
            <button type="button" className="btn btn-secondary" onClick={retry}>
              Try again
            </button>
          </div>
        ) : (
          // none in English print yet (out digitally, or in Japan only):
          // Kenji in his dashed box, as the app's empty states have him
          // (small Kenji on the left, the words on the right), centred
          <div className="mx-auto mt-2 flex max-w-[560px] items-center gap-4 rounded-[6px] border-[1.5px] border-dashed border-line bg-card/40 px-4 py-4">
            <span className="printed w-[68px] shrink-0" aria-hidden>
              <Mascot mood="curious" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[1.2rem] leading-tight text-ink">
                No English print volumes yet.
              </p>
              <p className="mt-1 text-[0.92rem] text-ink-soft">
                {shelfOnly
                  ? "When one comes out, it shows here."
                  : "When one comes out, it shows here with its prices."}
              </p>
            </div>
          </div>
        )}
        {incomplete && volumes.length > 0 && hasHole && (
          <p className={styles.checked} role="status">
            Some volumes may be missing: the book catalog was slow to answer.{" "}
            <button type="button" className={styles.textBtn} onClick={retry}>
              Try again
            </button>
          </p>
        )}
      </section>
      {!onEditions && !shelfOnly && <DealsStrip page="series" spot="under" />}

      {/* on the Volumes tab it's there, unseen: it fetches the lines the
          tabs and the header box need */}
      <div hidden={tabbed && !onEditions}>
        <OtherEditions
          name={name}
          asked={askedEdition}
          volumes={volumes}
          owned={mine ? ownedOf(mine) : []}
          recorded={recordedBooks}
          onLines={(lines) => setEditions({ name, lines })}
          checked={checked}
          singles={singles}
          seriesCoverUrl={info?.coverUrl ?? null}
        />
      </div>
      {/* no set priced: where to look for one (not for a series with no
          English print yet: there's no English box set to find) */}
      {!shelfOnly &&
        !hasSets &&
        !onEditions &&
        (volumes.length > 0 || incomplete) && (
          <BoxSetSearch links={data.boxSetLinks ?? []} />
        )}
      {!shelfOnly && <DealsStrip page="series" spot="bottom" />}
    </div>
  );
}

// beside an edition's total, what the singles come to, for weighing the
// two: "Singles: about $880 for all 37". Null with too few priced
function singlesLine(singles: SeriesCost | null) {
  const run = runTotal(singles);
  if (!run || !singles) return null;
  const money = run.exact
    ? formatCents(run.cents)
    : `about ${wholeMoney(run.cents)}`;
  return `Singles: ${money} for all ${singles.volumes}`;
}
