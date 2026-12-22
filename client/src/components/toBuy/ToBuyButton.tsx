// "+ To buy" on a volume's price page: puts the volume on the reader's To
// buy list, or takes it off again. Signed-in readers only; the practice
// tour has no list.
import { useShelfOnly } from "../../lib/prefs";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { NavLink } from "react-router";
import { isDemo } from "../../lib/demo";
import { useAuth } from "../../store/auth";
import { loadToBuyOnce, useToBuy } from "../../store/toBuy";
import { formatCents, novelParts } from "../../lib/prices";
import PriceAlertDialog from "../../pages/ToBuy/PriceAlertDialog";
import { bestCentsOf } from "../../pages/ToBuy/centsOf";

// filled with the price stamps' green ("Cheapest new" wears it), so it's
// told apart from the shelf's own buttons at a glance
const OFFERED = "bg-stamp-new text-stamp-ink hover:not-disabled:bg-stamp-new";
// on the list: quieter, the same green as its edge
const ON_LIST = "border-stamp-new bg-card text-ink";

export default function ToBuyButton({
  isbn13,
  full = false,
}: {
  isbn13: string;
  // the page's full button size, beside another full-size button; small
  // otherwise, in a row of small ones
  full?: boolean;
}) {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // shelf-only mode: no To buy list, so nothing to add to
  const shelfOnly = useShelfOnly();
  const list = useToBuy((s) => s.list);
  const add = useToBuy((s) => s.add);
  const remove = useToBuy((s) => s.remove);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // just put on the list here: asked at once whether to watch its price
  const [justAdded, setJustAdded] = useState(false);
  // its price alert's dialog, open
  const [alerting, setAlerting] = useState(false);

  useEffect(() => {
    if (isSignedIn && !isDemo()) loadToBuyOnce();
  }, [isSignedIn]);

  if (!isSignedIn || isDemo() || shelfOnly) return null;

  const item = list?.items.find((one) => one.isbn13 === isbn13);
  const onList = Boolean(item);
  const toggle = async () => {
    setSaving(true);
    setError("");
    try {
      await (onList ? remove(isbn13) : add(isbn13));
      setJustAdded(!onList);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={clsx(
          "group/tobuy btn",
          !full && "btn-sm",
          onList ? ON_LIST : OFFERED,
        )}
        aria-label={
          onList ? "On your To buy list. Remove it from the list" : undefined
        }
        aria-pressed={onList}
        // until the list is in, it can't say which way the tap goes
        disabled={saving || !list}
        onClick={toggle}
      >
        {onList ? (
          // what a tap does, said on hover and focus: it takes it off. The
          // short words on a phone, where it shares a row
          <>
            <span className="group-hover/tobuy:hidden group-focus-visible/tobuy:hidden">
              <span className="upto-720:hidden">✓ On your To buy list</span>
              <span className="hidden upto-720:inline">✓ On To buy</span>
            </span>
            <span className="hidden group-hover/tobuy:inline group-focus-visible/tobuy:inline">
              Remove from list
            </span>
          </>
        ) : (
          "+ To buy"
        )}
      </button>
      {onList && justAdded && item && (
        // the moment it's wanted, on a phone too: its price alert, here
        <button
          type="button"
          aria-haspopup="dialog"
          className="tap text-[0.88rem] font-medium underline decoration-line-soft underline-offset-3 hover:decoration-accent"
          onClick={() => setAlerting(true)}
        >
          {item.alertCents
            ? `Alert under ${formatCents(item.alertCents)}`
            : "Tell me when it's cheaper"}
        </button>
      )}
      {alerting && item && (
        <PriceAlertDialog
          isbn13={isbn13}
          name={novelParts(item.title).title}
          alertCents={item.alertCents ?? null}
          bestCents={bestCentsOf(item)}
          onClose={() => setAlerting(false)}
        />
      )}
      {onList && !justAdded && (
        // not on a phone: under the button it pushed it out of line with the
        // one beside it, and the top bar's To buy tag is the way there
        <NavLink
          to="/to-buy"
          className="tap text-[0.88rem] font-medium underline decoration-line-soft underline-offset-3 hover:decoration-accent upto-720:hidden"
          viewTransition
        >
          See the list
        </NavLink>
      )}
      {error && (
        <p className="basis-full text-[0.88rem] text-ink-soft" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
