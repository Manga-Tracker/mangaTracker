// /owner/people/:id  One reader's page: who they are, what they've done,
// their shelf, reviews, to-buy and follows, the owner's notes on them, and
// every change the owner can make, each with a reason for the log. A
// viewer sees it all and changes nothing (the server checks again)
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  actionName,
  downloadExport,
  getLog,
  getPerson,
  peopleActions as act,
  reaches,
  volumesText,
  type LogLine,
  type PersonPage,
  type ShelfSeries,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { useOwnerMe } from "../../store/ownerWaiting";
import NextWeekly from "./NextWeekly";
import ReachOut from "./ReachOut";
import ErrorPage from "../Error/Error";
import { pricesStyles } from "../Prices/styles";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const TABS = [
  "Activity",
  "Shelf",
  "Reviews",
  "To buy",
  "Follows",
  "Log",
] as const;
type Tab = (typeof TABS)[number];

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
// a day some days out, as the owner's own calendar has it, for a date field
const daysOut = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA");
// the same, on the site's clock (Pacific), as the server counts a limit
const pacificDaysOut = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Los_Angeles",
  });
const monthOut = () => daysOut(31);

const EVENT_WORDS: Record<string, string> = {
  added: "Added",
  owned: "Owned",
  imported: "Imported",
  volumes: "Volumes",
  chapters: "Chapters",
  finished: "Finished",
};

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    // min-w-0 and anywhere: a long value with nowhere to break (an Apple
    // relay address) wraps inside its cell instead of running out of the box
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="font-mono text-[0.7rem] tracking-[0.06em] text-muted uppercase">
        {name}
      </dt>
      <dd className="m-0 font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

// where a reader is with a series, in the shelf's own words
const READING: Record<ShelfSeries["reading"], string> = {
  reading: "Reading",
  toRead: "To read",
  finished: "Finished",
};

function ShelfRow({
  readerId,
  series,
  canChange,
  onChanged,
}: {
  readerId: number;
  series: ShelfSeries;
  canChange: boolean;
  onChanged: () => void;
}) {
  const startOwned = volumesText(series.ownedList);
  const startRating = series.rating ? String(series.rating) : "";
  const [owned, setOwned] = useState(startOwned);
  const [rating, setRating] = useState(startRating);
  // only what was changed is sent: a series kept as a count alone ("owns
  // 12", no list) keeps its count unless the volumes are written out
  const changes = {
    ...(owned.trim() !== startOwned && { owned }),
    ...(rating !== startRating && { rating: rating ? Number(rating) : null }),
  };
  const countOnly = series.owned > 0 && series.ownedList.length === 0;
  return (
    <li className="flex flex-col gap-2 border-t border-line-soft py-2.5 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <b>{series.name}</b>
        <span className={styles.note}>
          {READING[series.reading]}
          {series.reading === "reading" && !series.byVolume && series.bookmark
            ? ` ch. ${series.bookmark}`
            : ""}
          {" · "}Owns{" "}
          {series.owned
            ? volumesText(series.ownedList) || series.owned
            : "none"}
          {series.readVolume ? ` · read to vol. ${series.readVolume}` : ""}
          {series.rating ? ` · ${series.rating}★` : ""}
        </span>
      </div>
      {canChange && (
        <div className="flex flex-wrap gap-2">
          <Reasoned
            label="Edit"
            run={(reason) =>
              act.editSeries(readerId, series.id, changes, reason)
            }
            onCancel={() => {
              setOwned(startOwned);
              setRating(startRating);
            }}
            onDone={onChanged}
          >
            <label className={form.field}>
              <span className={form.label}>Volumes owned</span>
              <input
                className={form.input}
                value={owned}
                onChange={(e) => setOwned(e.target.value)}
                placeholder={
                  countOnly
                    ? `${series.owned} (a count; leave empty to keep)`
                    : "1-4, 6"
                }
              />
            </label>
            <label className={form.field}>
              <span className={form.label}>Their rating</span>
              <select
                className={form.select}
                value={rating}
                onChange={(e) => setRating(e.target.value)}
              >
                <option value="">None</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}★
                  </option>
                ))}
              </select>
            </label>
          </Reasoned>
          <Reasoned
            label="Take off shelf"
            danger
            run={(reason) => act.removeSeries(readerId, series.id, reason)}
            onDone={onChanged}
          />
        </div>
      )}
    </li>
  );
}

function TheirLog({ id }: { id: number }) {
  const [lines, setLines] = useState<LogLine[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getLog({ userId: id }, controller.signal)
      .then((page) => setLines(page.lines))
      .catch(() => {});
    return () => controller.abort();
  }, [id]);
  if (!lines) return <div className="skeleton h-24" aria-busy="true" />;
  if (!lines.length)
    return <p className={styles.sub}>Nothing has been changed for them.</p>;
  return (
    <ul className={styles.rows}>
      {lines.map((line) => (
        <li key={line.id} className="flex flex-col py-2">
          <span>
            <b>{actionName(line.action)}</b>{" "}
            <span className={styles.when}>{when(line.at)}</span> by {line.actor}
            {line.undoneAt && <span className={styles.note}> · undone</span>}
          </span>
          <span className={styles.note}>“{line.reason}”</span>
        </li>
      ))}
      <li>
        <Link className={styles.link} to={`/owner/log?userId=${id}`}>
          Open in the Log
        </Link>
      </li>
    </ul>
  );
}

// a fresh page for each reader: going from one to another (a follower's
// link) never carries one reader's notes, forms or tab to the next
export default function ReaderPage() {
  const id = Number(useParams().id);
  return <Reader key={id} id={id} />;
}

function Reader({ id }: { id: number }) {
  const me = useOwnerMe((s) => s.me);
  const isOwner = reaches(me?.role, "owner");
  const [page, setPage] = useState<PersonPage | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [noteProblem, setNoteProblem] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [tab, setTab] = useState<Tab>("Activity");
  const [loads, setLoads] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);
  const [newName, setNewName] = useState("");
  const [premiumUntil, setPremiumUntil] = useState(monthOut());
  // a week to start with (a moderator may go to 30 days)
  const [suspendUntil, setSuspendUntil] = useState(daysOut(7));
  const [suspendMessage, setSuspendMessage] = useState("");
  const [addName, setAddName] = useState("");
  usePrivatePage(page?.name ?? "Reader");

  useEffect(() => {
    const controller = new AbortController();
    getPerson(id, controller.signal)
      .then((got) => {
        setPage(got);
        setFailed(null);
        setNote((had) => had ?? got.note);
        // "Change Premium" starts at the end they have, never a shorter one
        if (got.plan.until && new Date(got.plan.until) > new Date())
          setPremiumUntil(
            new Date(got.plan.until).toLocaleDateString("en-CA", {
              timeZone: "America/Los_Angeles",
            }),
          );
      })
      .catch((e: { status?: number; message?: string }) => {
        if (controller.signal.aborted) return;
        if (e.status === 404 || e.status === 400) setMissing(true);
        else setFailed(e.message ?? "This didn't load.");
      });
    return () => controller.abort();
  }, [id, loads]);
  const reload = () => setLoads((n) => n + 1);

  if (missing) return <ErrorPage />;
  if (!page && failed)
    return (
      <div className="flex flex-col gap-3">
        <p role="alert" className={styles.problem}>
          {failed}
        </p>
        <button type="button" className="btn self-start" onClick={reload}>
          Try again
        </button>
      </div>
    );
  if (!page) return <div className="skeleton h-96" aria-busy="true" />;

  const canChange = isOwner && page.role !== "owner";
  // a moderator looks after readers (never the team): rename, suspend, and
  // their shared shelf. The rest of the account is the owner's
  const canModerate =
    canChange || (reaches(me?.role, "moderator") && !page.role);
  const signIn = [
    page.signIn.google && "Google",
    page.signIn.apple && "Apple",
    page.signIn.password && "password",
  ]
    .filter(Boolean)
    .join(", ");
  const suspended =
    page.suspended && new Date(page.suspended.until) > new Date()
      ? page.suspended
      : null;
  // Premium the owner can't give or take here: a store's, an early
  // account's, or one with no end
  const premiumElsewhere =
    page.plan.plan === "early" ||
    (page.plan.plan === "collector" && !page.plan.until) ||
    (page.plan.store !== null &&
      page.plan.until !== null &&
      new Date(page.plan.until) > new Date());
  const premium =
    page.plan.plan === "collector" &&
    page.plan.until &&
    new Date(page.plan.until) > new Date();

  return (
    <div className="fade-in flex flex-col gap-5">
      <Link className={clsx(styles.link, "self-start")} to="/owner/people">
        ← People
      </Link>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className={pricesStyles.sectionTitle}>{page.name}</h1>
        <span className={styles.note}>
          Reader #{page.id} · joined {day(page.joined)} · signs in with {signIn}
          {page.cameFrom && <> · came from {page.cameFrom}</>}
        </span>
        {page.role && <span className={styles.chipTeam}>{page.role}</span>}
        {suspended && <span className={styles.chipHot}>Suspended</span>}
        {page.deletingAt && <span className={styles.chipHot}>Deleting</span>}
        {(page.notCounted || page.robot) && (
          <span className={styles.chipTeam}>
            {page.robot ? "Google robot" : "Not in stats"}
          </span>
        )}
      </div>
      {page.deletingAt && (
        <p role="status" className={styles.problem}>
          Deleted {day(page.deletingAt)}: erased for good 30 days after. Undo it
          from the Log until then.
        </p>
      )}
      {suspended && (
        <p role="status" className={styles.problem}>
          Suspended until {day(suspended.until)}
          {suspended.reason ? `: “${suspended.reason}”` : ""}
        </p>
      )}

      <section className={styles.panel} aria-label="About them">
        <dl className="grid grid-cols-4 gap-x-5 gap-y-3 upto-720:grid-cols-2">
          <Fact name="Plan">
            {premium
              ? `Premium to ${day(page.plan.until!)}${page.plan.store ? ` (${page.plan.store})` : ""}`
              : page.plan.plan === "early"
                ? "Early (never limited)"
                : "Free"}
          </Fact>
          <Fact name="Last visits">
            {page.visitDays.length
              ? `${page.visitDays.length} day${page.visitDays.length === 1 ? "" : "s"} · last ${page.visitDays[0]}`
              : "None kept yet"}
          </Fact>
          <Fact name="Signed in on">
            {page.sessions} device{page.sessions === 1 ? "" : "s"} ·{" "}
            {page.phones} with alerts
          </Fact>
          <Fact name="Email">
            {page.email
              ? `${page.email}${page.emailConfirmed ? "" : " (unconfirmed)"}`
              : "None"}
          </Fact>
          <Fact name="Shelf">
            {page.shelf.length} series ·{" "}
            {page.shelf.reduce((n, s) => n + s.owned, 0)} volumes
          </Fact>
          <Fact name="Reviews">{page.reviews.length}</Fact>
          <Fact name="Shared shelf">
            {page.sharing.on
              ? `On · ${page.followers.length} following it`
              : "Off"}
          </Fact>
          <Fact name="Weekly email">{page.weeklyEmail ? "On" : "Off"}</Fact>
        </dl>
      </section>

      {/* the owner's ways to reach them: their next weekly email, then
          writing to them yourself */}
      {isOwner && !page.role && (
        <>
          <ReachOut
            username={page.name}
            noEmail={
              !page.email
                ? "they have no email address."
                : !page.emailConfirmed
                  ? "their email address isn't confirmed."
                  : !page.weeklyEmail
                    ? "their weekly email is off, and yours only go to readers who get it."
                    : suspended || page.deletingAt
                      ? "their account is suspended or being deleted."
                      : null
            }
          />
          <NextWeekly readerId={page.id} />
        </>
      )}

      <div className="grid grid-cols-[1fr_19rem] items-start gap-5 upto-720:grid-cols-1">
        <section className={styles.panel}>
          <nav className={styles.tabs} aria-label="Their things">
            {TABS.map((name) => (
              <button
                key={name}
                type="button"
                className={clsx(styles.tab, tab === name && styles.tabOn)}
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </nav>

          {tab === "Activity" &&
            (page.events.length ? (
              <ul className={styles.rows}>
                {page.events.map((e, i) => (
                  <li key={i} className="flex gap-3 py-1.5 text-[0.9rem]">
                    <span
                      className={clsx(
                        styles.when,
                        "w-36 shrink-0 whitespace-nowrap",
                      )}
                    >
                      {when(e.at)}
                    </span>
                    <span>
                      <span className="mr-1.5 font-mono text-[0.68rem] tracking-[0.06em] text-accent-ink uppercase">
                        {EVENT_WORDS[e.kind] ?? e.kind}
                      </span>
                      {e.series}
                      {e.volume !== null && ` vol. ${e.volume}`}
                      {e.amount < 0 && " (taken back)"}
                      {e.amount > 1 && ` ×${e.amount}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.sub}>No shelf changes yet.</p>
            ))}

          {tab === "Shelf" && (
            <>
              {page.shelf.length ? (
                <ul className="flex flex-col">
                  {page.shelf.map((series) => (
                    <ShelfRow
                      // a fresh form whenever the series changes, so an
                      // edit never sends an old value as new
                      key={`${series.id}:${series.updatedAt}`}
                      readerId={page.id}
                      series={series}
                      canChange={canChange}
                      onChanged={reload}
                    />
                  ))}
                </ul>
              ) : (
                <p className={styles.sub}>Their shelf is empty.</p>
              )}
              {canChange && (
                <Reasoned
                  label="Add a series for them"
                  run={(reason) =>
                    act.addSeries(page.id, addName.trim(), reason)
                  }
                  onDone={() => {
                    setAddName("");
                    reload();
                  }}
                >
                  <label className={form.field}>
                    <span className={form.label}>Series name</span>
                    <input
                      className={form.input}
                      value={addName}
                      maxLength={200}
                      onChange={(e) => setAddName(e.target.value)}
                    />
                  </label>
                </Reasoned>
              )}
            </>
          )}

          {tab === "Reviews" &&
            (page.reviews.length ? (
              <ul className={styles.rows}>
                {page.reviews.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1 py-2">
                    <span>
                      <b>
                        {r.title ?? `${r.seriesSlug} vol. ${r.volume ?? "?"}`}
                      </b>{" "}
                      {"★".repeat(r.rating)}
                      {r.status !== "shown" && (
                        <span className={clsx(styles.chip, "ml-2")}>
                          {r.status}
                        </span>
                      )}
                    </span>
                    {r.body && <span className={styles.text}>{r.body}</span>}
                    <span className={styles.when}>{when(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.sub}>No reviews yet.</p>
            ))}

          {tab === "To buy" &&
            (page.toBuy.length ? (
              <ul className={styles.rows}>
                {page.toBuy.map((t) => (
                  <li key={t.isbn13} className={styles.row}>
                    <Link className={styles.link} to={`/prices/${t.isbn13}`}>
                      {t.title ?? t.isbn13}
                    </Link>
                    <span className={styles.note}>
                      {t.alertCents
                        ? `alert at $${(t.alertCents / 100).toFixed(2)}`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.sub}>Nothing to buy.</p>
            ))}

          {tab === "Follows" && (
            <div className="grid grid-cols-2 gap-4 upto-520:grid-cols-1">
              <div>
                <h3 className="font-semibold">
                  Follows ({page.following.length})
                </h3>
                <ul>
                  {page.following.map((f) => (
                    <li key={f.id}>
                      <Link
                        className={styles.link}
                        to={`/owner/people/${f.id}`}
                      >
                        {f.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold">
                  Followed by ({page.followers.length})
                </h3>
                <ul>
                  {page.followers.map((f) => (
                    <li key={f.id}>
                      <Link
                        className={styles.link}
                        to={`/owner/people/${f.id}`}
                      >
                        {f.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <p className={styles.note}>
                Blocks {page.blocks.blocking} · blocked by{" "}
                {page.blocks.blockedBy}
              </p>
            </div>
          )}

          {tab === "Log" && <TheirLog id={page.id} />}
        </section>

        <div className="flex flex-col gap-5">
          {isOwner && (
            <section className={styles.panel} aria-labelledby="notes-title">
              <h2 id="notes-title" className={styles.title}>
                Notes
              </h2>
              <p className={styles.note}>
                Private: only you see these, never a moderator or viewer.
              </p>
              <textarea
                className={clsx(form.input, "min-h-24")}
                value={note ?? ""}
                readOnly={!isOwner}
                onChange={(e) => {
                  setNote(e.target.value);
                  setNoteSaved(false);
                }}
              />
              {isOwner && (
                <>
                  <button
                    type="button"
                    className="btn self-start"
                    disabled={savingNote}
                    onClick={() => {
                      setSavingNote(true);
                      setNoteProblem(null);
                      act
                        .note(page.id, note ?? "")
                        .then(
                          () => setNoteSaved(true),
                          (e: Error) => setNoteProblem(e.message),
                        )
                        .finally(() => setSavingNote(false));
                    }}
                  >
                    {savingNote ? "Saving…" : "Save notes"}
                  </button>
                  <p role="status" className={styles.note}>
                    {noteSaved ? "Saved." : ""}
                  </p>
                  {noteProblem && (
                    <p role="alert" className={styles.problem}>
                      {noteProblem}
                    </p>
                  )}
                </>
              )}
            </section>
          )}
          {!page.sharing.code ? null : (
            <a
              className={styles.link}
              href={`/u/${page.sharing.code}`}
              target="_blank"
              rel="noreferrer"
            >
              See their shared shelf as others do
            </a>
          )}
        </div>
      </div>

      {canModerate && (
        <section
          className={clsx(styles.panel, "border-accent")}
          aria-labelledby="actions-title"
        >
          <h2 id="actions-title" className={styles.title}>
            Account
          </h2>
          <p className={styles.note}>
            Each asks why, goes in the Log, and most can be undone from there.
            The riskier ones ask you to have signed in within 30 minutes.
            {!isOwner &&
              " As a moderator you can rename, suspend for up to 30 days, and turn off a shared shelf."}
          </p>
          <div className="grid grid-cols-2 gap-4 upto-720:grid-cols-1">
            <Reasoned
              label="Rename"
              summary={`Changes ${page.name}'s username to ${newName.trim() || "…"}. Their reviews and shared shelf show the new name; they sign in with it.`}
              done={`Renamed ${page.name} to ${newName.trim()}.`}
              run={(reason) => act.rename(page.id, newName.trim(), reason)}
              onDone={reload}
            >
              <label className={form.field}>
                <span className={form.label}>New username</span>
                <input
                  className={form.input}
                  value={newName}
                  maxLength={40}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </label>
            </Reasoned>
            {!isOwner ? null : premiumElsewhere ? (
              <p className={styles.note}>
                {page.plan.store
                  ? "They pay for Premium through the App Store or Google Play: it's changed there."
                  : "They already have everything, for good."}
              </p>
            ) : (
              <Reasoned
                label={premium ? "Change Premium" : "Give Premium"}
                run={(reason) => act.premium(page.id, premiumUntil, reason)}
                onDone={reload}
              >
                <label className={form.field}>
                  <span className={form.label}>
                    Premium until (end of that day, Pacific)
                  </span>
                  <input
                    type="date"
                    className={form.input}
                    value={premiumUntil}
                    onChange={(e) => setPremiumUntil(e.target.value)}
                  />
                </label>
              </Reasoned>
            )}
            {isOwner && premium && !premiumElsewhere && (
              <Reasoned
                label="Take Premium away"
                summary={`Ends ${page.name}'s Premium now. Their shelf stays; the Premium tools go.`}
                done={`Took Premium away from ${page.name}.`}
                danger
                run={(reason) => act.premium(page.id, null, reason)}
                onDone={reload}
              />
            )}
            {isOwner && !page.robot && (
              <Reasoned
                key={page.notCounted ? "count" : "leave-out"}
                label={
                  page.notCounted ? "Count them in stats" : "Leave out of stats"
                }
                summary={
                  page.notCounted
                    ? `Counts ${page.name} as a reader again.`
                    : `For a tester or a store reviewer: ${page.name} stays as they are, but no number on Stats counts them.`
                }
                done={
                  page.notCounted
                    ? `${page.name} counts in the stats again.`
                    : `${page.name} is left out of the stats.`
                }
                run={(reason) => act.counted(page.id, page.notCounted, reason)}
                onDone={reload}
              />
            )}
            {isOwner && (
              <Reasoned
                label="Sign out everywhere"
                summary={`Signs ${page.name} out on every phone and browser. They can sign in again at once.`}
                done={`Signed ${page.name} out everywhere.`}
                run={(reason) => act.signOut(page.id, reason)}
                onDone={reload}
              />
            )}
            {isOwner && page.email && page.emailConfirmed && (
              <Reasoned
                label="Send a password reset link"
                run={(reason) => act.resetLink(page.id, reason)}
                done="Sent. The link works for 15 minutes."
              />
            )}
            {page.sharing.on && (
              <Reasoned
                label="Turn off their shared shelf"
                summary={`Turns off ${page.name}'s shared shelf: its link stops working until they turn it on again.`}
                done={`Turned off ${page.name}'s shared shelf.`}
                danger
                run={(reason) => act.sharing(page.id, false, reason)}
                onDone={reload}
              />
            )}
            {isOwner && (
              <Reasoned
                label="Download their data"
                run={(reason) => downloadExport(page.id, page.name, reason)}
                done="Downloaded."
              />
            )}
            {suspended ? (
              <Reasoned
                key="lift"
                label="Lift the suspension"
                summary={`Lets ${page.name} sign in again now.`}
                done={`Lifted ${page.name}'s suspension.`}
                run={(reason) => act.unsuspend(page.id, reason)}
                onDone={reload}
              />
            ) : (
              <Reasoned
                key="suspend"
                label="Suspend"
                summary={`Signs ${page.name} out now and stops them signing in until the end of ${suspendUntil} (Pacific)${suspendMessage.trim() ? `, telling them: “${suspendMessage.trim()}”` : ""}.`}
                done={`Suspended ${page.name} until ${suspendUntil}.`}
                danger
                run={(reason) =>
                  act.suspend(
                    page.id,
                    suspendUntil,
                    suspendMessage.trim(),
                    reason,
                  )
                }
                onDone={reload}
              >
                <label className={form.field}>
                  <span className={form.label}>
                    Until (end of that day, Pacific)
                  </span>
                  <input
                    type="date"
                    className={form.input}
                    value={suspendUntil}
                    // a moderator's suspension is 30 days at most
                    max={isOwner ? undefined : pacificDaysOut(30)}
                    onChange={(e) => setSuspendUntil(e.target.value)}
                  />
                </label>
                <label className={form.field}>
                  <span className={form.label}>
                    What they're told when they sign in
                  </span>
                  <input
                    className={form.input}
                    value={suspendMessage}
                    maxLength={300}
                    onChange={(e) => setSuspendMessage(e.target.value)}
                    placeholder="Spam in reviews."
                  />
                </label>
              </Reasoned>
            )}
            {isOwner && !page.deletingAt && (
              <Reasoned
                label="Delete account"
                summary={`Closes ${page.name}'s account now and erases it for good in 30 days. Until then you can undo it from the Log.`}
                done={`Deleted ${page.name}'s account. It's erased in 30 days.`}
                doing="Deleting…"
                danger
                confirm={page.name}
                run={(reason) => act.remove(page.id, reason)}
                onDone={reload}
              >
                <p className={styles.note}>
                  Closed at once: signed out, can't sign in, reviews hidden,
                  shared shelf off. Erased for good after 30 days; undo it from
                  the Log until then.
                </p>
              </Reasoned>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
