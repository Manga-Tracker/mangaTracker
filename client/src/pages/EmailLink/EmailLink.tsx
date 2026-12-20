// The page a link in one of our emails opens (/email/confirm/:code and
// /email/unsubscribe/:code). Nobody has to be signed in: the code in the
// link says whose it is.
//
// Both wait for one press here: a mail scanner opens every link in an inbox,
// and mustn't start someone's weekly email or stop it.
import { useState } from "react";
import { NavLink, useParams, useSearchParams } from "react-router";
import Spread from "../../components/authArt/Spread";
import { apiFetch } from "../../lib/api";
import { usePrivatePage } from "../../lib/seo";
import { authStyles as styles } from "../../styles/auth";

// the server's answer for a code nobody has (an old link)
const NO_SUCH_LINK = 404;

// asking: about to ask, or asking now; done; gone: the link is no good;
// unreachable: the server didn't answer
type Stage = "ready" | "asking" | "done" | "gone" | "unreachable";

export default function EmailLink({
  action,
}: {
  action: "confirm" | "unsubscribe";
}) {
  const { code = "" } = useParams();
  const confirming = action === "confirm";
  usePrivatePage(confirming ? "Confirm your email" : "Unsubscribe");
  const [stage, setStage] = useState<Stage>("ready");
  // confirmed: whether their weekly email is on (the link may have been for
  // the address alone)
  const [weekly, setWeekly] = useState(false);
  // their weekly email waits for this (?weekly): it's chosen here, with what
  // that yes covers beside the button, or the address is confirmed alone
  const asksWeekly = useSearchParams()[0].has("weekly");
  const [addressOnly, setAddressOnly] = useState(false);

  const ask = async (alone = addressOnly) => {
    setAddressOnly(alone);
    setStage("asking");
    try {
      const result = await apiFetch(
        `/api/email/${action}/${encodeURIComponent(code)}`,
        {
          method: "POST",
          ...(confirming &&
            alone && {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ addressOnly: true }),
            }),
        },
      );
      if (!result.ok)
        return setStage(
          result.status === NO_SUCH_LINK ? "gone" : "unreachable",
        );
      if (confirming) {
        const said = (await result.json()) as { weekly?: boolean };
        setWeekly(Boolean(said.weekly));
      }
      setStage("done");
    } catch {
      setStage("unreachable");
    }
  };

  if (stage === "gone")
    return (
      <Spread
        sfx="Too late!"
        line="A new email address gets new links."
        title="Link ran out"
      >
        <p className={styles.lead}>
          This link doesn't work any more. The weekly email is switched on and
          off in your settings.
        </p>
        <ToSettings primary />
      </Spread>
    );

  if (stage === "unreachable")
    return (
      <Spread
        sfx="Hold on!"
        line="Your link is fine. We just couldn't use it."
        title="Couldn't reach us"
      >
        <p className={styles.lead}>
          We couldn't reach Manga Tracker. Nothing has changed yet.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          onClick={() => void ask()}
        >
          Try again
        </button>
      </Spread>
    );

  if (confirming)
    return stage === "done" ? (
      <Spread
        sfx="You're in!"
        line={
          weekly ? "We only write when there's news." : "That's all we needed."
        }
        title="Email confirmed"
      >
        <p className={styles.lead}>
          {weekly
            ? "Your weekly email is on. It comes when there's news for your shelf: volumes out and release days coming up."
            : "You can sign in with this email now, and reset your password if you forget it. Your weekly email is off."}
        </p>
        <ToTheShelf />
      </Spread>
    ) : (
      <Spread
        sfx="Almost!"
        line="One press and you're done."
        title="Confirm your email"
      >
        <p className={styles.lead}>
          {asksWeekly
            ? "The weekly email tells you when your next volumes come out, only when there's news. We may also send a welcome, a tip, or a note when volumes pile up while you're away. Stop any time: each has an Unsubscribe link."
            : "Press the button if this email is yours. If your weekly email is switched on, this starts it too."}
        </p>
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          disabled={stage === "asking"}
          onClick={() => void ask(false)}
        >
          {stage === "asking"
            ? "One moment…"
            : asksWeekly
              ? "Confirm and get the weekly email"
              : "Confirm my email"}
        </button>
        {asksWeekly && (
          <button
            type="button"
            className="btn btn-lg btn-block mt-3"
            disabled={stage === "asking"}
            onClick={() => void ask(true)}
          >
            Just confirm my email
          </button>
        )}
      </Spread>
    );

  return stage === "done" ? (
    <Spread
      sfx="You're in!"
      line="We only write when there's news."
      title="Email confirmed"
    >
      <p className={styles.lead}>
        Your weekly email is on. It comes when there&apos;s news for your shelf:
        volumes out and release days coming up.
      </p>
      <ToTheShelf />
    </Spread>
  ) : (
    <Spread sfx="One sec!" line="Checking your link." title="Confirming…">
      <p className={styles.lead} aria-busy>
        Checking your link.
      </p>
    </Spread>
  );

  return stage === "done" ? (
    <Spread
      sfx="Done!"
      line="Your shelf stays right where it is."
      title="Unsubscribed"
    >
      <p className={styles.lead}>
        You won't get the weekly email any more. Your account and your shelf are
        untouched.
      </p>
      <ToSettings />
    </Spread>
  ) : (
    <Spread
      sfx="Leaving?"
      line="One press and the emails stop."
      title="Stop the weekly email?"
    >
      <p className={styles.lead}>
        You'll stop getting news about your shelf by email. Nothing else
        changes.
      </p>
      <button
        type="button"
        className="btn btn-primary btn-lg btn-block"
        disabled={stage === "asking"}
        onClick={() => void ask()}
      >
        {stage === "asking" ? "Unsubscribing…" : "Unsubscribe"}
      </button>
      <p className={styles.switchRow}>
        Changed your mind?{" "}
        <NavLink to="/shelf" viewTransition>
          Keep getting it
        </NavLink>
      </p>
    </Spread>
  );
}

const ToTheShelf = () => (
  <NavLink
    to="/shelf"
    viewTransition
    className="btn btn-primary btn-lg btn-block"
  >
    Open my shelf
  </NavLink>
);

// "Changed your mind?" after unsubscribing; the way on for a dead link
const ToSettings = ({ primary = false }: { primary?: boolean }) =>
  primary ? (
    <NavLink
      to="/settings/new-releases"
      viewTransition
      className="btn btn-primary btn-lg btn-block"
    >
      Open settings
    </NavLink>
  ) : (
    <p className={styles.switchRow}>
      Changed your mind? Switch it back on in{" "}
      <NavLink to="/settings/new-releases" viewTransition>
        Settings
      </NavLink>
    </p>
  );
