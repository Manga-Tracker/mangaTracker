// /sales/manage  The site owner's stores' sales: the "Sales right now" strip
// on every price page, in the app too. Add one, change it, turn it off or
// on, or delete it. The server only answers the owner's account
// (ADMIN_USERNAME); anyone else sees the not-found page.
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import clsx from "clsx";
import { dayName } from "../../../lib/collector";
import { usePrivatePage } from "../../../lib/seo";
import {
  deleteSale,
  getSales,
  SALE_PAGES,
  SALE_SPOTS,
  saveSale,
  featureSale,
  showSale,
  type OwnerSale,
  type SaleDraft,
} from "../../../lib/storeSales";
import { formStyles as form } from "../../../styles/form";
import { HttpError } from "../../../lib/api";
import ErrorPage from "../../Error/Error";
import { SortMenu } from "../../Home/ShelfBar";
import { pricesStyles } from "../styles";
import OwnerTools from "../reviews/OwnerTools";
import { salesStyles as styles } from "./salesStyles";

const BLANK: SaleDraft = {
  store: "",
  text: "",
  code: "",
  url: "",
  ends: "",
  pages: ["home", "series", "volume"],
  spot: "top",
};

const STATE_NAME = { live: "Live", off: "Off", ended: "Ended" } as const;

// today, "YYYY-MM-DD", for the end date's earliest pick
const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

// the link's site, short enough for a phone
const siteOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

// "Volume, Series · Under the prices"; every page reads "All price pages"
function placedText(sale: OwnerSale) {
  const pages =
    sale.pages.length === SALE_PAGES.length
      ? "All price pages"
      : SALE_PAGES.filter((one) => sale.pages.includes(one.value))
          .map((one) => one.label)
          .join(", ");
  const spot = SALE_SPOTS.find((one) => one.value === sale.spot)?.label;
  const first = sale.featured ? " · First on All Deals" : "";
  return `${pages} · ${spot}${first}`;
}

export default function ManageSales() {
  usePrivatePage("Store sales");
  const [sales, setSales] = useState<OwnerSale[] | null>(null);
  // not the owner (the server says there's nothing here), or the list
  // didn't load (offline, the server down): one to retry
  const [refused, setRefused] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // the form: a new sale, or the one being changed
  const [draft, setDraft] = useState<SaleDraft>(BLANK);
  const [editing, setEditing] = useState<number | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  // a row being saved, one asked "delete for good?", one that didn't save
  const [busy, setBusy] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const spotId = useId();

  useEffect(() => {
    const controller = new AbortController();
    getSales(controller.signal)
      .then((list) => {
        setLoadFailed(false);
        setSales(list);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        if (e instanceof HttpError && e.status === 404) setRefused(true);
        else setLoadFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const replace = (sale: OwnerSale) =>
    setSales((before) =>
      before?.some((one) => one.id === sale.id)
        ? before.map((one) => (one.id === sale.id ? sale : one))
        : [sale, ...(before ?? [])],
    );

  const field = (name: keyof SaleDraft) => (e: { target: { value: string } }) =>
    setDraft((before) => ({ ...before, [name]: e.target.value }));

  // a page ticked or unticked, kept in the pages' own order
  const togglePage = (page: SaleDraft["pages"][number]) =>
    setDraft((before) => {
      const on = before.pages.includes(page)
        ? before.pages.filter((one) => one !== page)
        : [...before.pages, page];
      return {
        ...before,
        pages: SALE_PAGES.map((one) => one.value).filter((one) =>
          on.includes(one),
        ),
      };
    });

  const startOver = () => {
    setDraft(BLANK);
    setEditing(null);
    setProblems([]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const saved = await saveSale(editing, {
      ...draft,
      code: draft.code?.trim() || null,
      ends: draft.ends || null,
    });
    setSaving(false);
    if ("problems" in saved) return setProblems(saved.problems);
    replace(saved.sale);
    startOver();
  };

  const edit = (sale: OwnerSale) => {
    setEditing(sale.id);
    setDraft({ ...sale, code: sale.code ?? "", ends: sale.ends ?? "" });
    setProblems([]);
    setConfirming(null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const turn = async (sale: OwnerSale) => {
    setBusy(sale.id);
    setFailed(null);
    const saved = await showSale(sale.id, !sale.shown);
    setBusy(null);
    if ("problems" in saved) return setFailed(sale.id);
    replace(saved.sale);
  };

  // first in All Deals' sales box, or back in line
  const feature = async (sale: OwnerSale) => {
    setBusy(sale.id);
    setFailed(null);
    const saved = await featureSale(sale.id, !sale.featured);
    setBusy(null);
    if ("problems" in saved) return setFailed(sale.id);
    replace(saved.sale);
  };

  const remove = async (sale: OwnerSale) => {
    setBusy(sale.id);
    setFailed(null);
    const gone = await deleteSale(sale.id);
    setBusy(null);
    setConfirming(null);
    if (!gone) return setFailed(sale.id);
    setSales((before) => before?.filter((one) => one.id !== sale.id) ?? []);
    if (editing === sale.id) startOver();
  };

  if (refused) return <ErrorPage />;
  if (loadFailed)
    return (
      <div className={styles.page}>
        <p className={styles.sub} role="alert">
          The sales didn't load. Check your connection and try again.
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
  if (!sales) return <div className="skeleton h-56" aria-busy="true" />;

  const live = sales.filter((one) => one.state === "live").length;

  return (
    <div className={`${styles.page} fade-in`}>
      <OwnerTools />
      <header>
        <h1 className={pricesStyles.sectionTitle}>Store sales</h1>
        <p className={styles.sub}>
          {live
            ? `${live} live on the price pages and in the app.`
            : "Nothing live right now."}{" "}
          Each one hides itself after its last day. All Deals lists every live
          one, featured first. A change takes up to 5 minutes to reach readers.
        </p>
      </header>

      <form
        ref={formRef}
        className={styles.form}
        onSubmit={submit}
        aria-labelledby="sale-form-title"
        noValidate
      >
        <h2 id="sale-form-title" className={styles.formTitle}>
          {editing ? "Change the sale" : "Add a sale"}
        </h2>
        <div className={styles.pair}>
          <label className={form.field}>
            <span className={form.label}>Store</span>
            <input
              className={form.input}
              value={draft.store}
              onChange={field("store")}
              placeholder="Books-A-Million"
              maxLength={60}
              required
            />
          </label>
          <label className={form.field}>
            <span className={form.label}>
              Last day <span className={form.optional}>(optional)</span>
            </span>
            <input
              type="date"
              className={form.input}
              value={draft.ends ?? ""}
              onChange={field("ends")}
              min={editing ? undefined : today()}
              max="2099-12-31"
            />
            <span className={styles.hint}>Empty: runs until turned off.</span>
          </label>
        </div>
        <label className={form.field}>
          <span className={form.label}>What readers see</span>
          <input
            className={form.input}
            value={draft.text}
            onChange={field("text")}
            placeholder="25% off all manga"
            maxLength={120}
            required
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>Link</span>
          <input
            type="url"
            inputMode="url"
            className={form.input}
            value={draft.url}
            onChange={field("url")}
            placeholder="https://www.dpbolvw.net/click-…"
            required
          />
          <span className={styles.hint}>
            An affiliate link as it is, or the store's page: Amazon, eBay and
            Books-A-Million pages get our tag.
          </span>
        </label>
        <label className={form.field}>
          <span className={form.label}>
            Code <span className={form.optional}>(optional)</span>
          </span>
          <input
            className={clsx(form.input, styles.code)}
            value={draft.code ?? ""}
            onChange={field("code")}
            placeholder="MANGA25"
            maxLength={40}
            autoCapitalize="characters"
          />
        </label>
        <fieldset className={form.field}>
          <legend className={clsx(form.label, styles.legend)}>
            Pages it's on
          </legend>
          <div className={form.segmented}>
            {SALE_PAGES.map((page) => (
              <Fragment key={page.value}>
                <input
                  type="checkbox"
                  id={`${spotId}-${page.value}`}
                  checked={draft.pages.includes(page.value)}
                  onChange={() => togglePage(page.value)}
                />
                <label
                  htmlFor={`${spotId}-${page.value}`}
                  className={form.segmentLabel}
                >
                  {page.label}
                </label>
              </Fragment>
            ))}
          </div>
        </fieldset>
        <div className={form.field}>
          <label htmlFor={spotId} className={form.label}>
            Where on the page
          </label>
          <SortMenu
            box
            id={spotId}
            menuLabel="Where on the page"
            options={SALE_SPOTS}
            sortBy={draft.spot}
            onSort={(spot) => setDraft((before) => ({ ...before, spot }))}
          />
          <span className={styles.hint}>
            {SALE_SPOTS.find((one) => one.value === draft.spot)?.where}
          </span>
          <span className={styles.hint}>
            The app shows every sale at the top until its next update.
          </span>
        </div>
        {problems.length > 0 && (
          <ul className={form.errorList} role="alert">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}
        <div className={styles.formActions}>
          {editing && (
            <button type="button" className="btn" onClick={startOver}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {editing ? "Save changes" : "Add sale"}
          </button>
        </div>
      </form>

      <section aria-labelledby="sales-title" className={styles.listSection}>
        <h2 id="sales-title" className={styles.formTitle}>
          All sales
        </h2>
        {sales.length === 0 ? (
          <p className={styles.sub}>None yet. Add one above.</p>
        ) : (
          <ul className={styles.list}>
            {sales.map((sale) => (
              <li
                key={sale.id}
                className={clsx(
                  styles.item,
                  sale.state !== "live" && styles.itemQuiet,
                  editing === sale.id && styles.itemEditing,
                )}
              >
                <p className={styles.meta}>
                  <span
                    className={
                      sale.state === "live" ? styles.chipLive : styles.chip
                    }
                  >
                    {STATE_NAME[sale.state]}
                  </span>
                  <b>{sale.store}</b>
                  <span className={styles.when}>
                    {!sale.ends
                      ? "no end date"
                      : `${sale.state === "ended" ? "ended" : "until"} ${dayName(sale.ends)}`}
                  </span>
                </p>
                <p className={styles.placed}>{placedText(sale)}</p>
                <p className={styles.text}>
                  {sale.text}
                  {sale.code && (
                    <span className={styles.codeChip}>{sale.code}</span>
                  )}
                </p>
                <a
                  href={sale.url}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.link}
                >
                  {siteOf(sale.url)}
                </a>
                <div className={styles.actions}>
                  {confirming === sale.id ? (
                    <>
                      <span className={styles.ask}>Delete for good?</span>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setConfirming(null)}
                      >
                        Keep it
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy === sale.id}
                        onClick={() => remove(sale)}
                      >
                        Delete
                      </button>
                    </>
                  ) : (
                    <>
                      {sale.state !== "ended" && (
                        <button
                          type="button"
                          className={clsx("btn", !sale.shown && "btn-primary")}
                          disabled={busy === sale.id}
                          onClick={() => turn(sale)}
                        >
                          {sale.shown ? "Turn off" : "Turn on"}
                        </button>
                      )}
                      {/* an ended one too, so it doesn't come back featured
                          when it's run again unless the owner wants it */}
                      <button
                        type="button"
                        className="btn"
                        disabled={busy === sale.id}
                        onClick={() => feature(sale)}
                      >
                        {sale.featured ? "Unfeature" : "Feature"}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => edit(sale)}
                      >
                        {sale.state === "ended" ? "Run it again" : "Change"}
                      </button>
                      <button
                        type="button"
                        className={styles.deleteLink}
                        onClick={() => setConfirming(sale.id)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
                {failed === sale.id && (
                  <p className={styles.problem} role="alert">
                    That didn't save. Try again.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
