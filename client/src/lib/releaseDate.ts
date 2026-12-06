// A volume's release date ("2027-03-30", or "2014-05") from the series list:
// one still to come is a preorder. It isn't on sale yet, so it isn't "next to
// buy", the newest out, or part of what finishing the series costs. Pure, so
// the server's tests load it
export function notOutYet(published?: string | null, now = new Date()) {
  if (!published) return false;
  const [y, m, d] = published.split("-").map(Number);
  if (!y || !m) return false;
  return new Date(y, m - 1, d || 1).getTime() > now.getTime();
}

// "Mar 30, 2027", or "Mar 2027" for a date given only to the month: how the
// series page's preorders and its crawler text say a release day
export function releaseDayText(published: string) {
  const [year, month, day] = published.split("-").map(Number);
  return new Date(year!, month! - 1, day || 1).toLocaleDateString("en-US", {
    month: "short",
    ...(day ? { day: "numeric" } : {}),
    year: "numeric",
  });
}

export const onSale = <T extends { published?: string }>(volumes: T[]) =>
  volumes.filter((v) => !notOutYet(v.published));

// how long a volume that's out is news, as the email digest has it
// (server digest/digestRules.ts NEW_FOR_DAYS)
const NEWS_FOR_DAYS = 45;
// whether a volume came out longer ago than that.
// It's old once its last possible day is: a month or a year counts from its
// end ("2024-12" is old by mid-February). No date isn't known to be old. An
// old volume a list only now gained (a collector's list filling a gap, a
// volume found on Anime News Network) is one to get, not news
export function outLongAgo(published?: string | null, now = new Date()) {
  const [y, m, d] = (published ?? "").split("-").map(Number);
  if (!y) return false;
  const day = (
    d ? new Date(y, m! - 1, d) : m ? new Date(y, m, 0) : new Date(y, 11, 31)
  ).getTime();
  return now.getTime() - day > NEWS_FOR_DAYS * 24 * 60 * 60 * 1000;
}
