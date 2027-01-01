// Scan the barcodes on the back of volumes. A scan is a question first: is
// this one on my shelf? It's answered big under the camera and nothing is
// saved until they say so, with Add to shelf or To buy. For a whole collection
// there's Rapid add, where every scan goes straight on the shelf; it's off
// again each time the scanner opens. What a check says and what an add does
// are the app's too (lib/scanCheck, lib/scanRows, lib/scan). No camera, or
// it's refused: type the ISBN. A native dialog, so focus stays inside and
// Escape closes it.
import { appCan, askApp } from "../../lib/playApp";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useNavigate } from "react-router";
import { CheckIcon, CloseIcon, RapidAddIcon, TorchIcon } from "../icons/Icons";
import { isbnFromTyped } from "../../lib/barcode";
import { fitTitle, unbroken } from "../../lib/bookWords";
import {
  addChecked,
  checkAs,
  checkBook,
  checkScan,
  editScan,
  shelveScan,
} from "../../lib/scan";
import type { ScannedBook } from "../../lib/types";
import { TONES } from "../../lib/scanLook";
import {
  isOver,
  landed,
  saidOf,
  type Action,
  type ScanRow,
  whyNot,
} from "../../lib/scanRows";
import { scanInside, scanTitle } from "../../lib/scanWords";
import ScanAnswer, { ScanListRow, ScanTitle } from "./ScanAnswer";
import ScanEdit from "./ScanEdit";
import Mascot from "../mascot/Mascot";
import { useShelf } from "../../store/shelf";
import { loadToBuyOnce, useToBuy } from "../../store/toBuy";
import { useBarcodeReader } from "./useBarcodeReader";
import { scanStyles as styles } from "./styles";
import { buzz } from "../../lib/haptics";
import { inApp } from "../../lib/inApp";
import { orOffline } from "../../lib/offline";
import { useShelfOnly } from "../../lib/prefs";
import { useFirstStep } from "../../lib/firstSteps";

// a short high beep, as a till's scanner makes, when a book goes on the shelf.
// Phones only let a page make sound after a tap, so the scanner unlocks it on
// the first one; until then it's silent
function beep(ctx: AudioContext | null) {
  if (!ctx || ctx.state !== "running") return;
  const tone = ctx.createOscillator();
  const level = ctx.createGain();
  tone.frequency.value = 1760;
  level.gain.setValueAtTime(0.12, ctx.currentTime);
  level.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
  tone.connect(level).connect(ctx.destination);
  tone.start();
  tone.stop(ctx.currentTime + 0.12);
}

// how long the tick for a barcode just read stays in the frame: long enough
// to see, short enough that the next book is never waiting on it (the
// camera goes on reading throughout). The same as scan-tick in index.css
const TICK_MS = 700;
// how long "Already scanned" stays over the picture
const NOTICE_MS = 1600;
// on a young shelf (fewer series than this), the empty scanner points at
// Rapid add
const YOUNG_UNDER = 10;
// letters of a name that fit the bar's two lines
const BAR_FITS = 64;

// a book read before: its row, whether it went on the shelf or was only
// checked, and as what, to check it again when it's back on show
type Known = { key: number; adds: boolean; book?: ScannedBook };

export default function ScanSheet({
  onClose,
  isbn: firstIsbn,
}: {
  onClose: () => void;
  // typed into the add form's title box: looked up as soon as it opens
  isbn?: string;
}) {
  const navigate = useNavigate();
  // prices hidden: no To buy from here either
  const shelfOnly = useShelfOnly();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const isbnField = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // the newest first: the first is the one on show
  const [rows, setRows] = useState<ScanRow[]>([]);
  // every scan straight onto the shelf. Never remembered (see the top)
  const [rapid, setRapid] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typedError, setTypedError] = useState("");
  const [justRead, setJustRead] = useState(false);
  // Rapid add's tick, drawn in the frame the moment a new barcode is read:
  // which read it's for (so each one plays afresh), or 0 for none showing. A
  // check has none: it would look like an answer
  const [tick, setTick] = useState(0);
  const [notice, setNotice] = useState("");
  // the row being corrected in ScanEdit
  const [editing, setEditing] = useState<number | null>(null);
  const young = useShelf((s) => (s.manga?.length ?? YOUNG_UNDER) < YOUNG_UNDER);
  const toBuy = useToBuy((s) => s.list);
  const sound = useRef<AudioContext | null>(null);
  const [attempt, setAttempt] = useState(0);
  // one scan at a time, in order: two volumes of a new series scanned in a
  // row must find the series the first one added
  const queue = useRef(Promise.resolve());
  // each book's row, and whether it was only checked or went on the shelf
  const known = useRef(new Map<string, Known>());
  const working = useRef(new Set<number>());
  const changed = useRef(false);
  const nextKey = useRef(0);
  const timers = useRef<number[]>([]);

  // the beep's sound, ready from the tap that opened the scanner, or the next
  useEffect(() => {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    sound.current = ctx;
    const unlock = () => void ctx.resume().catch(() => {});
    unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      void ctx.close().catch(() => {});
      sound.current = null;
    };
  }, []);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    const pending = timers.current;
    // whether a book is on it is part of the answer
    loadToBuyOnce();
    return () => pending.forEach(clearTimeout);
  }, []);

  const later = useCallback(
    (fn: () => void, ms: number) =>
      timers.current.push(window.setTimeout(fn, ms)),
    [],
  );
  const change = useCallback(
    (key: number, to: Partial<ScanRow>) =>
      setRows((now) => now.map((r) => (r.key === key ? { ...r, ...to } : r))),
    [],
  );
  // one thing at a time, in order. One that breaks never stops the next
  const inTurn = useCallback(<T,>(run: () => Promise<T>): Promise<T> => {
    const done = queue.current.then(run);
    queue.current = done.then(
      () => {},
      () => {},
    );
    return done;
  }, []);

  // one book, checked, or added (`adds`: Rapid add was on as it was read)
  const look = useCallback(
    (isbn: string, adds: boolean) => {
      setJustRead(true);
      later(() => setJustRead(false), 350);
      buzz(40);
      body.current?.scrollTo({ top: 0 });
      const before = known.current.get(isbn);
      if (before && (before.adds || !adds)) {
        // read before. Rapid add says so; a check is back on show
        if (adds) {
          setNotice("Already scanned");
          later(() => setNotice(""), NOTICE_MS);
          return;
        }
        setRows((now) => {
          const row = now.find((r) => r.key === before.key);
          return !row || now[0] === row
            ? now
            : [row, ...now.filter((r) => r !== row)];
        });
        // their shelf may have changed since: asked again, not repeated
        const { key, book } = before;
        if (book) {
          change(key, { check: undefined, problem: undefined });
          void inTurn(async () =>
            change(key, { check: await checkBook(book) }),
          );
        }
        return;
      }
      const key = nextKey.current++;
      known.current.set(isbn, { key, adds });
      if (adds) {
        // a later read's tick isn't cut short by an earlier one's timer
        setTick(key + 1);
        later(() => setTick((now) => (now === key + 1 ? 0 : now)), TICK_MS);
      }
      // shown at once, so a slow lookup never looks like a missed scan (and
      // one only checked till now is added instead: one row a book)
      setRows((now) => [
        { key, isbn },
        ...now.filter(
          (r) => r.key !== before?.key && !(r.isbn === isbn && isOver(r)),
        ),
      ]);
      void inTurn(async () => {
        // (whatever goes wrong is an answer too: never "Checking…" for good)
        const broke = () => ({ kind: "failed" as const, isbn });
        const answer: Pick<ScanRow, "check" | "result"> = adds
          ? { result: await shelveScan(isbn).catch(broke) }
          : { check: await checkScan(isbn).catch(broke) };
        if (answer.check?.kind === "checked")
          known.current.set(isbn, { key, adds, book: answer.check.book });
        // a failure can be scanned again
        if ((answer.result ?? answer.check)?.kind === "failed")
          known.current.delete(isbn);
        change(key, answer);
        if (landed({ key, isbn, ...answer })) {
          changed.current = true;
          beep(sound.current);
        }
      });
    },
    [change, inTurn, later],
  );
  // (a book put right is in front of the camera's: nothing is read behind it)
  const read = useCallback(
    (isbn: string) => {
      if (editing === null) look(isbn, rapid);
    },
    [look, rapid, editing],
  );

  useEffect(() => {
    if (!firstIsbn) return;
    const soon = window.setTimeout(() => look(firstIsbn, false));
    return () => clearTimeout(soon);
  }, [firstIsbn, look]);

  // a price barcode, not the book's: said for a few seconds, not every frame
  const otherBarcode = useCallback(() => {
    setNotice((now) => {
      if (now) return now;
      timers.current.push(window.setTimeout(() => setNotice(""), 3500));
      return "That's the price barcode. Scan the ISBN one, its number starts 978 or 979";
    });
  }, []);
  const camera = useBarcodeReader(video, read, !typing, attempt, otherBarcode);
  // the camera allowed again ("Allow camera", Chrome's settings for the
  // site): tried again at once. Chrome says when its permission changes;
  // coming back into view or focus is the fallback
  const blocked = camera.state === "blocked";
  // for the owner's stats: how far someone new got
  useFirstStep("scanner");
  useFirstStep("nocamera", blocked);
  useFirstStep("scanned", rows.length > 0);
  useEffect(() => {
    if (!blocked) return;
    const again = () => {
      if (document.hidden) return;
      setTyping(false);
      setAttempt((n) => n + 1);
    };
    let status: PermissionStatus | null = null;
    const changed = () => {
      if (status?.state === "granted") again();
    };
    void navigator.permissions
      ?.query({ name: "camera" as PermissionName })
      .then((now) => {
        status = now;
        now.addEventListener("change", changed);
      })
      .catch(() => {});
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => {
      status?.removeEventListener("change", changed);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
    };
  }, [blocked]);
  const showTyping = typing || camera.state === "blocked";

  // typing opens with the box ready. With the camera off it's one way of
  // three, and a phone's keyboard would cover the page: only if asked for
  useEffect(() => {
    if (!showTyping) return;
    if (typing || !window.matchMedia("(pointer: coarse)").matches)
      isbnField.current?.focus();
  }, [showTyping, typing]);

  const close = () => {
    // the shelf's cards say what they own, so it reloads once at the end,
    // when the last scan has answered
    void queue.current.then(() => {
      if (changed.current) void useShelf.getState().load();
    });
    onClose();
  };

  // one thing at a time for a book, in turn with the scans: two quick
  // clicks on Add are one
  const work = (
    row: ScanRow,
    busy: ScanRow["busy"],
    run: () => Promise<Partial<ScanRow>>,
  ) => {
    if (working.current.has(row.key)) return;
    working.current.add(row.key);
    change(row.key, { busy, problem: undefined });
    void inTurn(async () => {
      const next = await run().catch((e: unknown) => ({
        problem:
          e instanceof Error
            ? e.message
            : orOffline("That didn't save. Try again."),
      }));
      working.current.delete(row.key);
      change(row.key, { ...next, busy: undefined });
    });
  };
  const add = (row: ScanRow) => {
    const { check } = row;
    if (check?.kind !== "checked") return;
    work(row, "shelf", async () => {
      const result = await addChecked(check.book);
      if (result.kind === "failed")
        throw new Error(orOffline(whyNot(result.why)));
      known.current.set(row.isbn, { key: row.key, adds: true });
      if (result.kind === "marked" || result.kind === "added") {
        changed.current = true;
        beep(sound.current);
      }
      return { result, undone: false };
    });
  };
  const keepToBuy = (row: ScanRow) => {
    const { check } = row;
    if (check?.kind !== "checked") return;
    work(row, "toBuy", async () => {
      await useToBuy.getState().add(check.book.isbn13);
      return { wanted: true };
    });
  };
  const undo = (row: ScanRow) => {
    const { result } = row;
    if (result?.kind !== "marked" && result?.kind !== "added") return;
    work(row, "shelf", async () => {
      await result.undo().catch(() => {
        throw new Error(orOffline("Undo didn't save. Try again."));
      });
      // added from a check: back to the check, as the shelf is now
      if (row.check) {
        const { book } = result;
        known.current.set(row.isbn, { key: row.key, adds: false, book });
        return { result: undefined, check: await checkBook(book) };
      }
      known.current.delete(row.isbn);
      return { undone: true };
    });
  };
  const addByName = () => {
    dialog.current?.close();
    navigate("/add", { viewTransition: true });
  };
  const act = (row: ScanRow, action: Action) => {
    if (action === "add") add(row);
    else if (action === "toBuy") keepToBuy(row);
    else if (action === "undo") undo(row);
    else if (action === "byTitle") addByName();
    else if (action === "retry") {
      setRows((now) => now.filter((r) => r.key !== row.key));
      known.current.delete(row.isbn);
      look(row.isbn, row.result !== undefined);
    } else setEditing(row.key);
  };

  const submitTyped = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const field = isbnField.current!;
    if (!field.value.trim()) return;
    const isbn = isbnFromTyped(field.value);
    if (!isbn) {
      setTypedError(
        "That isn't an ISBN. It's the 13 digits under the barcode.",
      );
      return;
    }
    setTypedError("");
    field.value = "";
    // a phone's keyboard covers the answer's buttons; a computer's field
    // stays ready for the next one
    if (window.matchMedia("(pointer: coarse)").matches) field.blur();
    read(isbn);
  };

  const onToBuy = (row: ScanRow) => {
    const { check } = row;
    if (row.wanted) return true;
    if (!check || !("book" in check)) return false;
    return Boolean(toBuy?.items.some((i) => i.isbn13 === check.book.isbn13));
  };
  const sayOf = (row: ScanRow) => saidOf(row, onToBuy(row), !shelfOnly);
  const onShelf = rows.filter(landed).length;
  const latest = rows[0];
  const latestSaid = latest ? sayOf(latest) : null;
  const editingRow = rows.find((r) => r.key === editing);
  const editingWhat =
    editingRow && !editingRow.undone
      ? (editingRow.result ?? editingRow.check)
      : undefined;

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      data-theme="dark"
      aria-label="Scan a barcode"
      // its own close only: the Edit dialog inside it closes too, and React
      // passes that up through the tree
      onClose={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className={styles.top}>
        <button
          type="button"
          className={styles.round}
          aria-label="Close the scanner"
          onClick={() => dialog.current?.close()}
        >
          <CloseIcon />
        </button>
        <h2
          className={`${styles.title} ${rapid ? "text-ok" : ""}`}
          role="status"
        >
          {rapid ? "Rapid add is on" : "Scan a book"}
        </h2>
        <button
          type="button"
          className={styles.round}
          aria-label="Torch"
          aria-pressed={camera.torch.on}
          disabled={!camera.torch.can || showTyping}
          onClick={camera.toggleTorch}
        >
          <TorchIcon />
        </button>
      </div>

      {!showTyping ? (
        <div className={`${styles.camera} ${rapid ? styles.cameraRapid : ""}`}>
          <video ref={video} className={styles.video} muted playsInline />
          <div className={styles.aim}>
            <div className={styles.frame} data-read={justRead || undefined}>
              {/* only once it's really looking (and out of the tick's way) */}
              {camera.state === "live" && !tick && (
                <span className={styles.laser} />
              )}
              {tick > 0 && (
                <span key={tick} className={styles.tick} aria-hidden>
                  <CheckIcon />
                </span>
              )}
            </div>
          </div>
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
          {latestSaid && (
            // the book's name in its answer's colour. With Rapid add on
            // there's no big answer, so one that didn't land says why here
            <div
              className={styles.bar}
              style={{ backgroundColor: TONES[latestSaid.tone] }}
            >
              <b className={styles.barName}>
                {unbroken(fitTitle(latestSaid.name, BAR_FITS))}
              </b>
              {rapid && latestSaid.tone !== "added" && (
                <span className={styles.barNote}>{latestSaid.title}</span>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className={styles.blocked}>
            <p className="m-0">
              {camera.state !== "blocked"
                ? "Type the 13 digits under the barcode."
                : appCan("site-settings")
                  ? "The camera's off for Manga Tracker. Allow it, add the book by name, or type the 13 digits under the barcode."
                  : inApp()
                    ? "The camera's off. Allow it in your phone's settings, add the book by name, or type the 13 digits under the barcode."
                    : "The camera's off for Manga Tracker. Allow it in the browser's site settings, add the book by name, or type the 13 digits under the barcode."}
            </p>
            {camera.state === "blocked" && (
              <div className={styles.ways}>
                {appCan("site-settings") ? (
                  // the app opens Chrome's settings for the site, at its
                  // camera switch; back here, the camera is tried again
                  // (above)
                  <button
                    type="button"
                    className={styles.way}
                    onClick={() => askApp("site-settings")}
                  >
                    Allow camera
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.way}
                    onClick={() => {
                      setTyping(false);
                      setAttempt((n) => n + 1);
                    }}
                  >
                    Try the camera
                  </button>
                )}
                {/* no to the camera isn't no to adding: by name is right
                    here */}
                <button
                  type="button"
                  className={styles.way}
                  onClick={addByName}
                >
                  Add by name
                </button>
              </div>
            )}
          </div>
          <form className={styles.typed} onSubmit={submitTyped} noValidate>
            <label htmlFor="scan-isbn" className="sr-only">
              ISBN
            </label>
            <input
              ref={isbnField}
              id="scan-isbn"
              className={styles.input}
              inputMode="numeric"
              autoComplete="off"
              placeholder="978…"
              aria-invalid={Boolean(typedError) || undefined}
              aria-describedby={typedError ? "scan-isbn-error" : undefined}
            />
            <button type="submit" className="btn btn-primary min-h-12">
              Find
            </button>
            {typedError && (
              <p id="scan-isbn-error" className={styles.typedError}>
                {typedError}
              </p>
            )}
          </form>
        </>
      )}

      <div ref={body} className={styles.body}>
        {rapid ? (
          <ScanTitle
            tone="added"
            title={onShelf ? `${onShelf} added` : "Start scanning"}
            line={
              onShelf
                ? "Keep going, one book after another."
                : "Every book you scan goes on your shelf."
            }
          />
        ) : latest ? (
          <ScanAnswer
            row={latest}
            said={latestSaid}
            named={showTyping}
            onAction={(action) => act(latest, action)}
          />
        ) : (
          <>
            <p className={styles.ready}>
              {!showTyping && (
                <b className={styles.readyTitle}>
                  {camera.state === "starting"
                    ? "Starting the camera…"
                    : "Point at the barcode on the back"}
                </b>
              )}
              <span className={styles.readyLine}>
                See if you already have it.
              </span>
            </p>
            {young && (
              <div className={styles.tip}>
                <span className={styles.kenji}>
                  <Mascot mood="happy" />
                </span>
                <span>
                  <b className={styles.tipTitle}>Adding your collection?</b>
                  Rapid add puts every book you scan on your shelf.
                </span>
              </div>
            )}
          </>
        )}
        {rows.length > (rapid ? 0 : 1) && (
          <ul className={styles.list}>
            {(rapid ? rows : rows.slice(1)).map((row) => (
              <ScanListRow
                key={row.key}
                row={row}
                said={sayOf(row)}
                onAction={(action) => act(row, action)}
              />
            ))}
          </ul>
        )}
      </div>

      <div className={styles.foot}>
        <button
          type="button"
          className={`${styles.rapid} ${rapid ? styles.rapidOn : ""}`}
          onClick={() => {
            body.current?.scrollTo({ top: 0 });
            setRapid(!rapid);
          }}
        >
          {rapid ? <CloseIcon /> : <RapidAddIcon />}
          {rapid ? "Stop rapid add" : "Rapid add"}
        </button>
        <div className={styles.footer}>
          {camera.state !== "blocked" ? (
            <button
              type="button"
              className={styles.link}
              onClick={() => setTyping((on) => !on)}
            >
              {typing ? "Use the camera" : "Type the ISBN"}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => dialog.current?.close()}
          >
            Done
          </button>
        </div>
      </div>
      {editingRow && editingWhat && "book" in editingWhat && (
        <ScanEdit
          name={editingWhat.name}
          volumes={editingWhat.book.volumes}
          scannedAs={
            scanTitle(editingWhat.name, editingWhat.book) +
            scanInside(editingWhat.book)
          }
          asking={editingWhat.kind === "unsure"}
          // a check put right is checked again, and still saves nothing
          checking={!editingRow.result}
          onClose={() => setEditing(null)}
          onSave={async (to) => {
            const { result, check } = editingRow;
            // in turn with the scans: each saves what it read just before
            const next: Pick<ScanRow, "check" | "result"> | null = await inTurn(
              async () =>
                result && "book" in result
                  ? { result: await editScan(result, to) }
                  : check && "book" in check
                    ? { check: await checkAs(check, to) }
                    : null,
            );
            if (!next) return;
            const answer = next.result ?? next.check;
            // (one that came off and didn't go on is said on its row)
            if (answer?.kind === "failed" && answer.why !== "takenOff")
              throw new Error("not saved");
            if (next.result) changed.current = true;
            if (next.check?.kind === "checked")
              known.current.set(editingRow.isbn, {
                key: editingRow.key,
                adds: false,
                book: next.check.book,
              });
            change(editingRow.key, {
              ...next,
              undone: false,
              problem: undefined,
            });
          }}
        />
      )}
    </dialog>
  );
}
