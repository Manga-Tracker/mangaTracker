// /owner/privacy  Privacy requests: a reader asks, by email or otherwise,
// for a copy of their data, for it to be deleted or corrected. Each is
// noted here with when it's due (30 days), then marked done with what was
// done, as the record that it was answered. The work itself is on the
// reader's page (download their data, delete the account). Server
// src/owner/privacyRouter.ts
import { pricesStyles } from "../Prices/styles";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  getPrivacyRequests,
  privacyActions as act,
  PRIVACY_KINDS,
  type PrivacyKind,
  type PrivacyRequest,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const kindName = (kind: PrivacyKind) =>
  PRIVACY_KINDS.find(([k]) => k === kind)?.[1] ?? kind;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const daysLeft = (iso: string) =>
  Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);

export default function PrivacyRequests() {
  usePrivatePage("Privacy requests");
  const [lists, setLists] = useState<{
    open: PrivacyRequest[];
    closed: PrivacyRequest[];
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getPrivacyRequests(controller.signal).then(
      (got) => {
        setLists(got);
        setProblem(null);
      },
      (e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      },
    );
    return () => controller.abort();
  }, [loads]);
  const reload = () => setLoads((n) => n + 1);

  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>Privacy requests</h1>
      <p className={styles.sub}>
        When a reader asks for their data, or for it to be deleted or corrected,
        note it here. Answer within 30 days, then mark it done with what you
        did. Downloading their data and deleting their account are on their page
        in People.
      </p>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {!lists && !problem && <div className="skeleton h-40" aria-busy="true" />}
      {lists && (
        <>
          <section className={styles.panel} aria-labelledby="open-title">
            <h2 id="open-title" className={styles.title}>
              Waiting ({lists.open.length})
            </h2>
            {lists.open.length ? (
              <ul className={styles.list}>
                {lists.open.map((r) => (
                  <Request
                    key={`${r.id}:${loads}`}
                    request={r}
                    onChanged={reload}
                  />
                ))}
              </ul>
            ) : (
              <p className={styles.note}>Nothing waiting.</p>
            )}
            <AddRequest key={loads} onChanged={reload} />
          </section>
          {lists.closed.length > 0 && (
            <section className={styles.panel} aria-labelledby="closed-title">
              <h2 id="closed-title" className={styles.title}>
                Answered
              </h2>
              <ul className={styles.list}>
                {lists.closed.map((r) => (
                  <Request
                    key={`${r.id}:${loads}`}
                    request={r}
                    onChanged={reload}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Request({
  request: r,
  onChanged,
}: {
  request: PrivacyRequest;
  onChanged: () => void;
}) {
  // each its own words: what was done, or why it was refused
  const [outcome, setOutcome] = useState("");
  const [why, setWhy] = useState("");
  const left = daysLeft(r.dueAt);
  return (
    <li className={styles.item}>
      <div className={styles.meta}>
        <b>{kindName(r.kind)}</b>
        {r.status === "open" ? (
          <span className={left <= 7 ? styles.chipHot : styles.chip}>
            {left < 0 ? `${-left} days late` : `due in ${left} days`}
          </span>
        ) : (
          <span className={styles.chip}>{r.status}</span>
        )}
        <span className={styles.when}>came {day(r.receivedAt)}</span>
      </div>
      <p className={styles.text}>
        {r.contact}
        {r.user && (
          <>
            {" · "}
            <Link className={styles.link} to={`/owner/people/${r.user.id}`}>
              {r.user.username}&apos;s page
            </Link>
          </>
        )}
      </p>
      {r.details && <p className={styles.text}>{r.details}</p>}
      {r.status !== "open" && (
        <p className={clsx(styles.text, "text-ink-soft")}>
          {r.status === "done" ? "Done" : "Refused"}
          {r.doneAt ? ` ${day(r.doneAt)}` : ""}
          {r.doneBy ? ` by ${r.doneBy}` : ""}
          {r.outcome ? `: ${r.outcome}` : ""}
        </p>
      )}
      <div className={styles.actions}>
        {r.status === "open" ? (
          <>
            <Reasoned
              label="Done"
              run={(reason) => act.status(r.id, "done", outcome, reason)}
              onDone={onChanged}
            >
              <label className={form.field}>
                <span className={form.label}>
                  What you did (kept as the record)
                </span>
                <input
                  className={form.input}
                  value={outcome}
                  maxLength={1000}
                  placeholder="Sent their data file by email"
                  onChange={(e) => setOutcome(e.target.value)}
                />
              </label>
            </Reasoned>
            <Reasoned
              label="Refuse"
              danger
              run={(reason) => act.status(r.id, "refused", why, reason)}
              onDone={onChanged}
            >
              <label className={form.field}>
                <span className={form.label}>Why (kept as the record)</span>
                <input
                  className={form.input}
                  value={why}
                  maxLength={1000}
                  placeholder="Couldn't confirm it was their account"
                  onChange={(e) => setWhy(e.target.value)}
                />
              </label>
            </Reasoned>
          </>
        ) : (
          <Reasoned
            label="Open again"
            run={(reason) => act.status(r.id, "open", "", reason)}
            onDone={onChanged}
          />
        )}
      </div>
    </li>
  );
}

function AddRequest({ onChanged }: { onChanged: () => void }) {
  const [kind, setKind] = useState<PrivacyKind>("export");
  const [username, setUsername] = useState("");
  const [contact, setContact] = useState("");
  const [details, setDetails] = useState("");
  const [receivedOn, setReceivedOn] = useState("");
  return (
    <Reasoned
      label="Note a request"
      run={(reason) =>
        act.add(
          {
            kind,
            username: username.trim(),
            contact: contact.trim(),
            details: details.trim(),
            receivedOn,
          },
          reason,
        )
      }
      onDone={onChanged}
    >
      <div className="grid grid-cols-2 gap-3 upto-520:grid-cols-1">
        <label className={form.field}>
          <span className={form.label}>What they asked for</span>
          <select
            className={form.select}
            value={kind}
            onChange={(e) => setKind(e.target.value as PrivacyKind)}
          >
            {PRIVACY_KINDS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={form.field}>
          <span className={form.label}>Their username, if known</span>
          <input
            className={form.input}
            value={username}
            maxLength={40}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
      </div>
      <label className={form.field}>
        <span className={form.label}>How they asked (to answer them)</span>
        <input
          className={form.input}
          value={contact}
          maxLength={200}
          placeholder="Email to support, from their address"
          onChange={(e) => setContact(e.target.value)}
        />
      </label>
      <label className={form.field}>
        <span className={form.label}>What they said</span>
        <textarea
          className={clsx(form.input, "min-h-20")}
          value={details}
          maxLength={2000}
          onChange={(e) => setDetails(e.target.value)}
        />
      </label>
      <label className={form.field}>
        <span className={form.label}>When it came (empty: today)</span>
        <input
          className={clsx(form.input, "w-auto!")}
          type="date"
          value={receivedOn}
          onChange={(e) => setReceivedOn(e.target.value)}
        />
      </label>
    </Reasoned>
  );
}
