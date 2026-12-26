// Friends: the shared shelves you follow, newest followed first, each with
// its size and the way to it. Follow one from its page (FollowBar), or add
// one here by their exact name; or send a friend your own link.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink } from "react-router";
import Avatar from "../../components/avatar/Avatar";
import { RowMenu } from "../../components/rowMenu/RowMenu";
import { useCopied } from "../../components/useCopied";
import { BLOCK_TITLE, BLOCK_WHAT, blockReader } from "../../lib/blocks";
import { shareUrl } from "../../lib/account";
import {
  findReader,
  FILTER_FRIENDS_FROM,
  getFriends,
  inviteText,
  setFollowing,
  type FoundReader,
  type Friend,
} from "../../lib/friends";
import { useAccount } from "../../store/account";
import { settingsStyles as form } from "../Settings/styles";
import { orOffline } from "../../lib/offline";
import { usePrivatePage } from "../../lib/seo";
import { acknowledgementsStyles as styles } from "../Acknowledgements/styles";

const count = (n: number, one: string, more: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;

export default function Friends() {
  usePrivatePage("Following");
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [note, setNote] = useState("");
  // adding a friend by their exact name: what's typed, and what was found
  const [name, setName] = useState("");
  const [found, setFound] = useState<FoundReader | null>(null);
  const [findNote, setFindNote] = useState("");
  const [finding, setFinding] = useState(false);
  const account = useAccount((s) => s.account);
  const loadAccount = useAccount((s) => s.load);
  const { copied, copy } = useCopied();

  // whether their shelf is shared, for Invite a friend
  useEffect(() => {
    if (!account) void loadAccount();
  }, [account, loadAccount]);

  // the list, a page at a time (lib/friends.ts FRIENDS_PAGE), filtered by
  // name once it's long; total is how many match in all
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState("");
  // the most they've had, unfiltered: the filter box stays while it's used
  const [most, setMost] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // each ask for the list gets a number: a reply to one older than the
  // newest (an earlier filter's, a page for one since changed) is dropped
  const asked = useRef(0);
  const firstPage = (q: string) => {
    const mine = ++asked.current;
    return getFriends({ q })
      .then((page) => {
        if (mine !== asked.current) return;
        setFriends(page.friends);
        setTotal(page.total);
        if (!q) setMost(page.total);
      })
      .catch(() => setNote(orOffline("Your friends didn't load. Try again.")));
  };
  // (a moment after the last key, so typing doesn't ask on every letter)
  useEffect(() => {
    const timer = setTimeout(() => void firstPage(filter), filter ? 250 : 0);
    return () => clearTimeout(timer);
  }, [filter]);
  const showMore = async () => {
    const mine = asked.current;
    setLoadingMore(true);
    try {
      const page = await getFriends({ from: friends?.length ?? 0, q: filter });
      if (mine !== asked.current) return;
      setFriends((list) => [...(list ?? []), ...page.friends]);
      setTotal(page.total);
    } catch {
      setNote(orOffline("Those didn't load. Try again."));
    } finally {
      setLoadingMore(false);
    }
  };
  // one gone from the list (unfollowed, blocked)
  const drop = (friend: Friend) => {
    setFriends((list) => list?.filter((f) => f.code !== friend.code) ?? null);
    setTotal((n) => Math.max(0, n - 1));
    if (!filter) setMost((n) => Math.max(0, n - 1));
  };

  const unfollow = async (friend: Friend) => {
    setNote("");
    try {
      await setFollowing(friend.code, false);
      drop(friend);
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  // Block: asked first (the shared shelf's own words); they're gone from the
  // list, and neither sees the other's shelf again
  const block = async (friend: Friend) => {
    if (!window.confirm(`${BLOCK_TITLE} ${BLOCK_WHAT}`)) return;
    setNote("");
    try {
      await blockReader({ shareCode: friend.code });
      drop(friend);
    } catch (err) {
      setNote((err as Error).message);
    }
  };

  const find = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setFinding(true);
    setFindNote("");
    setFound(null);
    try {
      const reader = await findReader(name);
      if (reader) setFound(reader);
      else setFindNote("No one found with that name.");
    } catch (err) {
      setFindNote((err as Error).message);
    } finally {
      setFinding(false);
    }
  };
  const follow = async (reader: FoundReader) => {
    setFindNote("");
    try {
      await setFollowing(reader.code, true);
      setFound(null);
      setName("");
      // the whole list again, from the top: clearing the filter asks for
      // it, and with none it's asked for here (never both)
      if (filter) setFilter("");
      else await firstPage("");
    } catch (err) {
      setFindNote((err as Error).message);
    }
  };
  const followed = (code: string) =>
    Boolean(friends?.some((f) => f.code === code));

  // your link for a friend: the phone's share sheet, or copied
  const invite = async () => {
    if (!account?.shareCode) return;
    if ("share" in navigator) {
      await navigator
        .share({ text: inviteText(account.shareCode) })
        .catch(() => {});
      return;
    }
    await copy(inviteText(account.shareCode));
  };

  return (
    <article className={`${styles.page} fade-in`}>
      <header>
        <h1 className={styles.title}>Following</h1>
        <p className={styles.lead}>The shared shelves you follow.</p>
      </header>
      {note && (
        <p className="text-accent" role="alert">
          {note}
        </p>
      )}

      <section aria-labelledby="add-friend" className="flex flex-col gap-3">
        <h2 id="add-friend" className={styles.sectionTitle}>
          Follow by name
        </h2>
        <form onSubmit={find} className="flex flex-wrap items-end gap-2">
          <label className={`${form.field} max-w-[26rem] min-w-0 flex-1`}>
            Their name
            <input
              className={form.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ink Queen"
              maxLength={40}
              autoComplete="off"
            />
          </label>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={finding || !name.trim()}
          >
            Find
          </button>
        </form>
        <p className={findNote ? form.failed : styles.body} role="status">
          {findNote || "Type it as it shows on their shelf."}
        </p>
        {found && (
          <div className={`${styles.item} flex items-center gap-3`}>
            <Avatar id={found.avatar} className="w-12 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col">
              <NavLink
                to={`/u/${found.code}`}
                className={`${styles.itemName} truncate`}
                viewTransition
              >
                {found.name}
              </NavLink>
              <span className={styles.itemBody}>
                {count(found.series, "series", "series")}
              </span>
            </span>
            {followed(found.code) ? (
              <span className={form.saved}>Following</span>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => follow(found)}
              >
                Follow
              </button>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="invite-friend" className={form.section}>
        <h2 id="invite-friend" className={styles.sectionTitle}>
          Invite a friend
        </h2>
        {account?.shareEnabled && account.shareCode ? (
          <>
            <p className={styles.body}>Send them your shelf&apos;s link.</p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={invite}
              >
                {copied ? "Copied" : "Send your link →"}
              </button>
              <span className="truncate text-[0.9rem] text-ink-soft">
                {shareUrl(account.shareCode)}
              </span>
            </div>
          </>
        ) : (
          <p className={styles.body}>
            Turn on sharing first, in{" "}
            <NavLink to="/settings/profile" className={form.link}>
              Settings
            </NavLink>
            .
          </p>
        )}
      </section>
      <section aria-labelledby="you-follow" className={form.section}>
        <h2 id="you-follow" className={styles.sectionTitle}>
          You follow
        </h2>
        {most >= FILTER_FRIENDS_FROM && (
          <label className={`${form.field} max-w-[26rem]`}>
            <span className="sr-only">Filter by name</span>
            <input
              type="search"
              className={form.input}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={`Filter ${most} by name`}
              maxLength={60}
              autoComplete="off"
            />
          </label>
        )}
        {friends && friends.length === 0 && filter && (
          <p className={styles.body}>No one you follow is called that.</p>
        )}
        {friends && friends.length === 0 && !filter && (
          <section>
            <p className={styles.body}>
              No one yet. Add one by name above, or open a friend&apos;s link
              and press Follow.
            </p>
          </section>
        )}
        {friends && friends.length > 0 && (
          // role: Safari stops announcing a list once its bullets are styled away
          <ul role="list" className={styles.items}>
            {friends.map((friend) => (
              <li
                key={friend.code}
                className={`${styles.item} flex items-center gap-3`}
              >
                <Avatar id={friend.avatar} className="w-12 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <NavLink
                    to={`/u/${friend.code}`}
                    className={`${styles.itemName} truncate`}
                    viewTransition
                  >
                    {friend.name}
                  </NavLink>
                  <span className={styles.itemBody}>
                    {count(friend.series, "series", "series")} ·{" "}
                    {count(friend.volumes, "volume", "volumes")}
                  </span>
                </span>
                <RowMenu
                  name={friend.name}
                  items={[
                    { label: "Unfollow", onClick: () => unfollow(friend) },
                    {
                      label: "Block",
                      danger: true,
                      onClick: () => block(friend),
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
        {friends && friends.length < total && (
          <button
            type="button"
            className="btn btn-ghost btn-sm self-start"
            disabled={loadingMore}
            onClick={showMore}
          >
            Show more ({total - friends.length})
          </button>
        )}
      </section>
    </article>
  );
}
