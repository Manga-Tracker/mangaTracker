// Someone's year in manga, on their shared shelf's link (/u/:code/year):
// the same cards as their own page, read-only, never what they spent
// (server accountController.ts sharedYear). Not shared, or blocked: says so
import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router";
import { getJson } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";
import type { YearInManga } from "../../lib/year";
import { YearCards } from "./Year";
import { yearStyles as styles } from "./styles";

type Shared = { displayName: string; yours: boolean; year: YearInManga };

export default function SharedYear() {
  const { code = "", year: asked } = useParams();
  const [shared, setShared] = useState<Shared | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const q = asked ? `?year=${encodeURIComponent(asked)}` : "";
    getJson<Shared>(`/api/share/${encodeURIComponent(code)}/year${q}`)
      .then(setShared)
      .catch(() => setMissing(true));
  }, [code, asked]);
  usePageMeta(
    shared
      ? {
          title: `${shared.displayName}'s ${shared.year.year} in manga`,
          description: `${shared.year.title.name}: ${shared.year.title.line}`,
          path: `/u/${code}/year/${shared.year.year}`,
          noindex: true,
        }
      : null,
  );
  if (missing)
    return (
      <p className={`${styles.page} py-16 text-ink-soft`}>
        This year isn't shared.
      </p>
    );
  if (!shared) return <div className="min-h-[70dvh]" aria-busy />;
  return (
    <article className={`${styles.page} fade-in`}>
      <p className={styles.sharedLead}>
        <NavLink
          to={`/u/${encodeURIComponent(code)}`}
          className="underline underline-offset-3"
        >
          {shared.displayName}'s shelf
        </NavLink>
      </p>
      <YearCards year={shared.year} whose={`${shared.displayName}'s`} />
    </article>
  );
}
