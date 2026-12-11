// Kenji says, once, that Manga Tracker is in this phone's own store: for
// someone who put the website on their home screen before it was. Never in a
// browser tab, on a computer, or inside the Google Play app. Drawn like his
// other notes (SupportPeek), and one note a visit (lib/notes.ts)
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { CloseIcon } from "../icons/Icons";
import { Fingers, Head } from "../kenji/Kenji";
import { runsAsApp } from "../../lib/install";
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  storeForHomeScreen,
} from "../../lib/installWay";
import { claimNote, noteFree } from "../../lib/notes";
import { inPlayApp } from "../../lib/playApp";
import { readLocal, writeLocal } from "../../lib/prefs";
import { useSwipeAway } from "../../lib/useSwipeAway";

const SEEN_KEY = "storePeekSeen";
const SHOW_AFTER_MS = 2000;
const LEAVE_AFTER_MS = 20_000;
const LEAVING_MS = 260;

const STORES = {
  apple: { where: "in the App Store", url: APP_STORE_URL },
  google: { where: "on Google Play", url: GOOGLE_PLAY_URL },
};

export default function StorePeek() {
  const [store] = useState(() =>
    storeForHomeScreen({
      runsAsApp: runsAsApp(),
      inPlayApp: inPlayApp(),
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
    }),
  );
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { pathname } = useLocation();
  const leaveTimer = useRef<number | undefined>(undefined);

  // a moment after a page opens; if it's a bad one, the next page tries
  useEffect(() => {
    if (!store || open || readLocal(SEEN_KEY)) return;
    const timer = window.setTimeout(() => {
      if (document.hidden) return;
      // not mid-typing, and not on top of another note in that corner
      if (document.activeElement?.matches("input, textarea, select")) return;
      if (document.querySelector("[data-over-add-button], .support-peek"))
        return;
      if (!noteFree("store")) return;
      claimNote("store");
      writeLocal(SEEN_KEY, "yes");
      setOpen(true);
    }, SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [store, open, pathname]);

  const leave = () => {
    clearTimeout(leaveTimer.current);
    setLeaving(true);
    window.setTimeout(() => {
      setOpen(false);
      setLeaving(false);
    }, LEAVING_MS);
  };
  const waitToLeave = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(leave, LEAVE_AFTER_MS);
  };
  const holdOn = () => clearTimeout(leaveTimer.current);
  const swipe = useSwipeAway(leave);
  useEffect(() => {
    if (!open) return;
    waitToLeave();
    return holdOn;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!store || !open) return null;
  const { where, url } = STORES[store];

  return (
    <div
      role="status"
      aria-label="Get the app"
      data-over-add-button
      {...swipe}
      className={`support-peek ${leaving ? "is-leaving" : ""}`}
      onFocus={holdOn}
      onBlur={waitToLeave}
    >
      <div className="printed support-peek-kenji" aria-hidden>
        <svg viewBox="0 0 126 92">
          <g className="support-peek-head">
            <Head grin={false} />
          </g>
          <g className="support-peek-hands">
            <Fingers x={2} />
            <Fingers x={89} />
          </g>
        </svg>
      </div>
      <div className="support-peek-line">
        <button
          type="button"
          className="tap support-peek-close"
          aria-label="Close"
          onClick={leave}
        >
          <CloseIcon />
        </button>
        <p>Manga Tracker is now {where}!</p>
        <p className="support-peek-more">Same account, same shelf.</p>
        <a href={url} target="_blank" rel="noreferrer" onClick={leave}>
          Get the app
        </a>
      </div>
    </div>
  );
}
