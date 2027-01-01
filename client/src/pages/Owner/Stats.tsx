// /owner/stats  How the site is used, for its owner: who joined and came back,
// where people stop, what they keep and buy, and each reader. The server
// only answers the owner's account (ADMIN_USERNAME); anyone else sees the
// not-found page. The numbers are the server's (src/stats/siteUse.ts)
import FirstStepsPanel from "./FirstStepsPanel";
import ReaderStats from "./ReaderStats";
import MessageStats from "./MessageStats";
import { useEffect, useState } from "react";
import { HttpError } from "../../lib/api";
import { usePrivatePage } from "../../lib/seo";
import { getSiteUse, type SiteUse } from "../../lib/stats";
import ErrorPage from "../Error/Error";
import { volumesStyles } from "../Home/volumesStyles";
import { pricesStyles } from "../Prices/styles";
import DayBars from "./DayBars";
import SiteNumbers from "./SiteNumbers";
import Readers from "./Readers";
import { statsStyles as styles } from "./statsStyles";
import { count, people, shortDay } from "./statsText";

export function Numbers({ use }: { use: SiteUse }) {
  const { people: who, clicks } = use;
  const month = clicks.stores.reduce((sum, one) => sum + one.clicks, 0);
  const numbers = [
    {
      name: "Readers",
      value: who.total,
      note: who.joinedToday ? `+${who.joinedToday} today` : "none new today",
    },
    {
      name: "Joined, 7 days",
      value: who.joinedWeek,
      note: `${who.joinedWeekBefore} the week before`,
    },
    {
      name: "Active, 7 days",
      value: who.activeWeek,
      note:
        who.activeWeekBefore === null
          ? `${who.activeToday} today`
          : `${who.activeWeekBefore} the week before`,
    },
    {
      name: "Store clicks, 7 days",
      value: clicks.week,
      note: `${count(month)} in 30 days`,
    },
  ];
  return (
    <section aria-label="This week" className={styles.numbers}>
      {numbers.map(({ name, value, note }) => (
        <div key={name} className={styles.number}>
          <span className={volumesStyles.totalLabel}>{name}</span>
          <span className={volumesStyles.totalValue}>{count(value)}</span>
          <span className={volumesStyles.totalNote}>{note}</span>
        </div>
      ))}
    </section>
  );
}

function Steps({ steps }: { steps: SiteUse["steps"] }) {
  const rows = [
    { name: "Made an account", n: steps.joined },
    { name: "Added a series", n: steps.added },
    { name: "Came back another day", n: steps.cameBack },
    { name: "Active this week", n: steps.week },
  ];
  const share = (n: number) =>
    steps.joined ? Math.round((n / steps.joined) * 100) : 0;
  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>How far people get</h2>
      <ul className={styles.rows}>
        {rows.map(({ name, n }) => (
          <li key={name}>
            <div className={styles.row}>
              <span>{name}</span>
              <span className={styles.rowValue}>
                {count(n)} · {share(n)}%
              </span>
            </div>
            <div className={styles.track}>
              <div className={styles.fill} style={{ width: `${share(n)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StoreClicks({ use }: { use: SiteUse }) {
  const { stores } = use.clicks;
  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>Stores they went to</h2>
      {stores.length === 0 ? (
        <p className={styles.note}>
          No store links followed on the website in the last 30 days.
        </p>
      ) : (
        <ul className={styles.rows}>
          {stores.map(({ store, clicks, paid }) => (
            <li key={store}>
              <div className={styles.row}>
                <span>
                  {store}
                  {paid > 0 && (
                    <span className={styles.aside}>
                      {paid === clicks
                        ? "affiliate"
                        : `${count(paid)} affiliate`}
                    </span>
                  )}
                </span>
                <span className={styles.rowValue}>{count(clicks)}</span>
              </div>
              <div className={styles.track}>
                <div
                  className={styles.fill}
                  style={{ width: `${(clicks / stores[0]!.clicks) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.note}>
        Clicks in the last 30 days. Whether they bought is on each affiliate
        dashboard, in Tools.
      </p>
    </section>
  );
}

function Kept({ use }: { use: SiteUse }) {
  const { kept, plans, guestsThisMonth } = use;
  const rows = [
    { name: "Books recorded", ...kept.books },
    { name: "With a price or date bought", ...kept.bought },
    { name: "On To buy lists", ...kept.toBuy },
    { name: "Price alerts", ...kept.priceAlerts },
    { name: "Ratings and reviews", ...kept.reviews },
    { name: "Devices with alerts on", ...kept.phoneAlerts },
  ];
  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>What they use</h2>
      <ul className={styles.twoColumns}>
        {rows.map(({ name, total, readers }) => (
          <li key={name} className={styles.row}>
            <span>{name}</span>
            <span className={styles.rowValue}>
              {count(total)} · {people(readers)}
            </span>
          </li>
        ))}
        <li className={styles.row}>
          <span>Plans</span>
          <span className={styles.rowValue}>
            {count(plans.paying)} paid · {count(plans.early)} early ·{" "}
            {count(plans.free)} free
          </span>
        </li>
        <li className={styles.row}>
          <span>Visitors who checked prices, no account</span>
          <span className={styles.rowValue}>
            {count(guestsThisMonth)} this month
          </span>
        </li>
      </ul>
    </section>
  );
}

export default function Stats() {
  usePrivatePage("Stats");
  const [use, setUse] = useState<SiteUse | null>(null);
  // not the owner (the server says there's nothing here), or it didn't load
  const [refused, setRefused] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getSiteUse(controller.signal)
      .then((answer) => {
        setLoadFailed(false);
        setUse(answer);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        if (e instanceof HttpError && e.status === 404) setRefused(true);
        else setLoadFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  if (refused) return <ErrorPage />;
  if (loadFailed)
    return (
      <div className={styles.page}>
        <p className={styles.sub} role="alert">
          The stats didn't load. Check your connection and try again.
        </p>
        <button
          type="button"
          className="btn self-start"
          onClick={() => setAttempt((n) => n + 1)}
        >
          Try again
        </button>
      </div>
    );
  if (!use) return <div className="skeleton h-56" aria-busy="true" />;

  return (
    <div className={`${styles.page} fade-in`}>
      <header>
        <h1 className={pricesStyles.sectionTitle}>Stats</h1>
        <p className={styles.sub}>
          You, testers and Google&apos;s robots are left out of every count.
          Days are Pacific.{" "}
          {use.visitsSince
            ? `Visits are counted from ${shortDay(use.visitsSince)}; before that, only days someone changed their shelf.`
            : "No visits counted yet, only days someone changed their shelf."}
        </p>
      </header>
      <ReaderStats />
      <Numbers use={use} />
      {/* what the emails and alerts brought */}
      <MessageStats />
      <div className={styles.pair}>
        <DayBars
          title="Joined"
          days={use.days.map((one) => ({ day: one.day, count: one.joined }))}
        />
        <DayBars
          title="Active"
          days={use.days.map((one) => ({ day: one.day, count: one.active }))}
        />
        <Steps steps={use.steps} />
        <StoreClicks use={use} />
      </div>
      <FirstStepsPanel />
      <Kept use={use} />
      <Readers readers={use.readers} today={use.today} />
      <section className="flex flex-col gap-3">
        <h2 className={styles.title}>The catalog</h2>
        <SiteNumbers />
      </section>
    </div>
  );
}
