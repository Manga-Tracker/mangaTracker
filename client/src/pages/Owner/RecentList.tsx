// The last few opened, under a search box (lib/ownerRecent.ts)
import { Link } from "react-router";
import type { Recent } from "../../lib/ownerRecent";
import { ownerStyles as styles } from "./ownerStyles";

export default function RecentList({
  items,
  to,
}: {
  items: Recent[];
  to: (item: Recent) => string;
}) {
  if (!items.length) return null;
  return (
    <nav aria-label="Opened lately" className="flex flex-col gap-2">
      <h2 className={styles.note}>Opened lately</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.key}>
            <Link to={to(item)} className={styles.chipLink}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
