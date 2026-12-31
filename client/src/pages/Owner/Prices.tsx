// /owner/prices?isbn=  One volume's prices as readers see them (US and
// Canada), with the owner's word over them: a price added for a while, a
// store's wrong price hidden, the volume kept off the deals. The price
// checks never change these. Each change asks why, goes in the Log and can
// be undone there (server src/owner/ownerPrices.ts). Viewers look
import { noteRecent, recentOf } from "../../lib/ownerRecent";
import RecentList from "./RecentList";
import { pricesStyles } from "../Prices/styles";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  getVolumePrices,
  priceActions as act,
  reaches,
  type PriceCountry,
  type StoreCheck,
  type VolumePrices,
} from "../../lib/owner";
import { volumePath } from "../../lib/pricePaths";
import { useOwnerMe } from "../../store/ownerWaiting";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const money = (cents: number, currency: string) =>
  `${currency === "CAD" ? "C$" : "$"}${(cents / 100).toFixed(2)}`;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
// what a check of every store came to, store by store
const checkedText = ({ answered, silent, notAsked }: StoreCheck) =>
  [
    `Checked ${answered.join(", ")}.`,
    silent.length && `No answer from ${silent.join(", ")}.`,
    notAsked.length &&
      `Not asked, no paid searches left this month: ${notAsked.join(", ")}.`,
  ]
    .filter(Boolean)
    .join(" ");
// an ISBN typed or pasted with dashes, or a volume page's address
// (13 digits, dashes between them allowed; nothing after the last)
const isbnIn = (text: string) =>
  /97[89](?:-?\d){10}/.exec(text.replace(/\s/g, ""))?.[0].replace(/-/g, "") ??
  text.trim();

export default function Prices() {
  usePrivatePage("Prices");
  const [params, setParams] = useSearchParams();
  const asked = params.get("isbn") ?? "";
  const [typed, setTyped] = useState(asked);
  const [volume, setVolume] = useState<VolumePrices | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loads, setLoads] = useState(0);
  const me = useOwnerMe((s) => s.me);
  const canEdit = reaches(me?.role, "owner");

  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    getVolumePrices(asked, controller.signal).then(
      (got) => {
        setVolume(got);
        setProblem(null);
        noteRecent("prices", {
          key: got.isbn13,
          label: got.title ?? got.isbn13,
        });
      },
      (e: Error) => {
        if (controller.signal.aborted) return;
        setVolume(null);
        setProblem(e.message);
      },
    );
    return () => controller.abort();
  }, [asked, loads]);
  const reload = () => setLoads((n) => n + 1);

  const open = (e: FormEvent) => {
    e.preventDefault();
    const isbn = isbnIn(typed);
    if (isbn) setParams({ isbn });
  };

  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>Prices</h1>
      <p className={styles.sub}>
        A volume&apos;s prices as readers see them. Add a price a store has that
        the checks miss, hide a wrong one, or keep it off the deals. The price
        checks never undo these. An added price stands over that store&apos;s
        checked one until it ends.
      </p>
      <form className="flex flex-wrap gap-2" onSubmit={open}>
        <input
          className={clsx(form.input, "w-auto! flex-1")}
          value={typed}
          placeholder="ISBN, or a volume page's address"
          aria-label="ISBN"
          onChange={(e) => setTyped(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          Open
        </button>
      </form>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {!asked && (
        <RecentList
          items={recentOf("prices")}
          to={(item) => `/owner/prices?isbn=${item.key}`}
        />
      )}
      {asked && !volume && !problem && (
        <div className="skeleton h-64" aria-busy="true" />
      )}
      {volume && (
        <VolumeEditor
          // afresh after each change: the add form empties
          key={`${volume.isbn13}:${loads}`}
          volume={volume}
          canEdit={canEdit}
          onChanged={reload}
        />
      )}
    </div>
  );
}

function VolumeEditor({
  volume,
  canEdit,
  onChanged,
}: {
  volume: VolumePrices;
  canEdit: boolean;
  onChanged: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={styles.title}>{volume.title ?? volume.isbn13}</h2>
        <Link
          className={styles.link}
          to={volumePath(volume.isbn13, volume.title)}
        >
          Its page
        </Link>
      </div>

      {(["us", "ca"] as const).map((country) => (
        <section
          key={country}
          className={styles.panel}
          aria-labelledby={`prices-${country}`}
        >
          <h3 id={`prices-${country}`} className={styles.title}>
            {country === "us" ? "US prices" : "Canada prices"}
          </h3>
          {volume.prices[country].length ? (
            <ul className={styles.rows}>
              {volume.prices[country].map((p) => (
                <li
                  key={`${p.store}|${p.format}|${p.condition}|${p.source}`}
                  className={styles.row}
                >
                  <span>
                    <b>{p.store}</b> · {money(p.priceCents, p.currency)} ·{" "}
                    {p.condition}
                    {!p.inStock && " · out of stock"}
                    <span className={styles.rowWhat}>
                      {p.source === "owner" ? "Added by you" : p.source} ·
                      checked {day(p.fetchedAt)}
                    </span>
                  </span>
                  {canEdit && p.source !== "owner" && (
                    <Reasoned
                      label="Hide"
                      danger
                      run={(reason) =>
                        act.hide(volume.isbn13, country, p.store, true, reason)
                      }
                      onDone={onChanged}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.note}>No prices shown.</p>
          )}
          {volume.hidden
            .filter((h) => h.country === country)
            .map((h) => (
              <div key={h.store} className={styles.row}>
                <span>
                  {h.store} <span className={styles.chip}>Hidden</span>
                </span>
                {canEdit && (
                  <Reasoned
                    label="Show again"
                    run={(reason) =>
                      act.hide(volume.isbn13, country, h.store, false, reason)
                    }
                    onDone={onChanged}
                  />
                )}
              </div>
            ))}
        </section>
      ))}

      {canEdit && volume.title && (
        <section className={styles.panel} aria-labelledby="check-title">
          <h3 id="check-title" className={styles.title}>
            Check now
          </h3>
          <p className={styles.note}>
            Asks every US store again, without waiting for its next check. Each
            time is up to three paid searches.
          </p>
          <Reasoned
            label="Check every store"
            doing="Asking the stores…"
            run={(reason) => act.check(volume.isbn13, reason)}
            done={(answer) => checkedText(answer as StoreCheck)}
            onDone={onChanged}
          />
        </section>
      )}

      <section className={styles.panel} aria-labelledby="added-title">
        <h3 id="added-title" className={styles.title}>
          Prices you added
        </h3>
        {volume.added.length ? (
          <ul className={styles.rows}>
            {volume.added.map((p) => {
              const ended = new Date(p.until) <= new Date();
              return (
                <li key={p.id} className={styles.row}>
                  <span>
                    <b>{p.store}</b> ·{" "}
                    {money(p.priceCents, p.country === "ca" ? "CAD" : "USD")} ·{" "}
                    {p.condition}
                    <span className={styles.rowWhat}>
                      {p.country === "ca" ? "Canada" : "US"} ·{" "}
                      {ended ? "ended" : "until"} {day(p.until)}
                    </span>
                  </span>
                  {canEdit && !ended && (
                    <Reasoned
                      label="Remove"
                      danger
                      run={(reason) => act.remove(p.id, reason)}
                      onDone={onChanged}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.note}>None yet.</p>
        )}
        {canEdit && <AddPrice isbn={volume.isbn13} onChanged={onChanged} />}
      </section>

      <section className={styles.panel} aria-labelledby="deal-title">
        <h3 id="deal-title" className={styles.title}>
          Deals
        </h3>
        <p className={styles.note}>
          {volume.dealHidden
            ? "Kept off the deals page and the home page's deal rows."
            : "Shown on the deals page whenever its price is a deal."}
        </p>
        {canEdit && (
          <Reasoned
            label={
              volume.dealHidden ? "Allow on the deals" : "Keep off the deals"
            }
            danger={!volume.dealHidden}
            run={(reason) =>
              act.deal(volume.isbn13, !volume.dealHidden, reason)
            }
            onDone={onChanged}
          />
        )}
      </section>
    </>
  );
}

function AddPrice({
  isbn,
  onChanged,
}: {
  isbn: string;
  onChanged: () => void;
}) {
  const [country, setCountry] = useState<PriceCountry>("us");
  const [store, setStore] = useState("");
  const [condition, setCondition] = useState<"new" | "used">("new");
  const [price, setPrice] = useState("");
  const [url, setUrl] = useState("");
  const [days, setDays] = useState("14");
  return (
    <Reasoned
      label="Add a price"
      run={(reason) =>
        act.add(
          isbn,
          {
            country,
            store: store.trim(),
            condition,
            priceCents: Math.round(Number(price) * 100),
            url: url.trim(),
            days: Number(days),
          },
          reason,
        )
      }
      done="Added. Pages show it within a few minutes."
      onDone={onChanged}
    >
      <div className="grid grid-cols-2 gap-3 upto-520:grid-cols-1">
        <label className={form.field}>
          <span className={form.label}>Store</span>
          <input
            className={form.input}
            value={store}
            maxLength={60}
            placeholder="Barnes & Noble"
            onChange={(e) => setStore(e.target.value)}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>
            Price ({country === "ca" ? "C$" : "US$"})
          </span>
          <input
            className={form.input}
            type="number"
            min={0.01}
            step={0.01}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>Where</span>
          <select
            className={form.select}
            value={country}
            onChange={(e) => setCountry(e.target.value as PriceCountry)}
          >
            <option value="us">US</option>
            <option value="ca">Canada</option>
          </select>
        </label>
        <label className={form.field}>
          <span className={form.label}>Condition</span>
          <select
            className={form.select}
            value={condition}
            onChange={(e) => setCondition(e.target.value as "new" | "used")}
          >
            <option value="new">New</option>
            <option value="used">Used</option>
          </select>
        </label>
      </div>
      <label className={form.field}>
        <span className={form.label}>
          The store&apos;s page for it (https://)
        </span>
        <input
          className={form.input}
          value={url}
          maxLength={500}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <label className={form.field}>
        <span className={form.label}>Shown for how many days</span>
        <input
          className={clsx(form.input, "w-32!")}
          type="number"
          min={1}
          max={365}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </label>
    </Reasoned>
  );
}
