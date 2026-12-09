// All Deals' "Sales right now" box: every running sale, the ones the reader
// closed on the strips too, so a closed sale is never gone for good. The
// strip's look without its close button. The owner's featured ones first
// (lib/salesBox.ts); past three, two show and the rest wait behind See more.
// Wide screens get it in the margin beside the page, others under the
// filters: the page places one of each (`inMargin`)
import { useEffect, useState } from "react";
import { inCanada } from "../../lib/country";
import type { Deal } from "../../lib/collector";
import { salesBoxOf } from "../../lib/salesBox";
import { Strip } from "./DealsStrip";
import { loadDeals } from "./loadDeals";
import { dealsStyles as styles } from "./styles";

export default function SalesBox({
  inMargin,
  className,
}: {
  inMargin?: boolean;
  className?: string;
}) {
  const [deals, setDeals] = useState<Deal[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    loadDeals().then((d) => {
      if (live) setDeals(d);
    });
    return () => {
      live = false;
    };
  }, []);

  // US stores' sales: never shown to someone shopping in Canada
  if (inCanada()) return null;

  const { first, more } = salesBoxOf(deals);
  return (
    <Strip
      deals={open ? [...first, ...more] : first}
      inMargin={inMargin}
      className={className}
    >
      {more.length > 0 && (
        <button
          type="button"
          className={styles.more}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Show fewer" : `See ${more.length} more`}
        </button>
      )}
    </Strip>
  );
}
