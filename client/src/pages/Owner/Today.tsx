// /owner  The owner's first page: what waits for them, the week so far, who
// just joined, and the sales readers see now
import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import { ChevronRightIcon } from "../../components/icons/Icons";
import { usePrivatePage } from "../../lib/seo";
import { getSiteUse, type SiteUse } from "../../lib/stats";
import { getSales, type OwnerSale } from "../../lib/storeSales";
import { useWaiting } from "../../store/ownerWaiting";
import { pricesStyles } from "../Prices/styles";
import { Numbers } from "./Stats";
import { QUEUES } from "./ownerArea";
import { ownerStyles as styles } from "./ownerStyles";
import { count, daysAgo, shortDay } from "./statsText";

const NEWEST = 5;

function NeedsYou() {
  const { waiting, total } = useWaiting();
  const open = QUEUES.filter((one) => waiting?.[one.queue]);
  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>Needs you</h2>
      {total === 0 ? (
        <p>Nothing waiting. All caught up.</p>
      ) : (
        <ul className={styles.rows}>
          {open.map(({ queue, name, what }) => (
            <li key={queue}>
              <NavLink
                to={`/owner/review/${queue}`}
                className={styles.rowLink}
                viewTransition
              >
                <span>
                  <span className={styles.rowName}>{name}</span>
                  <span className={styles.rowWhat}>{what}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={styles.badge}>{waiting?.[queue]}</span>
                  <ChevronRightIcon className="size-4 text-muted" />
                </span>
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function JustJoined({ use }: { use: SiteUse }) {
  const newest = use.readers
    .filter((one) => !one.isOwner && !one.joinedEarlier)
    // two on one day: the later account has the higher number
    .sort((a, b) => b.joined.localeCompare(a.joined) || b.id - a.id)
    .slice(0, NEWEST);
  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>Just joined</h2>
      {newest.length === 0 && <p>Nobody yet.</p>}
      <ul className={styles.rows}>
        {newest.map((one) => (
          <li key={one.id} className={styles.row}>
            <span className="min-w-0">
              <span className={`${styles.rowName} block truncate`}>
                {one.name}
              </span>
              <span className={styles.rowWhat}>
                {one.series
                  ? `${count(one.series)} series added`
                  : "Nothing added yet"}
              </span>
            </span>
            <span className={`${styles.when} shrink-0`}>
              {daysAgo(one.joined, use.today)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LiveSales({ sales }: { sales: OwnerSale[] }) {
  const live = sales.filter((one) => one.state === "live");
  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>Sales readers see</h2>
      {live.length === 0 && <p>None right now.</p>}
      <ul className={styles.rows}>
        {live.map((one) => (
          <li key={one.id} className={styles.row}>
            <span>
              <span className={styles.rowName}>{one.store}</span>
              <span className={styles.rowWhat}>{one.text}</span>
            </span>
            <span className={`${styles.when} shrink-0`}>
              {one.ends ? `until ${shortDay(one.ends)}` : "no end date"}
            </span>
          </li>
        ))}
      </ul>
      <NavLink to="/owner/sales" className={styles.link} viewTransition>
        Add or change a sale
      </NavLink>
    </section>
  );
}

export default function Today() {
  usePrivatePage("Run the site");
  const [use, setUse] = useState<SiteUse | null>(null);
  const [sales, setSales] = useState<OwnerSale[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const missed = (e: Error) => {
      if (e.name !== "AbortError") setFailed(true);
    };
    getSiteUse(controller.signal).then(setUse).catch(missed);
    getSales(controller.signal).then(setSales).catch(missed);
    return () => controller.abort();
  }, []);

  return (
    <div className="fade-in flex flex-col gap-5">
      <h1 className={`${pricesStyles.sectionTitle} self-start`}>Today</h1>
      <NeedsYou />
      {failed && (
        <p role="alert">Some of this didn't load. Refresh to try again.</p>
      )}
      {use ? (
        <Numbers use={use} />
      ) : (
        !failed && <div className="skeleton h-24" aria-busy="true" />
      )}
      <div className={styles.pair}>
        {use && <JustJoined use={use} />}
        {sales && <LiveSales sales={sales} />}
      </div>
    </div>
  );
}
