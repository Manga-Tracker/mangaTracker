// "Write to them" on a reader's page (Reader.tsx): an email or a phone
// alert to this one reader, folded shut until asked for. The same forms as
// the Messages page, with who it goes to already chosen
import { useState } from "react";
import clsx from "clsx";
import EmailComposer from "./EmailComposer";
import { PushComposer } from "./Push";
import { ownerStyles as styles } from "./ownerStyles";

type Way = "email" | "alert" | null;

export default function ReachOut({
  username,
  noEmail,
}: {
  username: string;
  // why an email can't reach them, or null when one can
  noEmail: string | null;
}) {
  const [way, setWay] = useState<Way>(null);
  // each form stays once opened (only hidden), so switching between them,
  // or closing one, never loses what's written
  const [opened, setOpened] = useState<Set<Way>>(new Set());
  const open = (next: Way) => {
    setWay(next);
    if (next) setOpened((was) => new Set(was).add(next));
  };
  return (
    <section className={styles.panel} aria-labelledby="reach-out">
      <h2 id="reach-out" className={styles.title}>
        Write to them
      </h2>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={clsx("btn", way === "email" && "btn-primary")}
          aria-pressed={way === "email"}
          disabled={noEmail !== null}
          onClick={() => open(way === "email" ? null : "email")}
        >
          Email
        </button>
        <button
          type="button"
          className={clsx("btn", way === "alert" && "btn-primary")}
          aria-pressed={way === "alert"}
          onClick={() => open(way === "alert" ? null : "alert")}
        >
          Phone alert
        </button>
      </div>
      {noEmail && <p className={styles.note}>No email: {noEmail}</p>}
      {opened.has("email") && (
        <div hidden={way !== "email"}>
          <EmailComposer reader={username} />
        </div>
      )}
      {opened.has("alert") && (
        <div hidden={way !== "alert"}>
          <PushComposer reader={username} />
        </div>
      )}
    </section>
  );
}
