// The "what's new" list, out in the empty margin right of the page so the page
// itself keeps its full width: the newest feature on top with a way to try
// it, then the tour, then the last few by name. Only on screens with that
// margin (1500px and wider); narrower ones get ReleaseTip, and phones TopBar.
// The words are lib/content/updates.ts's, the same as the Updates page.
import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { updatesFor } from "../../lib/content/updates";
import TakeTourButton from "../tour/TakeTourButton";
import { inkStamp, marginColumn } from "./styles";

// the newest big ones only; the rest are on /updates
const [newest, ...items] = updatesFor("web").slice(0, 4);
const go = newest.go ?? { label: "See it", to: "/updates" };

// children sit above the list, in the same margin column (the stores'
// sales placed in the margin)
export default function WhatsNew({ children }: { children?: ReactNode }) {
  return (
    <div className={marginColumn}>
      {children}
      <aside
        className="relative border-[2.5px] border-dashed border-line bg-card px-3 py-3"
        aria-labelledby="whats-new-title"
      >
        <span
          className={`${inkStamp} -top-[0.95rem] -right-1 rotate-6 text-[1.35rem]`}
          aria-hidden
        >
          New!
        </span>
        <h2
          id="whats-new-title"
          className="font-brand text-[1.2rem] leading-none font-normal tracking-[0.03em] uppercase"
        >
          What's new
        </h2>

        <h3 className="mt-2 font-display text-[0.98rem] leading-[1.15] font-medium">
          {newest.name}
        </h3>
        <p className="mt-1 text-[0.82rem] leading-[1.35] text-ink-soft">
          {newest.line}
        </p>
        <NavLink
          to={go.to}
          className="tap mt-1 inline-block py-1 text-[0.82rem] font-medium whitespace-nowrap text-ink underline decoration-accent decoration-2 underline-offset-3 hover:decoration-line"
          viewTransition
        >
          {go.label} →
        </NavLink>

        {/* just the names in a slim margin; wider ones have room to explain */}
        {/* anyone can try the whole site on a practice shelf, signed in or not */}
        <div className="mt-3 border-t-[1.5px] border-line-soft pt-3">
          <p className="text-[0.82rem] leading-[1.35] text-ink-soft">
            Play through the quick walkthrough to learn the basics or discover
            what’s new.
          </p>
          <div className="mt-1.5">
            <TakeTourButton
              small
              className="tap mt-2 inline-block text-left text-[0.82rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink"
            />
          </div>
        </div>
        <ul className="mt-2 border-t-[1.5px] border-line-soft">
          {items.map((item) => (
            <li
              key={item.name}
              className="border-b border-dashed border-line-soft py-[0.4rem] text-[0.8rem] leading-[1.3] text-ink-soft last:border-b-0 last:pb-0"
            >
              <strong className="font-medium text-ink-soft min-[1560px]:font-semibold min-[1560px]:text-ink">
                {item.name}
              </strong>
              <span className="mt-[0.1rem] hidden min-[1560px]:block">
                {item.line}
              </span>
            </li>
          ))}
        </ul>
        <NavLink
          to="/updates"
          className="tap mt-2 inline-block text-[0.82rem] font-medium whitespace-nowrap text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink"
          viewTransition
        >
          All updates →
        </NavLink>
      </aside>
    </div>
  );
}
