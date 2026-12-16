// /owner/push  An alert to readers' phones and browsers: everyone, Premium
// readers, the readers of one series, or one reader. First how many it
// would reach; sending names that number, so it never goes to more people
// than shown. Only readers who left release alerts on get it, never a
// closed or suspended account. It can't be unsent (server
// src/owner/pushRouter.ts)
import { pricesStyles } from "../Prices/styles";
import { useRef, useState } from "react";

// words a promotional alert is made of
const PROMO =
  /\b(sale|sales|discount|discounts|coupon|coupons|promo|deal|deals|premium|subscribe|upgrade|% off|percent off|black friday|cyber monday)\b|\d+\s*% off/i;
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  countPush,
  sendPush,
  type PushAudience,
  type PushTo,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const AUDIENCES: [PushAudience, string][] = [
  ["everyone", "Everyone with alerts on"],
  ["premium", "Premium readers"],
  ["series", "Readers with one series on their shelf"],
  ["reader", "One reader"],
];

export default function Push() {
  usePrivatePage("Push");
  // nothing chosen to start with: the widest audience is never the default
  const [audience, setAudience] = useState<PushAudience | null>(null);
  const [series, setSeries] = useState("");
  const [username, setUsername] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/");
  const [count, setCount] = useState<{
    readers: number;
    devices: number;
  } | null>(null);
  const [counting, setCounting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  // reads like an ad: sent only once the owner says it's news
  const [isNews, setIsNews] = useState(false);

  const to: PushTo = {
    audience: audience ?? "reader",
    ...(audience === "series" && { series: series.trim() }),
    ...(audience === "reader" && { username: username.trim() }),
  };
  // anything about who gets it changed: count again before sending (and an
  // answer to an older count is dropped)
  const asked = useRef(0);
  const changed = () => {
    asked.current++;
    setCount(null);
  };

  const look = async () => {
    setCounting(true);
    setSent(null);
    setProblem(null);
    const mine = ++asked.current;
    try {
      const got = await countPush(to);
      if (mine === asked.current) setCount(got);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setCounting(false);
    }
  };

  // Apple's rule 4.5.4: no promotional alerts readers didn't ask for. These
  // reach readers who turned on release alerts, so a sale or Premium
  // message needs a second look
  const promotional = PROMO.test(`${title} ${body}`);
  const ready =
    (!promotional || isNews) &&
    audience !== null &&
    title.trim().length > 0 &&
    body.trim().length > 0 &&
    (audience !== "series" || series.trim()) &&
    (audience !== "reader" || username.trim());

  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>Push</h1>
      <p className={styles.sub}>
        An alert on readers&apos; phones and browsers. It only reaches readers
        who left release alerts on, between 9am and 8pm their time (the rest get
        it in their morning), and it can&apos;t be taken back once sent. Keep it
        to news about the site and their books: Apple doesn&apos;t allow
        promotional alerts readers didn&apos;t ask for.
      </p>

      <section className={styles.panel} aria-labelledby="push-who">
        <h2 id="push-who" className={styles.title}>
          Who
        </h2>
        <div className={styles.choices} role="radiogroup" aria-label="Who">
          {AUDIENCES.map(([value, name]) => (
            <label
              key={value}
              className={clsx(
                styles.choice,
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                audience === value ? styles.choiceOn : styles.choiceOff,
              )}
            >
              <input
                type="radio"
                className="sr-only"
                name="audience"
                checked={audience === value}
                onChange={() => {
                  setAudience(value);
                  changed();
                }}
              />
              {name}
            </label>
          ))}
        </div>
        {audience === "series" && (
          <label className={form.field}>
            <span className={form.label}>The series, as shelves name it</span>
            <input
              className={form.input}
              value={series}
              maxLength={200}
              placeholder="Frieren: Beyond Journey's End"
              onChange={(e) => {
                setSeries(e.target.value);
                changed();
              }}
            />
          </label>
        )}
        {audience === "reader" && (
          <label className={form.field}>
            <span className={form.label}>Their username</span>
            <input
              className={form.input}
              value={username}
              maxLength={40}
              onChange={(e) => {
                setUsername(e.target.value);
                changed();
              }}
            />
          </label>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="push-what">
        <h2 id="push-what" className={styles.title}>
          What
        </h2>
        <label className={form.field}>
          <span className={form.label}>Title ({65 - title.length} left)</span>
          <input
            className={form.input}
            value={title}
            maxLength={65}
            placeholder="New: box sets on every series page"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>Message ({240 - body.length} left)</span>
          <textarea
            className={clsx(form.input, "min-h-20")}
            value={body}
            maxLength={240}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>
            The page it opens. In the phone app: a series or volume page,
            /new-releases, /to-buy or /after-the-anime; anything else opens the
            app
          </span>
          <input
            className={form.input}
            value={url}
            maxLength={200}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        {promotional && (
          <div className="flex flex-col gap-2 border-[1.5px] border-line bg-paper-2 p-3">
            <p className="text-[0.92rem]">
              This reads like an ad (a sale, a discount or Premium). Alerts only
              reach readers who turned on release alerts, and Apple doesn&apos;t
              allow promotional ones they didn&apos;t ask for: the app can be
              pulled for it. Put sales in the weekly email or on the site
              instead.
            </p>
            <label className="flex items-start gap-2 text-[0.92rem]">
              <input
                type="checkbox"
                className="mt-1"
                checked={isNews}
                onChange={(e) => setIsNews(e.target.checked)}
              />
              It&apos;s news about the site or their books, not an ad
            </label>
          </div>
        )}
        {(title || body) && (
          <div
            className="flex max-w-sm flex-col gap-1 border-[1.5px] border-line bg-paper px-3 py-2"
            aria-label="How it looks"
          >
            <span className={styles.note}>Manga Tracker · now</span>
            <b className="leading-tight">{title || "Title"}</b>
            <span className="text-[0.9rem] leading-snug">
              {body || "Message"}
            </span>
          </div>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="push-send">
        <h2 id="push-send" className={styles.title}>
          Send
        </h2>
        <button
          type="button"
          className="btn self-start"
          disabled={counting || !ready}
          onClick={() => void look()}
        >
          {counting ? "Counting…" : "Count who gets it"}
        </button>
        {!ready && !counting && (
          <p className={styles.note}>
            Choose who gets it, and write a title and a message, to count.
          </p>
        )}
        {count && (
          <p role="status">
            Reaches <b>{count.readers}</b>{" "}
            {count.readers === 1 ? "reader" : "readers"} on {count.devices}{" "}
            {count.devices === 1 ? "device" : "devices"}.
          </p>
        )}
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
        <p role="status" className={styles.note}>
          {sent ?? ""}
        </p>
        {count && count.readers > 0 && ready && (
          <Reasoned
            label={`Send to ${count.readers} ${count.readers === 1 ? "reader" : "readers"}`}
            doing="Sending…"
            danger
            confirm={String(count.readers)}
            run={(reason) =>
              sendPush(
                to,
                { title: title.trim(), body: body.trim(), url: url.trim() },
                count.readers,
                reason,
              )
            }
            onDone={() => {
              setSent(
                `Sent to ${count.readers} ${count.readers === 1 ? "reader" : "readers"}. It reaches phones over the next minute.`,
              );
              setCount(null);
              setTitle("");
              setBody("");
            }}
          />
        )}
      </section>
    </div>
  );
}
