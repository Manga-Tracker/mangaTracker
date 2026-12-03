// "Get the app": every way to have Manga Tracker, laid out like a manga page.
// A big panel for this device's own store (Google Play on Android, the App
// Store anywhere else), a small one for the other store, and one for this
// browser when it can install the site: Chrome's own install box, or on an
// iPhone the Share steps, shown in the same sheet. A native dialog brings
// its own focus trap, Escape and backdrop.
import { useEffect, useRef, useState } from "react";
import { openInstallBox } from "../../lib/install";
import {
  APP_STORE_URL,
  GOOGLE_PLAY_BETA_URL,
  isAndroid,
  type InstallWay,
} from "../../lib/installWay";
import { installStyles as styles } from "./styles";

// the App Store panel's "New!" stamp comes off after this day
const APP_STORE_NEW_UNTIL = new Date("2027-01-31");

// the pull-to-refresh burst's points (components/pullRefresh)
const BURST = Array.from({ length: 28 }, (_, i) => {
  const r = i % 2 ? 30 : 46;
  const a = (Math.PI * i) / 14;
  return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
}).join(" ");

type Choice = {
  id: string;
  name: string;
  line: string;
  // where it goes, on a small panel and on the big one
  go: string;
  bigGo: string;
  // its sound effect, lettered in the corner
  sfx: string;
  stamp?: string;
  tone?: boolean;
  // a store's page, or installing in this browser
  href?: string;
};

export default function GetAppSheet({
  way,
  onClose,
}: {
  // how this browser can install the site, if it can
  way: InstallWay;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // the iPhone's home screen steps, in place of the panels
  const [steps, setSteps] = useState(false);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  const appStore: Choice = {
    id: "app-store",
    name: "App Store",
    line: "iPhone and iPad",
    go: "Get it →",
    bigGo: "Get it on the App Store →",
    sfx: "ピコン",
    stamp: new Date() < APP_STORE_NEW_UNTIL ? "New!" : undefined,
    href: APP_STORE_URL,
  };
  const googlePlay: Choice = {
    id: "google-play",
    name: "Google Play",
    line: "Android, in beta",
    go: "Join the beta →",
    bigGo: "Join the beta →",
    sfx: "ポン",
    stamp: "Beta",
    tone: true,
    href: GOOGLE_PLAY_BETA_URL,
  };
  const browser: Choice | null = way && {
    id: "browser",
    name: "This browser",
    line: way === "ios" ? "Add it to your home screen" : "Install the website",
    go: "Install →",
    bigGo: "Install →",
    sfx: "ドン",
  };
  // this device's own store first, as the big panel
  const stores = isAndroid(navigator.userAgent)
    ? [googlePlay, appStore]
    : [appStore, googlePlay];
  const choices = browser ? [...stores, browser] : stores;

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="get-app-title"
      onClose={onClose}
      // the backdrop counts as the dialog itself; its contents are all inside
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close();
      }}
    >
      <div className={styles.box}>
        {steps ? (
          <SafariSteps
            onBack={() => setSteps(false)}
            onDone={() => dialog.current?.close()}
          />
        ) : (
          <>
            <h2 id="get-app-title" className={styles.title}>
              Get the app
            </h2>
            <p className={styles.lead}>
              Same shelf everywhere. Sign in with the same account.
            </p>
            <div className={styles.page}>
              {choices.map((choice, i) => (
                <Panel
                  key={choice.id}
                  choice={choice}
                  // this browser: Chrome's own install box, or the iPhone's
                  // steps
                  onPick={() => {
                    if (way === "ios") return setSteps(true);
                    void openInstallBox();
                    dialog.current?.close();
                  }}
                  big={i === 0}
                  // with only two, the small one takes the whole height
                  tall={choices.length === 2}
                />
              ))}
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className="btn"
                onClick={() => dialog.current?.close()}
              >
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

function Panel({
  choice,
  big,
  tall,
  onPick,
}: {
  choice: Choice;
  big: boolean;
  tall: boolean;
  // for a choice with no page to go to
  onPick: () => void;
}) {
  const className = [
    styles.panel,
    big ? styles.big : tall ? styles.tall : "",
    !big && choice.tone ? styles.tone : "",
  ].join(" ");
  const inside = (
    <>
      {choice.stamp && (
        <span className={styles.stamp} aria-hidden>
          {choice.stamp}
        </span>
      )}
      {big && (
        <svg className="getapp-burst" viewBox="0 0 100 100" aria-hidden>
          <polygon points={BURST} />
        </svg>
      )}
      <span className="getapp-sfx" aria-hidden>
        {big ? `${choice.sfx}!` : choice.sfx}
      </span>
      <span className={`${styles.name} ${big ? styles.bigName : ""}`}>
        {choice.name}
      </span>
      <span className={styles.line}>{choice.line}</span>
      <span className={styles.go}>{big ? choice.bigGo : choice.go}</span>
    </>
  );
  if (choice.href)
    return (
      <a
        href={choice.href}
        target="_blank"
        rel="noreferrer"
        className={className}
      >
        {inside}
      </a>
    );
  return (
    <button type="button" className={className} onClick={onPick}>
      {inside}
    </button>
  );
}

// "Put it on your home screen": an iPhone or iPad has no install box of
// its own, so the steps
function SafariSteps({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: () => void;
}) {
  return (
    <>
      <h2 id="get-app-title" className={styles.title}>
        Put it on your home screen
      </h2>
      <p className={styles.lead}>
        Three taps, and Manga Tracker opens like an app.
      </p>
      <ol className={styles.steps}>
        <li className={styles.step}>
          <span className={styles.stepNumber} aria-hidden>
            1
          </span>
          <span>
            Tap <strong>Share</strong>
            <ShareMark />
            in Safari's bar
          </span>
        </li>
        <li className={styles.step}>
          <span className={styles.stepNumber} aria-hidden>
            2
          </span>
          <span>
            Scroll down, tap <strong>Add to Home Screen</strong>
          </span>
        </li>
        <li className={styles.step}>
          <span className={styles.stepNumber} aria-hidden>
            3
          </span>
          <span>
            Tap <strong>Add</strong>
          </span>
        </li>
      </ol>
      <div className={styles.notes}>
        <p>In Chrome on iPhone, Share is at the top right.</p>
        <p>The app keeps its own sign-in: sign in once more inside it.</p>
      </div>
      <div className={styles.stepActions}>
        <button type="button" className="btn" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          Got it
        </button>
      </div>
    </>
  );
}

// the square with an arrow out of it, as Safari draws Share
const ShareMark = () => (
  <svg
    className={styles.share}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    role="img"
    aria-label="(the square with an arrow pointing up)"
  >
    <path d="M8 7l4-4 4 4M12 3v12" />
    <path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
  </svg>
);
