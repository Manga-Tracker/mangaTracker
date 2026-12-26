// One slim bar under the header, on phones: the app in this phone's own
// store, then (that closed, or already in the app) the newest feature. When
// each shows is lib/topBar.ts. Wider screens have WhatsNew instead
import { useState } from "react";
import { NavLink, useLocation } from "react-router";
import { hasBottomBar } from "../../lib/bottomBar";
import { updatesFor } from "../../lib/content/updates";
import { isDemo } from "../../lib/demo";
import { inApp, isTabScreen } from "../../lib/inApp";
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  storeOfDevice,
} from "../../lib/installWay";
import { useIsOffline } from "../../lib/offline";
import { readLocal, writeLocal } from "../../lib/prefs";
import { topBarMessage } from "../../lib/topBar";
import { useShelf } from "../../store/shelf";
import { CloseIcon } from "../icons/Icons";
import { Fingers, Head } from "../kenji/Kenji";
import { inkStamp } from "../whatsNew/styles";

const FIRST_VISIT_KEY = "firstVisitAt";
const APP_CLOSED_KEY = "appBarClosedAt";
const SEEN_UPDATE_KEY = "seenUpdate";

const STORES = {
  apple: { where: "on the App Store", url: APP_STORE_URL },
  google: { where: "on Google Play", url: GOOGLE_PLAY_URL },
};

const styles = {
  bar: "grid min-h-[58px] items-center gap-x-2.5 overflow-hidden border-b-[2.5px] border-line bg-card pl-3.5 text-ink",
  name: "block font-letter text-[0.95rem] leading-[1.2] font-bold text-balance",
  line: "mt-0.5 block text-[0.78rem] leading-[1.3] text-ink-soft",
  close: "tap grid size-11 place-items-center text-ink-soft hover:text-ink",
};

const [newest] = updatesFor("web");

// where someone from a search lands: told about the app there too
const onPricePage = (pathname: string) =>
  /^\/(prices|series|deals)(\/|$)/.test(pathname);

// read once as the page opens, so it doesn't turn up mid-visit by the clock
function whatWeKnow() {
  const now = Date.now();
  const firstVisitAt = Number(readLocal(FIRST_VISIT_KEY)) || 0;
  if (!firstVisitAt) writeLocal(FIRST_VISIT_KEY, String(now));
  return {
    now,
    firstVisitAt,
    inApp: inApp(),
    store: storeOfDevice(navigator.userAgent, navigator.maxTouchPoints),
    appClosedAt: Number(readLocal(APP_CLOSED_KEY)) || 0,
    seenUpdate: readLocal(SEEN_UPDATE_KEY),
  };
}

export default function TopBar() {
  const [known] = useState(whatWeKnow);
  const [closed, setClosed] = useState(false);
  const hasSeries = useShelf((s) => Boolean(s.manga?.length));
  const offline = useIsOffline();
  const { pathname } = useLocation();

  if (closed || offline || isDemo() || !hasBottomBar()) return null;
  const message = topBarMessage({
    ...known,
    hasSeries,
    newestUpdate: newest.name,
  });
  if (!message) return null;
  // the main screens, never over a form; the app on the price pages too
  if (!isTabScreen(pathname) && !(message === "app" && onPricePage(pathname)))
    return null;

  const close = () => {
    if (message === "app") writeLocal(APP_CLOSED_KEY, String(Date.now()));
    else writeLocal(SEEN_UPDATE_KEY, newest.name);
    setClosed(true);
  };
  const closeButton = (
    <button
      type="button"
      className={styles.close}
      aria-label="Close"
      onClick={close}
    >
      <CloseIcon className="size-[18px]" />
    </button>
  );

  if (message === "app" && known.store) {
    const { where, url } = STORES[known.store];
    return (
      <aside
        aria-label="Get the app"
        className={`${styles.bar} grid-cols-[56px_minmax(0,1fr)_auto_44px]`}
      >
        {/* a paper edge, so his hair stands out on the dark theme */}
        <span className="printed self-end bg-none" aria-hidden>
          <svg
            viewBox="0 0 126 98"
            className="block w-14 [filter:drop-shadow(1.5px_0_0_var(--card))_drop-shadow(-1.5px_0_0_var(--card))_drop-shadow(0_-1.5px_0_var(--card))]"
          >
            <Head grin={false} />
            <Fingers x={2} />
            <Fingers x={89} />
          </svg>
        </span>
        <p className="min-w-0">
          <span className={styles.name}>We're {where}!</span>
          <span className={`${styles.line} max-[359px]:hidden`}>
            Same account, same shelf
          </span>
        </p>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="btn btn-primary px-3.5 text-[0.88rem]"
          onClick={close}
        >
          Get app
        </a>
        {closeButton}
      </aside>
    );
  }

  return (
    <aside
      aria-label="What's new"
      className={`${styles.bar} grid-cols-[auto_minmax(0,1fr)_auto_44px]`}
    >
      <span
        className={`${inkStamp} static! -rotate-6 text-[1.45rem] leading-none`}
        aria-hidden
      >
        New!
      </span>
      <p className="min-w-0">
        <span className={styles.name}>{newest.name}</span>
        <span className={`${styles.line} max-[359px]:hidden`}>
          {newest.line}
        </span>
      </p>
      <NavLink
        to="/updates"
        className="tap inline-flex min-h-11 items-center text-[0.88rem] font-semibold underline decoration-accent decoration-2 underline-offset-3"
        onClick={close}
        viewTransition
      >
        See it
      </NavLink>
      {closeButton}
    </aside>
  );
}
