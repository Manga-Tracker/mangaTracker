// A page that is only prices (To buy, Deals), reached with prices hidden:
// from an old link, an email from before, or a typed address. Said so, with
// the way to show them again, instead of the prices themselves
import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { savePrefs, useShelfOnly } from "../../lib/prefs";
import { useAuth } from "../../store/auth";
import { usePrivatePage } from "../../lib/seo";

export default function PricesShown({ children }: { children: ReactNode }) {
  const shelfOnly = useShelfOnly();
  const isSignedIn = useAuth((s) => s.isSignedIn);
  if (!shelfOnly) return children;
  return <Hidden isSignedIn={isSignedIn === true} />;
}

// what the page says instead, with a tab title of its own
function Hidden({ isSignedIn }: { isSignedIn: boolean }) {
  usePrivatePage("Prices are hidden");
  return (
    <section className="mx-auto flex max-w-[34rem] flex-col items-start gap-3 px-5 py-16">
      <h1 className="font-display text-[1.6rem] text-ink">Prices are hidden</h1>
      <p className="text-ink-soft">
        This page is all prices. Show them again to see it.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void savePrefs({ shelfOnly: "off" }, isSignedIn)}
        >
          Show prices
        </button>
        <NavLink
          to="/shelf"
          viewTransition
          className="text-ink underline underline-offset-3"
        >
          Back to my shelf
        </NavLink>
      </div>
    </section>
  );
}
