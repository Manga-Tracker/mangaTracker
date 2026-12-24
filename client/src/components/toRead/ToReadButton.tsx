// "Add to my to-read" on a series' price page: saves it to their To read list
// without going through the add page. One quiet line under the series' facts.
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router";
import { apiFetch, signUpPath } from "../../lib/api";
import { novelParts } from "../../lib/prices";
import { useAuth } from "../../store/auth";
import { useShelf } from "../../store/shelf";
import { titleKey as sameName } from "../../lib/titleKey";
import { orOffline } from "../../lib/offline";

type Props = {
  // the add form with this series in it, for someone who has some of it (a
  // series page; a volume page has its own button for that)
  addPath?: string;
  name: string;
  altNames?: string[];
  cover: string | null;
  // its genre, as the server picked it
  genre?: string;
};

const line =
  "flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.95rem] upto-480:gap-x-2";
const link =
  "tap font-medium underline decoration-accent decoration-2 underline-offset-3";

export default function ToReadButton({
  name,
  altNames = [],
  cover,
  genre,
  addPath,
}: Props) {
  const { pathname } = useLocation();
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const shelf = useShelf((s) => s.manga);
  const loadShelf = useShelf((s) => s.load);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isSignedIn && !shelf) void loadShelf();
  }, [isSignedIn, shelf, loadShelf]);

  if (!isSignedIn) {
    return isSignedIn === false ? (
      <p className={line}>
        {/* the same button signed in or out: signed out it goes to sign up
            first, then back here */}
        <NavLink
          to={signUpPath(pathname)}
          className="btn btn-secondary btn-sm"
          rel="nofollow"
          viewTransition
        >
          + Add to my to-read
        </NavLink>
      </p>
    ) : null;
  }

  // a light novel's page names it "… Light Novel": it's the novel, under its
  // own name, and only the novel counts as already there
  const novel = novelParts(name);
  const names = [name, ...altNames].map((n) => sameName(novelParts(n).title));
  const onShelf = shelf?.find(
    (m) =>
      Boolean(m.lightNovel) === novel.lightNovel &&
      names.includes(sameName(m.name)),
  );
  if (onShelf) {
    return (
      <p className={line}>
        <NavLink to={`/details/${onShelf.id}`} className={link} viewTransition>
          {onShelf.planned ? "On your To read list" : "On your shelf"} →
        </NavLink>
      </p>
    );
  }

  const add = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await apiFetch("/api/manga", {
        method: "POST",
        body: {
          name: novel.title.slice(0, 150),
          status: false,
          planned: true,
          ...(novel.lightNovel ? { lightNovel: true } : {}),
          ...(cover ? { image: cover } : {}),
          // none known yet: the server fills it in (util/shelf/fillGenres.ts)
          ...(genre ? { genre } : {}),
        },
      });
      // already there under another name: the shelf will say so once it reloads
      if (!res.ok && res.status !== 409)
        throw new Error(`Add failed ${res.status}`);
      await loadShelf();
    } catch (e) {
      console.error(e);
      setError(orOffline("That didn't save. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <p className={line}>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={saving || !shelf}
        onClick={add}
      >
        {saving ? (
          "Adding…"
        ) : addPath ? (
          // beside "I own some", next to the cover: the whole of it leaves
          // no room for both on a phone's line
          <>
            <span className="upto-480:hidden">+ Add to my to-read</span>
            <span className="hidden upto-480:inline">+ To read</span>
          </>
        ) : (
          "+ Add to my to-read"
        )}
      </button>
      {addPath && (
        <NavLink
          to={addPath}
          className="btn btn-secondary btn-sm"
          viewTransition
        >
          I own some
        </NavLink>
      )}
      {error && (
        <span className="font-medium text-accent" role="alert">
          {error}
        </span>
      )}
    </p>
  );
}
