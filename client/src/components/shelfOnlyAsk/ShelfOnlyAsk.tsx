// Kenji asks a reader outside the US and Canada, once for their account,
// whether they'd like shelf-only mode: our prices come from stores there, so
// for anyone else they're noise. "Shelf-only, please" switches it on at once;
// "Keep prices" keeps everything. Either answer, or the cross, and he never
// asks again; left alone, he asks another visit. Settings, Prices always has
// the switch. Drawn like the weekly email question (WeeklyEmailPeek)
import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../icons/Icons";
import { Fingers, Head } from "../kenji/Kenji";
import { apiFetch } from "../../lib/api";
import { isDemo } from "../../lib/demo";
import { claimNote, noteFree } from "../../lib/notes";
import { readLocal, savePrefs, shelfOnlyNow } from "../../lib/prefs";
import { outsidePricedRegion } from "../../lib/region";
import { useSwipeAway } from "../../lib/useSwipeAway";
import type { Prefs } from "../../lib/types";

// a beat after the shelf draws, and before the other notes take their turn
const SHOW_AFTER_MS = 1200;
const LEAVING_MS = 260;
// how long he waits for an answer, and after one, how long he stays
const WAIT_MS = 25_000;
const THANKS_MS = 4_500;

type Note = "ask" | "on" | "kept" | null;

type Props = {
  // something else is using the bottom of the screen (Select, an undo note)
  blocked: boolean;
};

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
    if (note || blocked || isDemo()) return;
    if (readLocal("shelfOnlyAsked") === "yes" || shelfOnlyNow()) return;
    let gone = false;
    const timer = window.setTimeout(async () => {
      if (!noteFree("shelfOnly") || (await alreadySettled())) return;
      if ((await outsidePricedRegion()) !== true) return;
      if (gone || document.hidden) return;
      // not on top of another note down there, and Kenji's turn
      if (document.querySelector("[data-over-add-button], .support-peek"))
        return;
      if (!noteFree("shelfOnly")) return;
      claimNote("shelfOnly");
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
    if (note === "on" || note === "kept") waitToLeave(THANKS_MS);
    return holdOn;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);

  if (!note) return null;

  // their answer, kept on the account: he never asks again
  const answer = (shelfOnly: boolean) => {
    savePrefs(
      { shelfOnly: shelfOnly ? "on" : "off", shelfOnlyAsked: "yes" },
      true,
    );
    setNote(shelfOnly ? "on" : "kept");
  };

  let words = (
    <>
      <p>Shopping outside the US and Canada?</p>
      <p className="support-peek-more">
        Our prices come from stores there. Shelf-only mode hides them, and keeps
        your shelf, new releases and where the anime ends.
      </p>
      <span className="support-peek-choices">
        <button type="button" onClick={() => answer(true)}>
          Shelf-only, please
        </button>
        <button
          type="button"
          className="support-peek-quiet"
          onClick={() => answer(false)}
        >
          Keep prices
        </button>
      </span>
    </>
  );
  if (note === "on")
    words = (
      <>
        <p>Done. Just your shelf now!</p>
        <p className="support-peek-more">Want prices back? Settings, Prices.</p>
      </>
    );
  if (note === "kept")
    words = (
      <>
        <p>Prices stay.</p>
        <p className="support-peek-more">
          Changed your mind? Settings, Prices has the switch.
        </p>
      </>
    );

  return (
    <div
      role="status"
      aria-label="Shelf-only mode"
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
      <div className="support-peek-line support-peek-wide">
        <button
          type="button"
          className="tap support-peek-close"
          aria-label={note === "ask" ? "Not now" : "Close"}
          onClick={() => {
            // the cross is an answer too: prices stay, and he doesn't ask
            if (note === "ask") savePrefs({ shelfOnlyAsked: "yes" }, true);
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
