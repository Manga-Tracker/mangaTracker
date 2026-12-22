// /owner/messages  The owner writing to readers, one place for both ways:
// an email (EmailComposer.tsx) or an alert on their phones (Push.tsx).
// Which one is in the address (?how=alert), so a link opens the right one
// (/owner/push comes here). One reader's own: their page in People
import { useSearchParams } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import { pricesStyles } from "../Prices/styles";
import EmailComposer from "./EmailComposer";
import { PushComposer } from "./Push";
import { ownerStyles as styles } from "./ownerStyles";

const WAYS = [
  ["email", "Email", "Longer, in their inbox. Best for a personal note."],
  ["alert", "Phone alert", "A line on their phone. Best for quick news."],
] as const;
type Way = (typeof WAYS)[number][0];

export default function Messages() {
  usePrivatePage("Messages");
  const [params, setParams] = useSearchParams();
  const how: Way = params.get("how") === "alert" ? "alert" : "email";
  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>Messages</h1>
      <p className={styles.sub}>
        Write to your readers yourself. To one person, open them in People:
        their page has the same, with their next weekly email.
      </p>
      <div
        className="grid grid-cols-2 gap-2"
        role="radiogroup"
        aria-label="How"
      >
        {WAYS.map(([way, name, more]) => (
          <label
            key={way}
            className={clsx(
              styles.choice,
              "flex-col items-start gap-0.5 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
              how === way ? styles.choiceOn : styles.choiceOff,
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name="how"
              checked={how === way}
              onChange={() =>
                setParams(way === "email" ? {} : { how: way }, {
                  replace: true,
                })
              }
            />
            <span className="font-semibold">{name}</span>
            <span className="text-[0.82rem] font-normal opacity-80">
              {more}
            </span>
          </label>
        ))}
      </div>
      {how === "email" ? (
        <EmailComposer key="email" />
      ) : (
        <PushComposer key="alert" />
      )}
    </div>
  );
}
