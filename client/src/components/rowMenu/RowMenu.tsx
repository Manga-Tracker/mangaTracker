// A row's ⋮ and the small menu it opens (a bottom sheet in the app, through
// index.css .app-sheet): the menu's title is the row's name, then its
// choices, a dangerous one in the accent. Closes on a tap away or Back.
// Used by Your books (pages/Details/BookActions.tsx) and Friends
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreIcon } from "../icons/Icons";
import { useCloseOnBack } from "../../lib/closeOnBack";
import { swallowClosingTap } from "../../lib/inApp";
import { rowMenuStyles as styles } from "./styles";

export type RowMenuItem = {
  label: ReactNode;
  icon?: ReactNode;
  danger?: boolean;
  onClick: () => void;
};

export function RowMenu({
  name,
  items,
}: {
  // what the row is: the menu's title and the ⋮'s label
  name: string;
  items: RowMenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (wrap.current?.contains(e.target as Node)) return;
      swallowClosingTap(e.target);
      setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useCloseOnBack(open, () => setOpen(false));
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        className={styles.more}
        aria-label={`More for ${name}`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreIcon className="size-5" />
      </button>
      {open && (
        <ul className={`${styles.menu} app-sheet`} aria-label={name}>
          <li className={styles.head} aria-hidden>
            {name}
          </li>
          {items.map((item, i) => (
            <li key={i}>
              <button
                type="button"
                className={item.danger ? styles.danger : styles.item}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
              >
                {item.icon && (
                  <span className={styles.icon} aria-hidden>
                    {item.icon}
                  </span>
                )}
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
