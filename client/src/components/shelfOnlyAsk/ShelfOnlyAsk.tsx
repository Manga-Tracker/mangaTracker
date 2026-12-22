// Kenji asks a reader outside the US and Canada, once for their account,
// whether they'd like shelf-only mode: our prices come from stores there, so
// for anyone else they're noise. "Hide prices" switches it on at once; "Keep
// them" keeps everything. Either answer, or the cross, and he never asks
// again; left alone or swiped away, he asks another visit (never twice in
// one). Settings, Prices always has the switch. Drawn like the weekly email
// question (WeeklyEmailPeek)
import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../icons/Icons";
import { Fingers, Head } from "../kenji/Kenji";
import { apiFetch } from "../../lib/api";
import { isDemo } from "../../lib/demo";
import { claimNote, noteFree } from "../../lib/notes";
import {
  readLocal,
  savePrefs,
  shelfOnlyNow,
  writeLocal,
} from "../../lib/prefs";
import { outsidePricedRegion } from "../../lib/region";
import { useSwipeAway } from "../../lib/useSwipeAway";
import type { Prefs } from "../../lib/types";

// a beat after the shelf draws, and before the other notes take their turn
const SHOW_AFTER_MS = 1200;
const LEAVING_MS = 260;
// how long he waits for an answer, and after one, how long he stays
const WAIT_MS = 25_000;
const THANKS_MS = 4_500;

type Note = "ask" | "on" | "kept" | "failed" | null;

type Props = {
  // something else is using the bottom of the screen (Select, an undo note)
  blocked: boolean;
};

// this visit's (this browser tab's) own answers, kept so they're asked once
const visitKept = (key: string) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const keepForVisit = (key: string, value: string) => {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // storage blocked: asked again this visit
  }
};

// shown already this visit: not again till the next. Held here too, for a
// browser whose sessionStorage is blocked
const SHOWN_KEY = "shelfOnlyShown";
let shownThisVisit = false;

// where they are, asked once a visit: most readers are in the US or Canada,
// and their shelf shouldn't ask the server every time it opens
const REGION_KEY = "outsidePriced";
async function outsideThisVisit() {
  const kept = visitKept(REGION_KEY);
  if (kept) return kept === "yes";
  const outside = (await outsidePricedRegion()) === true;
  keepForVisit(REGION_KEY, outside ? "yes" : "no");
  return outside;
}

// asked already, or in shelf-only mode already: as the account has it, so a
// new device doesn't ask again
async function alreadySettled() {
  if (readLocal("shelfOnlyAsked") === "yes" || shelfOnlyNow()) return true;
  try {
    const res = await apiFetch("/api/prefs");
    if (!res.ok) return true;
    const prefs = (await res.json()) as Prefs;
    return prefs.shelfOnlyAsked === "yes" || prefs.shelfOnly === "on";
  } catch {
    return true;
  }
}

export default function ShelfOnlyAsk({ blocked }: Props) {
  const [note, setNote] = useState<Note>(null);
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (note || blocked || isDemo() || shownThisVisit || visitKept(SHOWN_KEY))
      return;
    if (readLocal("shelfOnlyAsked") === "yes" || shelfOnlyNow()) return;
    let gone = false;
    const timer = window.setTimeout(async () => {
      if (!noteFree("shelfOnly") || !(await outsideThisVisit())) return;
      if (await alreadySettled()) return;
      if (gone || document.hidden) return;
      // not on top of another note down there, and Kenji's turn
      if (document.querySelector("[data-over-add-button], .support-peek"))
        return;
      if (!noteFree("shelfOnly")) return;
      claimNote("shelfOnly");
      shownThisVisit = true;
      keepForVisit(SHOWN_KEY, "yes");
      setNote("ask");
    }, SHOW_AFTER_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [note, blocked]);

  const leave = () => {
    clearTimeout(leaveTimer.current);
    setLeaving(true);
    window.setTimeout(() => {
      setNote(null);
      setLeaving(false);
    }, LEAVING_MS);
  };
  const swipe = useSwipeAway(leave);
  const waitToLeave = (ms: number) => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(leave, ms);
  };
  const holdOn = () => clearTimeout(leaveTimer.current);
  useEffect(() => {
    if (note === "ask") waitToLeave(WAIT_MS);
    if (note && note !== "ask") waitToLeave(THANKS_MS);
    return holdOn;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);

  if (!note) return null;

  // their answer, kept on the account: he never asks again. Not kept
  // (offline, the server down): said so, and Settings has the switch. This
  // browser goes back to how it was, so the page shows what the account has
  const answer = async (shelfOnly: boolean) => {
    const before = {
      shelfOnly: shelfOnlyNow() ? "on" : "off",
      asked: readLocal("shelfOnlyAsked") ?? "",
    } as const;
    const kept = await savePrefs(
      { shelfOnly: shelfOnly ? "on" : "off", shelfOnlyAsked: "yes" },
      true,
    );
    if (!kept) {
      await savePrefs({ shelfOnly: before.shelfOnly }, false);
      writeLocal("shelfOnlyAsked", before.asked);
    }
    setNote(kept ? (shelfOnly ? "on" : "kept") : "failed");
  };

  let words = (
    <>
      <p>Shopping outside the US and Canada?</p>
      <p className="support-peek-more">
        Our prices only cover stores there. Want to hide them?
      </p>
      <span className="support-peek-choices">
        <button type="button" onClick={() => void answer(true)}>
          Hide prices
        </button>
        <button
          type="button"
          className="support-peek-quiet"
          onClick={() => void answer(false)}
        >
          Keep them
        </button>
      </span>
    </>
  );
  if (note === "on")
    words = (
      <>
        <p>Prices hidden.</p>
        <p className="support-peek-more">
          Turn them back on in Settings, Prices.
        </p>
      </>
    );
  if (note === "kept")
    words = (
      <>
        <p>Prices stay.</p>
        <p className="support-peek-more">
          You can hide them anytime in Settings, Prices.
        </p>
      </>
    );
  if (note === "failed")
    words = (
      <>
        <p>That didn't save.</p>
        <p className="support-peek-more">Try again in Settings, Prices.</p>
      </>
    );

  return (
    <div
      role="status"
      aria-label="Hide prices"
      data-over-add-button
      {...swipe}
      className={`support-peek ${leaving ? "is-leaving" : ""}`}
      onMouseEnter={holdOn}
      onMouseLeave={() => waitToLeave(note === "ask" ? WAIT_MS : THANKS_MS)}
    >
      <div className="printed support-peek-kenji" aria-hidden>
        <svg viewBox="0 0 126 92">
          <g className="support-peek-head">
            <Head grin={note === "on"} />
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
          aria-label={note === "ask" ? "Keep prices" : "Close"}
          onClick={() => {
            // the cross is an answer too: prices stay, and he doesn't ask
            if (note === "ask") void savePrefs({ shelfOnlyAsked: "yes" }, true);
            leave();
          }}
        >
          <CloseIcon />
        </button>
        {words}
      </div>
    </div>
  );
}
