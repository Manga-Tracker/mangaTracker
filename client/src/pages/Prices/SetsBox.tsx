// Beside a series' title: the whole run in one buy, its box sets. Only box
// sets: an edition's bigger books (Deluxe, Definitive, VIZBIG…) are on the
// page's Volumes | Editions tab, the one place they show. No priced box
// set, no box (BoxSetSearch below the page takes over)
import type { EditionLine } from "../../lib/editions";
import type { BoxSet, StoreLink } from "../../lib/types";
import BoxSets from "./BoxSets";
import { setsTitle, shownSets } from "./boxSetRules";
import { pricesStyles as styles } from "./styles";

export default function SetsBox({
  sets: found,
  links,
  lines,
}: {
  sets: BoxSet[];
  links: StoreLink[];
  // the series' edition lines: a box set that's only an edition's books
  // isn't shown as a box set (boxSetRules shownSets)
  lines: EditionLine[];
}) {
  const sets = shownSets(found, lines.length > 0);
  if (!sets.length) return null;
  return (
    <aside aria-labelledby="sets-box-title" className={styles.setsBox}>
      <div className={styles.setsHead}>
        <h2 id="sets-box-title" className={styles.setsTitle}>
          {setsTitle(sets)}
        </h2>
      </div>
      <BoxSets
        bare
        sets={found}
        links={links}
        editionsListed={lines.length > 0}
      />
    </aside>
  );
}
