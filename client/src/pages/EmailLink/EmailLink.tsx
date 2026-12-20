// The page a link in one of our emails opens (/email/confirm/:code and
// /email/unsubscribe/:code). Nobody has to be signed in: the code in the
// link says whose it is.
//
// Both wait for one press here: a mail scanner opens every link in an inbox,
// and mustn't start someone's weekly email or stop it.
import { useEffect, useRef, useState } from "react";
import { NavLink, useParams, useSearchParams } from "react-router";
import Spread from "../../components/authArt/Spread";
import { apiFetch } from "../../lib/api";
import { usePrivatePage } from "../../lib/seo";
import { authStyles as styles } from "../../styles/auth";

// the server's answers for a code nobody has (an old link) and for one that
// can't be a code (a link cut short): trying again won't help
const NO_SUCH_LINK = [404, 400];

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
  // their weekly email waits for this (?weekly): it's chosen here,
  // or the address is confirmed alone
  const asksWeekly = useSearchParams()[0].has("weekly");
  // what they chose, sent again by "Try again". Undefined: not asked, and
  // the server leaves their weekly email as it is
  const [choice, setChoice] = useState<boolean>();
  // a press disables its button, which drops the focus: what came of it
  // takes it, so a screen reader says so
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (stage !== "ready" && stage !== "asking") title.current?.focus();
  }, [stage]);

  const ask = async (wantsWeekly = choice) => {
    setChoice(wantsWeekly);
    setStage("asking");
    try {
      const result = await apiFetch(
        `/api/email/${action}/${encodeURIComponent(code)}`,
        {
          method: "POST",
          // (apiFetch turns it into JSON)
          ...(wantsWeekly !== undefined && { body: { weekly: wantsWeekly } }),
        },
      );
      if (!result.ok)
        return setStage(
          NO_SUCH_LINK.includes(result.status) ? "gone" : "unreachable",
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
        titleRef={title}
        sfx="Too late!"
        line="This one's old."
        title="Link ran out"
      >
        <p className={styles.lead}>Manage your emails in Settings.</p>
        {/* a new confirm link is sent from Account */}
        <NavLink
          to={confirming ? "/settings/account" : "/settings/new-releases"}
          viewTransition
          className="btn btn-primary btn-lg btn-block"
        >
          Open settings
        </NavLink>
      </Spread>
    );

  if (stage === "unreachable")
    return (
      <Spread
        titleRef={title}
        sfx="Hold on!"
        line="Give it another go."
        title="Couldn't reach us"
      >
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
        titleRef={title}
        sfx="You're in!"
        line="All set."
        title="Email confirmed"
      >
        <p className={styles.lead}>
          Your weekly email is {weekly ? "on" : "off"}.
          {!weekly && (
            <>
              {" "}
              <NavLink
                to="/settings/new-releases"
                viewTransition
                className="font-semibold text-ink underline decoration-accent underline-offset-3"
              >
                Turn it on in Settings
              </NavLink>
            </>
          )}
        </p>
        <ToTheShelf />
      </Spread>
    ) : (
      <Spread
        titleRef={title}
        sfx="Almost!"
        line={asksWeekly ? "Pick one." : "One press!"}
        title="Confirm your email"
      >
        {/* (without ?weekly there's nothing to add: the weekly email is off,
            or it's an older email that said the press starts it) */}
        {asksWeekly && (
          <>
            <p className={styles.lead}>Want weekly news about your shelf?</p>
            <p className="-mt-3 mb-5 text-[0.85rem] leading-[1.45] text-muted">
              Unsubscribe anytime.
            </p>
          </>
        )}
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          disabled={stage === "asking"}
          onClick={() => void ask(asksWeekly || undefined)}
        >
          {stage === "asking" && choice !== false
            ? "One moment…"
            : asksWeekly
              ? "Confirm + weekly email"
              : "Confirm my email"}
        </button>
        {asksWeekly && (
          <button
            type="button"
            className="btn btn-lg btn-block mt-3"
            disabled={stage === "asking"}
            onClick={() => void ask(false)}
          >
            {stage === "asking" && choice === false
              ? "One moment…"
              : "Just confirm"}
          </button>
        )}
      </Spread>
    );

  return stage === "done" ? (
    <Spread
      titleRef={title}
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
      titleRef={title}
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

// "Changed your mind?" after unsubscribing
const ToSettings = () => (
  <p className={styles.switchRow}>
    Changed your mind? Switch it back on in{" "}
    <NavLink to="/settings/new-releases" viewTransition>
      Settings
    </NavLink>
  </p>
);
