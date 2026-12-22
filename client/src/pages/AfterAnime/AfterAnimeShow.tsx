// /after-the-anime/:slug  Where to start a series' manga after its anime.
// Top to bottom: the answer for the latest season with its volume to buy
// beside it (the ticket), what's left to read and what it costs, a table of
// every season (long shows only), a panel per earlier season, and the
// questions the page hasn't answered yet. The seasons come from
// /api/after-anime; the volumes and prices from the same series list the
// price page uses.
import { useShelfOnly } from "../../lib/prefs";
import AnimeBanner from "./AnimeBanner";
import AnswerWords from "./AnswerWords";
import {
  buyVolume,
  type AnimeStop,
  keepNumbers,
  latestAnswer,
  latestStop,
  leftBooks,
  leftLine,
  hasNoEndYet,
  noAnswerLine,
  pageHeading,
  placeAfter,
  seasonAnchor,
  showMeta,
  showQuestions,
  TABLE_FROM_SEASONS,
} from "../../lib/afterAnimeText";
import { useEffect, useState } from "react";
import { NavLink, useParams, useSearchParams } from "react-router";
import Mascot from "../../components/mascot/Mascot";
import {
  AFTER_ANIME_PATH,
  getAfterAnime,
  getBuyOffers,
  type AfterAnime,
  type VolumeOffers,
} from "../../lib/afterAnime";
import { HttpError, signUpPath } from "../../lib/api";
import {
  formatCents,
  seriesCanonicalPath,
  slugify,
  timeAgo,
} from "../../lib/prices";
import type { SeriesVolume } from "../../lib/types";
import { linkRel } from "../Prices/offerLabels";
import { usePageMeta } from "../../lib/seo";
import { faqStyles } from "../Faq/styles";
import { pricesStyles as priceStyles } from "../Prices/styles";
import { useSeriesLoad } from "../Prices/useSeriesData";
import FixForm from "./FixForm";
import LeftList from "./LeftList";
import MoreShows from "./MoreShows";
import ReadOnBar from "./ReadOnBar";
import { bookFor, bookWords, listStateOf, noBook } from "./bookFor";
import SeasonBuy from "./SeasonBuy";
import SeasonNotes from "./SeasonNotes";
import SeasonPanel from "./SeasonPanel";
import { ALL_VOLUMES, ALL_VOLUMES_SHORT } from "./words";
import { useAuth } from "../../store/auth";
import SeasonTable from "./SeasonTable";
import { afterAnimeStyles as styles } from "./styles";

// the seasons of one series. `asked` names the series an answer is for, so
// another series' answer is never shown
function useAfterAnime(name: string) {
  const [state, setState] = useState<{
    asked: string;
    show: AfterAnime | null;
    // "missing": we don't know the series; "failed": it couldn't be asked
    problem: "" | "missing" | "failed";
  }>({ asked: "", show: null, problem: "" });

  useEffect(() => {
    const controller = new AbortController();
    getAfterAnime(name, controller.signal)
      .then((show) => setState({ asked: name, show, problem: "" }))
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        const missing = e instanceof HttpError && e.status === 404;
        setState({
          asked: name,
          show: null,
          problem: missing ? "missing" : "failed",
        });
      });
    return () => controller.abort();
  }, [name]);

  const answered = state.asked === name;
  return {
    loading: !answered,
    show: answered ? state.show : null,
    problem: answered ? state.problem : "",
  };
}

// each wanted volume's saved buy link, once the series' volumes are in.
// Nothing while they load, and nothing if it can't be asked: the buttons
// then open the volume's own page
function useBuyOffers(show: AfterAnime | null, volumes: SeriesVolume[] | null) {
  const isbns =
    show && volumes
      ? show.stops
          .map(buyVolume)
          .filter((volume): volume is number => volume !== null)
          .map((volume) => bookFor(volumes, volume)?.isbn13.trim())
          .filter((isbn): isbn is string => Boolean(isbn))
      : [];
  // the answer brought its seasons' links already: only others are asked
  // for, so most pages never ask at all
  const sent = show?.offers ?? {};
  // one string, so the effect runs again only when the volumes change
  const wanted = [...new Set(isbns)]
    .filter((isbn) => !(isbn in sent))
    .sort()
    .join(",");
  // by ISBN, so links found for the answer's books still count once the
  // series' own list is in: a box never loses its price and redraws
  const [offers, setOffers] = useState<Record<string, VolumeOffers>>({});
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    getBuyOffers(wanted.split(","), controller.signal)
      .then((found) => setOffers((had) => ({ ...had, ...found })))
      .catch(() => {
        // no buy links: every button opens its volume's page
      });
    return () => controller.abort();
  }, [wanted]);
  return { ...sent, ...offers };
}

// the answer's own books (every volume out, with its ISBN), drawn at once
// as the series' volumes until its own list is in: the same cover and the
// same price, so nothing changes when it arrives. A series whose list takes
// the server a while to build no longer holds the page's answer up
function booksFromAnswer(show: AfterAnime | null): SeriesVolume[] {
  if (!show) return [];
  return show.books.map((book) => ({
    isbn13: book.isbn13,
    title: `${show.name}, Vol. ${book.volume}`,
    volume: book.volume,
    coverUrl: `/api/prices/cover/${book.isbn13}`,
    knownPriceCents: book.cents,
  }));
}

export default function AfterAnimeShow() {
  const shelfOnly = useShelfOnly();
  // the way to every volume: with their prices, unless in shelf-only mode
  const allVolumes = shelfOnly ? ALL_VOLUMES_SHORT : ALL_VOLUMES;
  // the route always has a :slug
  const slug = useParams().slug!;
  const [params] = useSearchParams();
  // the link carries the real name; a bare slug still finds a series we know
  const asked = params.get("name") ?? slug.replace(/-/g, " ");
  const { loading, show, problem } = useAfterAnime(asked);
  // its English volumes and their prices: asked for at once, beside the
  // answer, by the name in the address. Asked again by the answer's name
  // only when that turns out to be another series
  const early = useSeriesLoad(asked);
  const earlyFits = Boolean(
    show && early.data && slugify(early.data.name) === slugify(show.name),
  );
  const late = useSeriesLoad(
    show && !early.loading && !earlyFits ? show.name : "",
  );
  const series = !show || earlyFits || early.loading ? early : late;
  // how far its list can be trusted: a list that failed or came back short
  // never says a volume isn't out in English (bookFor.ts)
  const list = listStateOf(!show || series.loading, series.data);
  const volumes =
    list === "loading" || list === "failed" ? null : series.data!.volumes;
  // none of it in English print yet: no page of volumes and prices to send
  // anyone to, so the ways there are left out and the answer says so. Only
  // when the series truly answered, whole: a load that failed, or a catalog
  // too slow to list every book, leaves the list empty too, and says nothing
  const noEnglish = list === "whole" && volumes!.length === 0;
  // until then, a season's box is drawn from the answer's own books, when
  // they have its volume: one that isn't there may not be out in English,
  // which only the series' list can say
  const fromAnswer = booksFromAnswer(show);
  const volumesFor = (stop: AnimeStop) => {
    if (volumes) return volumes;
    const toBuy = buyVolume(stop);
    return toBuy !== null && fromAnswer.some((b) => b.volume === toBuy)
      ? fromAnswer
      : null;
  };

  const offers = useBuyOffers(show, volumes ?? fromAnswer);

  usePageMeta(showMeta(show, problem === "missing", location.origin));

  const name = show?.name ?? asked;
  // the season most people have just finished comes first
  const latest = show ? latestStop(show.stops) : undefined;
  // its answer, naming the book to buy once the English list is in: "Buy
  // Book 7 (vols. 13–14)" for a series sold only as books of two
  const answer =
    latest &&
    latestAnswer(
      latest,
      volumes ? (n) => bookWords(bookFor(volumes, n), n) : undefined,
      shelfOnly,
    );
  const newestFirst = show ? [...show.stops].reverse() : [];
  // every season but the latest, which is the page's own opening. With the
  // table of every season, an earlier season is only shown for its book or
  // its notes: one with neither is in the table already. Held back until
  // the list says which have a book
  const withTable = (show?.stops.length ?? 0) >= TABLE_FROM_SEASONS;
  const hasBook = (stop: AnimeStop) => {
    const books = volumesFor(stop);
    const toBuy = buyVolume(stop);
    return Boolean(books && toBuy !== null && bookFor(books, toBuy));
  };
  const earlier = newestFirst
    .filter((stop) => stop !== latest)
    .filter(
      (stop) =>
        !withTable ||
        (list !== "loading" &&
          (Boolean(stop.note) || stop.corrected || hasBook(stop))),
    );
  // what's left after the latest season, and what it costs (saved prices)
  const left =
    show && latest
      ? leftLine(
          latest,
          show.manga,
          show.books ?? [],
          shelfOnly ? null : formatCents,
        )
      : "";
  const leftRows = show && latest ? leftBooks(latest, show.books ?? []) : [];
  // the add form, with the series and where the season leaves them filled
  // in: the last chapter it covered, the last volume it covered all of
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const place = latest ? placeAfter(latest) : null;
  const trackPath = `/add?${new URLSearchParams({
    title: name,
    ...(place?.chapter ? { chapter: String(place.chapter) } : {}),
    ...(place?.volume ? { readVolume: String(place.volume) } : {}),
  })}`;
  // several volumes in one buy, when a store has a box set priced (cheapest
  // first). Not eBay's: a single volume listed there as a "set" gave Bleach a
  // box set for $15
  const boxSet = series.data?.boxSets?.find((set) => !/ebay/i.test(set.store));
  // the whole run in one buy: under the way to all the volumes
  // (shelf-only mode: nothing to buy)
  const boxSetLine = show && boxSet?.url && !shelfOnly && (
    <p className={styles.boxSet}>
      Buying several? A {show.name} box set is{" "}
      <strong>{formatCents(boxSet.priceCents)}</strong> at{" "}
      <a href={boxSet.url} target="_blank" rel={linkRel(boxSet)}>
        {boxSet.store}
      </a>
      .
    </p>
  );
  // the questions the page hasn't already answered above
  const questions = show
    ? showQuestions(show).filter((question) => question.shown)
    : [];
  const hasAnswer = !show || show.stops.length > 0;
  // the ticket has no book and leads to every volume itself (SeasonBuy)
  const ticketWhy = latest ? noBook(latest, volumes, list) : null;
  const ticketLinksAll = Boolean(ticketWhy);
  const anAffiliateLink =
    !shelfOnly &&
    (Object.values(offers).some(
      (offer) => offer.new?.affiliate || offer.used?.affiliate,
    ) ||
      Boolean(boxSet?.affiliate));
  return (
    <div className={`${styles.page} fade-in`}>
      <nav className={priceStyles.crumbs} aria-label="Breadcrumb">
        <NavLink to={AFTER_ANIME_PATH} className="tap" viewTransition>
          After the anime
        </NavLink>
        <span aria-hidden>/</span>
        <span aria-current="page">{name}</span>
      </nav>

      <header className={styles.head}>
        {/* keyed: a picture that failed on one show is tried on the next.
            Its room is kept while the answer loads, so the title doesn't
            move down when it arrives */}
        <AnimeBanner
          key={show?.anime?.banner ?? ""}
          url={show?.anime?.banner}
          waiting={loading}
        />
        {/* the series inked in, then what the page is for; read out as
            one line (pageHeading) */}
        <h1 className={styles.title} aria-label={pageHeading(name, hasAnswer)}>
          <span className={styles.named}>{name}</span>
          <span>
            {hasAnswer ? "Where to start the manga" : "No answer yet"}
          </span>
        </h1>
        {answer && (
          // the question on its own line, the answer under it
          <p className={styles.lead}>
            <span className={styles.leadAsked}>{answer.asked}</span>{" "}
            <span className="block">
              <AnswerWords text={keepNumbers(answer.lead)} />
            </span>
          </p>
        )}
        {/* the answer to buy, beside the words on a laptop and right under
            the answer on a phone: the price and the button are in the
            first screen either way */}
        {show && latest && (
          <div className={styles.ticket} id={seasonAnchor(latest)}>
            {/* none in English print: the answer's own box when it has a
                volume to name, else Kenji */}
            {noEnglish && (!ticketWhy || ticketWhy === "coversAll") ? (
              // Kenji beside the words, as the series page has him
              <div className="flex items-center gap-4">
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
                      : "When one comes out, its price shows here."}
                  </p>
                </div>
              </div>
            ) : (
              <SeasonBuy
                stop={latest}
                seriesName={show.name}
                volumes={volumesFor(latest)}
                offers={offers}
                seriesCoverUrl={show.coverUrl}
                list={list}
                noEnglish={noEnglish}
                lead
              />
            )}
          </div>
        )}
        {show && latest && answer && (
          <div className={styles.headRest}>
            <p className={styles.sub}>{keepNumbers(answer.detail)}</p>
            <SeasonNotes stop={latest} />
            {!latest.coversAll && (
              <p className={styles.track}>
                Going to read it?{" "}
                <NavLink
                  to={isSignedIn === false ? signUpPath(trackPath) : trackPath}
                  className={styles.link}
                  // a sign-up page per show is nothing for a search engine
                  rel="nofollow"
                  viewTransition
                >
                  Keep your place from where the anime stops
                </NavLink>
              </p>
            )}
          </div>
        )}
      </header>

      {loading && (
        <div className={styles.seasons} aria-busy="true" aria-label="Loading">
          <div className={`skeleton h-56`} />
          <div className={`skeleton h-56`} />
        </div>
      )}

      {problem !== "" && (
        <div className={priceStyles.empty} role="alert">
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood={problem === "missing" ? "confused" : "panic"} />
          </span>
          <p className={priceStyles.emptyTitle}>
            {problem === "missing"
              ? "We don't know that series."
              : "That didn't load."}
          </p>
          <p>
            {problem === "missing"
              ? "Check the spelling, or look it up by name."
              : "Try again in a moment."}
          </p>
          <div className={priceStyles.emptyActions}>
            <NavLink to={AFTER_ANIME_PATH} className="btn" viewTransition>
              Search shows
            </NavLink>
          </div>
        </div>
      )}

      {show && show.stops.length === 0 && (
        <section className={styles.season}>
          <div className={styles.seasonWords}>
            <p className={styles.end}>{noAnswerLine(show.name, show.anime)}</p>
            {noEnglish ? null : (
              <NavLink
                to={seriesCanonicalPath(show.name)}
                className={styles.link}
                viewTransition
              >
                {allVolumes}
              </NavLink>
            )}
          </div>
          {/* opened ready to fill in, unless the anime hasn't ended: then
              there's nothing to tell us yet, and it stays a closed link */}
          <FixForm
            seriesName={show.name}
            seasons={[]}
            open={!hasNoEndYet(show.anime)}
          />
        </section>
      )}

      {show && show.stops.length > 0 && (
        <>
          {left ? (
            <section className={styles.left} aria-labelledby="left-title">
              <div>
                <h2 id="left-title" className={styles.leftTitle}>
                  What's left to read
                </h2>
                <p className={styles.leftText}>{left}</p>
              </div>
              <LeftList rows={leftRows} volumes={volumes} />
              {/* the way to all of them, with the box set beside it */}
              {(!noEnglish || boxSetLine) && (
                <div className={styles.leftFoot}>
                  {noEnglish ? null : (
                    <NavLink
                      to={seriesCanonicalPath(show.name)}
                      className="btn btn-primary shrink-0"
                      viewTransition
                    >
                      {allVolumes}
                    </NavLink>
                  )}
                  {boxSetLine}
                </div>
              )}
            </section>
          ) : (
            boxSetLine
          )}
          {withTable && (
            <SeasonTable
              stops={newestFirst}
              seriesName={show.name}
              volumes={volumes}
              anchors={
                new Set(
                  [...(latest ? [latest] : []), ...earlier].map(seasonAnchor),
                )
              }
            />
          )}
          {earlier.length > 0 && (
            <>
              <h2 className={`${priceStyles.sectionTitle} ${styles.earlier}`}>
                Earlier seasons
              </h2>
              <div className={styles.seasons}>
                {earlier.map((stop) => (
                  <SeasonPanel
                    key={stop.label}
                    stop={stop}
                    seriesName={show.name}
                    volumes={volumesFor(stop)}
                    offers={offers}
                    seriesCoverUrl={show.coverUrl}
                    noEnglish={noEnglish}
                    list={list}
                  />
                ))}
              </div>
            </>
          )}
          {/* one way to say an answer is wrong, for every season, then the
              ways on */}
          <div className={styles.foot}>
            <FixForm
              seriesName={show.name}
              seasons={newestFirst.map((stop) => stop.label)}
              className={styles.footFix}
            />
            <div className={styles.more}>
              {/* said once: not when the strip above has it, or the ticket
                already leads there (no book to point at) */}
              {!left && !noEnglish && !ticketLinksAll && (
                <NavLink
                  to={seriesCanonicalPath(show.name)}
                  className="btn"
                  viewTransition
                >
                  {allVolumes}
                </NavLink>
              )}
              <NavLink to={AFTER_ANIME_PATH} className="btn" viewTransition>
                Look up another show
              </NavLink>
            </div>
          </div>
          {/* only what the page hasn't said above; the rest of the questions
              are in its markup for search engines (showJsonLd) */}
          {questions.length > 0 && (
            <section aria-labelledby="questions-title">
              <h2 id="questions-title" className={priceStyles.sectionTitle}>
                Questions
              </h2>
              {/* rows that open, as on the FAQ page */}
              <div className={faqStyles.list}>
                {questions.map(({ q, shown, a, list }) => (
                  <details key={q} className={faqStyles.item}>
                    <summary className={faqStyles.question}>
                      {shown}
                      <span className={faqStyles.mark} aria-hidden />
                    </summary>
                    <div className={faqStyles.answer}>
                      <p>{keepNumbers(a)}</p>
                      {/* a long show's earlier seasons, a line each */}
                      {list && list.length > 0 && (
                        <ul className={styles.answerList}>
                          {list.map((line) => (
                            <li key={line}>{keepNumbers(line)}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}
          <MoreShows notThis={show.slug} />
          {latest && !latest.coversAll && (
            <ReadOnBar
              seriesName={name}
              nextChapter={latest.nextChapter}
              trackPath={trackPath}
            />
          )}
          <ul className={styles.credit}>
            <li>
              {show.sourceUrl ? (
                <>
                  Source:{" "}
                  <a href={show.sourceUrl} target="_blank" rel="noreferrer">
                    MangaUpdates
                  </a>
                  {show.checkedAt && `, checked ${timeAgo(show.checkedAt)}`}.
                </>
              ) : (
                "Source: sent in by a reader, and checked."
              )}
            </li>
            <li>
              Volume numbers follow the Japanese edition. English volumes almost
              always match.
            </li>
            {anAffiliateLink && (
              <li>
                Some store links are affiliate links. They cost you nothing and
                keep Manga Tracker running.
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}
