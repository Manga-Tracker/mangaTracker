// Friends: the shared shelves a reader follows (server friends/friends.ts).
// Sharing a shelf is its owner's yes; one whose sharing goes off isn't listed
import { shareUrl } from "./account";
import { apiFetch, errorMessages, getJson } from "./api";
import { orOffline } from "./offline";

export type Friend = {
  code: string;
  name: string;
  avatar: string | null;
  series: number;
  volumes: number;
};

// the shelves you follow come a page at a time (server friends list):
// FRIENDS_PAGE of them, from `from` on, newest followed first; with `q`,
// only names that have it in. total: how many in all, for "Show more"
export const FRIENDS_PAGE = 30;
// following this many or more, the list gets a box to filter it by name
export const FILTER_FRIENDS_FROM = 10;
export type FriendsPage = { friends: Friend[]; total: number };
export const getFriends = ({ from = 0, q = "" } = {}) => {
  const ask = new URLSearchParams();
  if (from) ask.set("from", String(from));
  if (q.trim()) ask.set("q", q.trim());
  const rest = ask.toString();
  return getJson<FriendsPage>(`/api/friends${rest ? `?${rest}` : ""}`);
};

// follow a shared shelf, or stop; what's saved
export async function setFollowing(code: string, on: boolean) {
  const res = await apiFetch(`/api/share/${encodeURIComponent(code)}/follow`, {
    method: on ? "POST" : "DELETE",
  });
  if (!res.ok) throw new Error(orOffline("That didn't save. Try again."));
  return ((await res.json()) as { following: boolean }).following;
}

// someone found by their exact name (server friends find): only a shelf that
// is shared, never your own, never one blocked either way
export type FoundReader = {
  code: string;
  name: string;
  avatar: string | null;
  series: number;
};

// the reader with exactly this name (capitals aside), or null when there's
// no one to show. Throws with words for the page when it couldn't ask
export async function findReader(name: string): Promise<FoundReader | null> {
  const res = await apiFetch(
    `/api/friends/find?name=${encodeURIComponent(name.trim())}`,
  );
  if (res.status === 404) return null;
  if (!res.ok)
    throw new Error(
      (await errorMessages(res))[0] ??
        orOffline("That didn't work. Try again."),
    );
  return (await res.json()) as FoundReader;
}

// the words sent with your link when you invite a friend
export const inviteText = (shareCode: string) =>
  `Follow my manga shelf on Manga Tracker: ${shareUrl(shareCode)}`;
