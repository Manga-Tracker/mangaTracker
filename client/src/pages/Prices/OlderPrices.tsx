// A volume's last prices from months ago, shown while today's are being
// checked (server volumeService.ts olderOffers): the list as usual, a little
// faded, a stamp saying when they're from, and a line saying today's are
// coming. Still links to each store, whose own page has its price now.
// Replaced as soon as the check answers
import OfferList from "./OfferList";
import { formatCents } from "../../lib/prices";
import type { Offer } from "../../lib/types";

// "July", or "Dec 2025" from another year
function monthOf(offers: Offer[], now = new Date()) {
  const newest = new Date(
    Math.max(...offers.map((o) => new Date(o.fetchedAt).getTime())),
  );
  return newest.getFullYear() === now.getFullYear()
    ? newest.toLocaleString("en-US", { month: "long" })
    : newest.toLocaleString("en-US", { month: "short", year: "numeric" });
}

export default function OlderPrices({
  offers,
  volume,
}: {
  offers: Offer[];
  volume: number | null;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <span className="absolute -top-3 -right-1.5 z-10 rotate-[4deg] rounded-[3px] border-2 border-line bg-paper px-1.5 font-brand text-[0.85rem] leading-[1.5] tracking-[0.5px] text-ink uppercase">
          From {monthOf(offers)}
        </span>
        {/* faded, so they don't read as today's; still tappable */}
        <div className="opacity-80 grayscale-[0.35]">
          <OfferList
            offers={offers}
            formatPrice={formatCents}
            volume={volume}
          />
        </div>
      </div>
      <p role="status" className="m-0 text-[0.85rem] text-ink-soft">
        <span aria-hidden className="older-dots">
          <span />
          <span />
          <span />
        </span>{" "}
        checking today's prices
      </p>
    </div>
  );
}
