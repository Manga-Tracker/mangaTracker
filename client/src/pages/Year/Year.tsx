// Your year in manga: the year added up from the shelf's history (server
// history/yearOf.ts) as a page of manga panels that scrolls, the same
// cards as the app's (MangaTrackerNative app/year.tsx):
//
//   What kind of reader are you?  their title on a collector's card
//   the pile of spines             the volumes that joined the shelf
//   Your biggest haul              the day the most joined
//   Not one volume missing         series they own every volume of
//   The heavyweights               the big books, in a display case
//   Milestone                      the round number their shelf passed
//   Most read                      chapters (or a novel's volumes) read
//   Your busiest month             the month the most joined
//   How your year started          the first book, the longest streak
//   Your shelf                     as it stands, and how tall
//   Post your year                 the cover to share, or the whole page
//
// A card with nothing worth showing is left out; a year with nothing yet
// says how it fills in. Titles shout in stamps, the quiet lines are
// narration boxes, Kenji only jokes.
import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router";
import SeriesPicture from "../../components/cover/SeriesPicture";
import Mascot from "../../components/mascot/Mascot";
import { getJson } from "../../lib/api";
import { getAccount, saveAccount } from "../../lib/account";
import { orOffline } from "../../lib/offline";
import { usePrivatePage } from "../../lib/seo";
import {
  counted,
  dayText,
  emptyYear,
  heavyweightsCount,
  monthName,
  paceText,
  readPace,
  shelfHeight,
  type YearInManga,
  yearSeason,
} from "../../lib/year";
import {
  BookCover,
  Card,
  FullRun,
  Narration,
  Pile,
  Showcase,
  Stamp,
  Stat,
  Sticker,
  Strip,
} from "./yearParts";
import { stripOf } from "./yearData";
import ShareYear from "./ShareYear";
import { yearStyles as styles } from "./styles";

// their year's page on their shared shelf's link
const yearLink = (shareCode: string, year: number) =>
  `${location.origin}/u/${encodeURIComponent(shareCode)}/year/${year}`;

// a fresh page for each year: one year's error or cards never carry over
// to the next
export default function Year() {
  const params = useParams();
  return <YearPage key={params.year ?? ""} />;
}

function YearPage() {
  const params = useParams();
  const [year, setYear] = useState<YearInManga | null>(null);
  const [failed, setFailed] = useState("");
  // Try again, pressed: asks once more
  const [tries, setTries] = useState(0);
  // their shared shelf's link, the year's page on it (null: not shared)
  const [shareCode, setShareCode] = useState<string | null>(null);
  usePrivatePage("Your year in manga");

  // out of season (lib/year.ts yearSeason): not shown, whatever the link
  const season = yearSeason();

  useEffect(() => {
    if (season === null) return;
    const which = params.year ?? String(season);
    getJson<YearInManga>(`/api/history/year?year=${encodeURIComponent(which)}`)
      .then(setYear)
      .catch(() => setFailed(orOffline("Your year didn't load.")));
    getAccount()
      .then((a) => setShareCode(a.shareEnabled ? a.shareCode : null))
      .catch(() => {});
  }, [params.year, season, tries]);

  if (season === null)
    return (
      <p className={`${styles.page} py-16 text-ink-soft`}>
        Your year in manga comes back on Nov 25.{" "}
        <NavLink to="/" className="underline underline-offset-3" viewTransition>
          Back to your shelf
        </NavLink>
      </p>
    );
  if (failed)
    return (
      <div
        className={`${styles.page} flex flex-col items-start gap-4 py-16`}
        role="alert"
      >
        <p className="text-accent">{failed}</p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setFailed("");
            setTries((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!year) return <div className="min-h-[70dvh]" aria-busy />;
  return (
    <article className={`${styles.page} fade-in`}>
      <YearCards
        year={year}
        share
        link={shareCode ? yearLink(shareCode, year.year) : null}
        // asked first in the share sheet: their shelf (and year) go public
        onShareOn={async () => {
          const account = await saveAccount({ shareEnabled: true });
          setShareCode(account.shareCode);
          return account.shareCode
            ? yearLink(account.shareCode, year.year)
            : null;
        }}
      />
    </article>
  );
}

// The cards, for their own year and a shared one. `share`: their own, with
// the share card at the end. `whose`: "Your", or a shared year's "Kenji's"
export function YearCards({
  year,
  share = false,
  link = null,
  onShareOn,
  whose = "Your",
}: {
  year: YearInManga;
  share?: boolean;
  // their shared year page's address (null: their shelf isn't shared)
  link?: string | null;
  // turns their shelf sharing on; the link, once it's shared
  onShareOn?: () => Promise<string | null>;
  whose?: string;
}) {
  const c = year.collector;
  const own = whose === "Your";
  // "your shelf", "Kenji's shelf"
  const whoseShelf = own ? "your" : whose;
  // each card takes the next ink, whichever are shown
  let ink = 0;
  const next = () => ink++;
  const height = shelfHeight(year.shelf.volumes, year.shelf.novelVolumes);
  const pace = paceText(year.volumesAdded, year.year);
  // a light novel reader counts volumes; reading shows only when it's worth
  // showing
  const byVolumes = year.chaptersRead === 0 && year.volumesRead > 0;
  const readCount = byVolumes ? year.volumesRead : year.chaptersRead;
  const read = byVolumes ? readCount >= 5 : readCount >= 50;
  const perDay = byVolumes ? null : readPace(readCount, year.year);
  const art = year.title.art?.length
    ? year.title.art
    : year.topSeries.map((t) => ({ name: t.name, image: t.image }));
  const editionBooks = c?.editions.reduce((n, e) => n + e.books, 0) ?? 0;
  const heavy = c ? heavyweightsCount(c.editions) : null;
  const first = c?.firstVolume;

  return (
    <div className={styles.grid}>
      {emptyYear(year) ? (
        <Card ink={next()} wide>
          {own ? (
            <>
              <h2 className={styles.cardHeading}>It fills in as you go</h2>
              <ul className={`${styles.small} list-disc pl-5`}>
                <li>Tick the volumes you buy.</li>
                <li>Move your place as you read.</li>
                <li>Mark a series finished.</li>
              </ul>
              {share && (
                <NavLink to="/shelf" className="btn btn-primary self-start">
                  To your shelf
                </NavLink>
              )}
            </>
          ) : (
            // someone else's: their year has only just begun
            <h2 className={styles.cardHeading}>Their year is just beginning</h2>
          )}
        </Card>
      ) : (
        <>
          {/* who the year says they are: a collector's card */}
          <Card ink={next()} wide>
            <h1 className={styles.cardHeading}>
              What kind of reader {own ? "are you" : "are they"}?
            </h1>
            <div className={styles.tradingCard}>
              <p className={styles.tradingName}>
                <span className={styles.tradingTitle}>{year.title.name}</span>
                <span className={styles.tradingYear}>{year.year}</span>
              </p>
              {art.length > 0 ? (
                <div className={styles.tradingArt} aria-hidden>
                  {art.slice(0, 3).map((a) => (
                    <span key={a.name} className={styles.tradingCover}>
                      <SeriesPicture
                        name={a.name}
                        url={a.image}
                        sizes="140px"
                      />
                    </span>
                  ))}
                </div>
              ) : (
                // a shelf with nothing on it yet: Kenji, reading, in the
                // picture's place
                <div className={styles.tradingArt} aria-hidden>
                  <span className="block w-[7rem]">
                    <Mascot mood="reading" />
                  </span>
                </div>
              )}
              <p className={styles.tradingLine}>“{year.title.line}”</p>
            </div>
          </Card>

          {year.volumesAdded > 0 && (
            <Card ink={next()}>
              <div className={styles.pileRow}>
                <div className="relative">
                  <span className={styles.pileKenji} aria-hidden>
                    <Mascot mood="happy" />
                  </span>
                  <Pile count={year.volumesAdded} />
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                  <p className={styles.addedLine}>
                    <span className={styles.addedNumber}>
                      {counted(year.volumesAdded)}
                    </span>{" "}
                    new {year.volumesAdded === 1 ? "book" : "books"} joined{" "}
                    {whoseShelf} shelf this year
                  </p>
                  {year.seriesAdded > 0 && (
                    <Sticker tilt={-3}>+{year.seriesAdded} new series</Sticker>
                  )}
                </div>
              </div>
              {pace && <Sticker tilt={2}>{pace}</Sticker>}
            </Card>
          )}

          {c?.haul && (
            <Card ink={next()}>
              <div className="flex items-center justify-between gap-3">
                <Stamp big tilt={-3}>
                  {whose} biggest haul
                </Stamp>
                <Sticker tilt={3}>{dayText(c.haul.when)}</Sticker>
              </div>
              <Strip books={stripOf(c.haul.books)} />
              <Stat value={counted(c.haul.count)} label="books in one go" />
            </Card>
          )}

          {c && c.fullSets.length > 0 && (
            <Card ink={next()}>
              <Stamp big tilt={-2}>
                Not one volume missing
              </Stamp>
              {c.fullSets.map((set, i) => (
                <FullRun key={set.series} set={set} order={i} />
              ))}
            </Card>
          )}

          {c && c.editions.length > 0 && (
            <Card ink={next()}>
              <Stamp big tilt={3}>
                The heavyweights
              </Stamp>
              <Narration>
                The big {editionBooks === 1 ? "book" : "books"} that joined{" "}
                {whoseShelf} shelf this year.
              </Narration>
              <Showcase stacks={c.editions} />
              <Stat
                value={counted(heavy!.value)}
                label={`${heavy!.what}, ${counted(heavy!.inside)} volumes inside`}
              />
            </Card>
          )}

          {c?.milestone && (
            <Card ink={next()}>
              <Stamp big tilt={-3}>
                Milestone
              </Stamp>
              <div className="flex items-center gap-4">
                <BookCover
                  series={c.milestone.series}
                  image={c.milestone.image}
                  volume={c.milestone.volume}
                  width="4.5rem"
                  tilt={-3}
                />
                <div className="flex min-w-0 flex-col gap-2">
                  <p className={styles.shareTitle}>
                    {whose} {counted(c.milestone.number)}th volume
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Narration>
                      {c.milestone.series}
                      {c.milestone.volume !== null &&
                        ` vol. ${c.milestone.volume}`}{" "}
                      joined {whoseShelf} shelf on
                    </Narration>
                    <Sticker tilt={-3}>{dayText(c.milestone.day)}</Sticker>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {read && (
            <Card ink={next()}>
              <Stamp big tilt={2}>
                Most read
              </Stamp>
              {year.topSeries.length > 0 && (
                <Strip
                  books={year.topSeries.map((t) => ({
                    series: t.name,
                    image: t.image,
                  }))}
                />
              )}
              <div className={styles.stats}>
                <Stat
                  value={counted(readCount)}
                  label={byVolumes ? "volumes read" : "chapters read"}
                />
                {perDay && <Sticker tilt={3}>{perDay}</Sticker>}
              </div>
            </Card>
          )}

          {c?.busiestMonth && (
            <Card ink={next()}>
              <Stamp big tilt={-2}>
                {whose} busiest month
              </Stamp>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <p className={styles.big}>{monthName(c.busiestMonth.when)}</p>
                <Sticker tilt={3}>
                  +{counted(c.busiestMonth.count)}{" "}
                  {c.busiestMonth.count === 1 ? "book" : "books"}
                </Sticker>
              </div>
              <Strip books={stripOf(c.busiestMonth.books)} width="3.4rem" />
            </Card>
          )}

          {(first || year.longestStreak > 1) && (
            <Card ink={next()}>
              <h2 className={styles.cardHeading}>
                How {own ? "your" : "their"} year started
              </h2>
              <div className={styles.started}>
                {first && (
                  <div
                    className={`${styles.firstBook} ${year.longestStreak > 1 ? "flex-1" : ""}`}
                  >
                    <div className="min-w-0">
                      <p className={styles.firstTitle}>
                        First {first.lightNovel ? "light novel" : "manga"} of
                        the year
                      </p>
                      <p className="text-[0.9rem]">
                        {first.series}
                        {first.volume !== null && ` vol. ${first.volume}`},{" "}
                        {dayText(first.day)}
                      </p>
                    </div>
                    <BookCover
                      series={first.series}
                      image={first.image}
                      volume={first.volume}
                      width="2.75rem"
                      tilt={-3}
                    />
                  </div>
                )}
                {year.longestStreak > 1 && (
                  <p className={styles.streak}>
                    <span className={styles.streakDays}>
                      {year.longestStreak} days
                    </span>
                    reading streak
                  </p>
                )}
              </div>
            </Card>
          )}
        </>
      )}

      {year.shelf.series > 0 && (
        <Card ink={next()}>
          <div className="flex items-center justify-between gap-3">
            <Stamp big tilt={-2}>
              {whose} shelf
            </Stamp>
            {year.shelf.topGenre && (
              <Stamp tilt={3}>Mostly {year.shelf.topGenre}</Stamp>
            )}
          </div>
          <div className={styles.stats}>
            <Stat value={counted(year.shelf.series)} label="series" />
            <Stat value={counted(year.shelf.volumes)} label="volumes" />
            {height && (
              <Stat
                value={`${height.metres} meters`}
                label="tall, stacked up"
              />
            )}
          </div>
          {height && <Sticker tilt={-2}>{height.picture}</Sticker>}
          {(year.shelf.biggest ?? []).length > 0 && (
            <Strip
              books={(year.shelf.biggest ?? []).map((s) => ({
                series: s.name,
                image: s.image,
              }))}
            />
          )}
        </Card>
      )}

      {share && !emptyYear(year) && (
        <ShareYear year={year} ink={next()} link={link} onShareOn={onShareOn} />
      )}
    </div>
  );
}
