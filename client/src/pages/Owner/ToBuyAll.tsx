// /owner/to-buy  Every reader's To buy list at once (server
// src/owner/toBuyRouter.ts). Two ways to read it: by volume, the books most
// wanted first, each with who wants it and the price now; or by reader,
// each one's whole list. One search box for both. A name opens that
// reader's page, where you can write to them
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import { getAllToBuy, type ToBuyRow } from "../../lib/owner";
import { formatUsd } from "../../lib/prices";
import { volumePath } from "../../lib/pricePaths";
import Cover from "../../components/cover/Cover";
import { formStyles as form } from "../../styles/form";
import { pricesStyles } from "../Prices/styles";
import { ownerStyles as styles } from "./ownerStyles";

type View = "volume" | "reader";
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
// a reader's own dollars: a Canadian's are CA$
const money = (cents: number, country: "us" | "ca") =>
  country === "ca" ? `CA$${(cents / 100).toFixed(2)}` : formatUsd(cents);
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

export default function ToBuyAll() {
  usePrivatePage("To buy");
  const [data, setData] = useState<{ cut: boolean; rows: ToBuyRow[] } | null>(
    null,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [view, setView] = useState<View>("volume");
  const [find, setFind] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getAllToBuy(controller.signal)
      .then(setData)
      .catch((e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      });
    return () => controller.abort();
  }, []);

  const rows = useMemo(() => {
    const words = find.trim().toLowerCase();
    if (!data) return [];
    if (!words) return data.rows;
    return data.rows.filter(
      (r) =>
        (r.title ?? r.isbn13).toLowerCase().includes(words) ||
        r.reader.name.toLowerCase().includes(words),
    );
  }, [data, find]);

  // the books most wanted first, then the newest wanted
  const byVolume = useMemo(() => {
    const groups = new Map<string, ToBuyRow[]>();
    for (const r of rows)
      groups.set(r.isbn13, [...(groups.get(r.isbn13) ?? []), r]);
    return [...groups.values()].sort(
      (a, b) =>
        b.length - a.length || b[0]!.addedAt.localeCompare(a[0]!.addedAt),
    );
  }, [rows]);
  // the longest lists first
  const byReader = useMemo(() => {
    const groups = new Map<number, ToBuyRow[]>();
    for (const r of rows)
      groups.set(r.reader.id, [...(groups.get(r.reader.id) ?? []), r]);
    return [...groups.values()].sort((a, b) => b.length - a.length);
  }, [rows]);

  const readers = new Set(data?.rows.map((r) => r.reader.id)).size;

  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>To buy</h1>
      <p className={styles.sub}>
        What readers mean to buy next, every list at once. Open a reader to
        write to them about it.
      </p>

      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {!data && !problem && <div className="skeleton h-56" aria-busy="true" />}

      {data && (
        <>
          <dl className={styles.numbers}>
            <div className={styles.number}>
              <dt className={styles.note}>Volumes wanted</dt>
              <dd className="text-[1.4rem] font-semibold">
                {data.rows.length}
              </dd>
            </div>
            <div className={styles.number}>
              <dt className={styles.note}>Different books</dt>
              <dd className="text-[1.4rem] font-semibold">
                {new Set(data.rows.map((r) => r.isbn13)).size}
              </dd>
            </div>
            <div className={styles.number}>
              <dt className={styles.note}>Readers with a list</dt>
              <dd className="text-[1.4rem] font-semibold">{readers}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-3">
            <div className={styles.choices} role="radiogroup" aria-label="Show">
              {(
                [
                  ["volume", "By volume"],
                  ["reader", "By reader"],
                ] as const
              ).map(([value, name]) => (
                <label
                  key={value}
                  className={clsx(
                    styles.choice,
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                    view === value ? styles.choiceOn : styles.choiceOff,
                  )}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name="to-buy-view"
                    checked={view === value}
                    onChange={() => setView(value)}
                  />
                  {name}
                </label>
              ))}
            </div>
            <input
              className={clsx(form.input, "min-w-0 flex-1")}
              type="search"
              value={find}
              placeholder="Find a book or a reader"
              aria-label="Find a book or a reader"
              onChange={(e) => setFind(e.target.value)}
            />
          </div>
          {data.cut && (
            <p className={styles.note}>
              Showing the newest {data.rows.length}.
            </p>
          )}

          {!rows.length && (
            <p className={styles.sub}>
              {data.rows.length
                ? "Nothing matches."
                : "Nobody has a volume on To buy yet."}
            </p>
          )}

          {view === "volume" && (
            <ul className={styles.list}>
              {byVolume.map((wanted) => {
                const book = wanted[0]!;
                // the price now, US first (most readers'), else Canadian
                const now =
                  wanted.find(
                    (r) => r.country === "us" && r.priceCents !== null,
                  ) ?? wanted.find((r) => r.priceCents !== null);
                return (
                  <li
                    key={book.isbn13}
                    className={clsx(styles.item, "flex gap-3")}
                  >
                    {/* (an empty frame when it has no cover) */}
                    <div className="aspect-[2/3] w-12 shrink-0 overflow-hidden border-[1.5px] border-line bg-paper">
                      <Cover
                        url={book.coverUrl}
                        sizes="48px"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <Link
                          to={volumePath(book.isbn13, book.title)}
                          className="font-semibold [overflow-wrap:anywhere] hover:underline"
                        >
                          {book.title ?? book.isbn13}
                        </Link>
                        <span className={styles.meta}>
                          {now && (
                            <span>
                              Now <b>{money(now.priceCents!, now.country)}</b>
                            </span>
                          )}
                          <b>{plural(wanted.length, "reader", "readers")}</b>
                        </span>
                      </div>
                      <ul className="flex flex-wrap gap-2">
                        {wanted.map((r) => (
                          <li key={r.reader.id}>
                            <Link
                              to={`/owner/people/${r.reader.id}`}
                              className={styles.chipLink}
                              title={r.note ?? undefined}
                            >
                              {r.reader.name}
                              {r.alertCents !== null && (
                                <span className="ml-1.5 text-[0.8rem] text-ink-soft">
                                  wants it at {money(r.alertCents, r.country)}
                                </span>
                              )}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {view === "reader" && (
            <ul className={styles.list}>
              {byReader.map((list) => {
                const who = list[0]!.reader;
                return (
                  <li key={who.id} className={styles.item}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link
                        to={`/owner/people/${who.id}`}
                        className="font-semibold hover:underline"
                      >
                        {who.name}
                      </Link>
                      <span className={styles.meta}>
                        <b>{plural(list.length, "volume", "volumes")}</b>
                        <span>
                          {who.email ? "Gets the weekly email" : "No email"}
                          {" · "}
                          {who.alerts ? "Alerts on" : "No alerts"}
                        </span>
                      </span>
                    </div>
                    <ul className={clsx(styles.rows, "mt-2")}>
                      {list.map((r) => (
                        <li
                          key={r.isbn13}
                          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-[0.92rem]"
                        >
                          <Link
                            to={volumePath(r.isbn13, r.title)}
                            className="min-w-0 [overflow-wrap:anywhere] hover:underline"
                          >
                            {r.title ?? r.isbn13}
                          </Link>
                          <span className={styles.meta}>
                            {r.priceCents !== null && (
                              <span>
                                Now <b>{money(r.priceCents, r.country)}</b>
                              </span>
                            )}
                            {r.alertCents !== null && (
                              <span>
                                wants it at {money(r.alertCents, r.country)}
                              </span>
                            )}
                            <span className={styles.when}>
                              added {day(r.addedAt)}
                            </span>
                          </span>
                          {r.note && (
                            <span className="w-full text-[0.84rem] text-ink-soft">
                              “{r.note}”
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
