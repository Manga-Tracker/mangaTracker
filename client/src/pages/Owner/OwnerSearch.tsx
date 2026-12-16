// One search over the owner area, beside its groups: type a name, an ISBN or
// a word, and it offers where to look (a reader in People, a series in
// Catalog, a volume's prices, reviews that say it, log lines about it, a
// tab by its name). Only what your role sees. "/" jumps to it, Esc clears it
import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { reaches, type OwnerRole } from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { TABS } from "./ownerArea";
import { ownerStyles as styles } from "./ownerStyles";

type Place = { to: string; label: string };

// 978… or 979… with or without dashes, or an old ten-digit one
const isbnOf = (text: string) => {
  const digits = text.replace(/[\s-]/g, "");
  return /^(97[89]\d{10}|\d{9}[\dX])$/i.test(digits) ? digits : null;
};

function placesFor(words: string, role: OwnerRole): Place[] {
  const q = words.trim();
  if (!q) return [];
  const sees = (min: OwnerRole) => reaches(role, min);
  const out: Place[] = [];
  const isbn = isbnOf(q);
  if (isbn && sees("viewer"))
    out.push({ to: `/owner/prices?isbn=${isbn}`, label: `Prices for ${isbn}` });
  out.push(
    ...TABS.filter(
      (tab) =>
        sees(tab.min) && tab.name.toLowerCase().includes(q.toLowerCase()),
    ).map((tab) => ({ to: tab.to, label: `Go to ${tab.name}` })),
  );
  const asQuery = (key: string) => new URLSearchParams({ [key]: q });
  if (!isbn) {
    out.push({
      to: `/owner/people?${asQuery("q")}`,
      label: `Readers: ${q}`,
    });
    out.push({
      to: `/owner/catalog?${asQuery("series")}`,
      label: `Series: ${q}`,
    });
  }
  if (sees("moderator"))
    out.push({
      to: `/owner/reviews?${asQuery("q")}`,
      label: `Reviews that say “${q}”`,
    });
  out.push({ to: `/owner/log?${asQuery("q")}`, label: `Log lines about ${q}` });
  return out.slice(0, 7);
}

export default function OwnerSearch({ role }: { role: OwnerRole }) {
  const [words, setWords] = useState("");
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const listId = useId();
  const places = placesFor(words, role);

  // "/" from anywhere on the page (not while typing elsewhere)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        field.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const done = () => {
    setWords("");
    setOpen(false);
  };

  return (
    <form
      role="search"
      className="relative ml-auto min-w-0 upto-520:ml-0 upto-520:w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const first = places[0];
        if (first) {
          void navigate(first.to);
          done();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          done();
          field.current?.blur();
        }
      }}
    >
      <label className="sr-only" htmlFor={`${listId}-field`}>
        Search the owner area
      </label>
      <input
        id={`${listId}-field`}
        ref={field}
        className={`${form.input} h-10! w-64 upto-520:w-full`}
        value={words}
        maxLength={100}
        placeholder="Search here  /"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setWords(e.target.value);
          setOpen(true);
        }}
      />
      {open && places.length > 0 && (
        <ul
          id={listId}
          aria-label="Where to look"
          // (a click keeps the field's focus: Safari doesn't focus a link
          // it clicks, and the list would close before the click landed)
          onMouseDown={(e) => e.preventDefault()}
          className="absolute right-0 z-20 mt-1 flex w-72 flex-col border-[1.5px] border-line bg-card py-1 shadow-ink upto-520:w-full"
        >
          {places.map((place) => (
            <li key={place.to}>
              <Link
                to={place.to}
                onClick={done}
                className="tap block px-3 py-2 text-[0.9rem] text-ink hover:bg-paper focus-visible:bg-paper"
              >
                {place.label}
              </Link>
            </li>
          ))}
          <li className={`${styles.note} px-3 pt-1 pb-1.5`}>
            Enter opens the first.
          </li>
        </ul>
      )}
    </form>
  );
}
