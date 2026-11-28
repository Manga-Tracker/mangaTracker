// A series readers love: its rating said in the stars' gold. Rated 4.2 stars
// or more, or among AniList's 100 most popular and rated 4.0 or more (a
// widely loved hit just under the line). The series pages on the website and
// in the app read it here, so they agree
export const GOLD_AT_STARS = 4.2;
export const POPULAR_TOP = 100;
export const POPULAR_GOLD_AT_STARS = 4.0;

// AniList's 0-100 score as the stars the pages show (4.6), as starsOf rounds it
const starsFrom = (percent: number) => Math.round(percent / 2) / 10;

export function isGoldRating(
  percent: number | null | undefined,
  popularityRank: number | null | undefined,
) {
  if (percent == null) return false;
  const stars = starsFrom(percent);
  if (stars >= GOLD_AT_STARS) return true;
  return (
    popularityRank != null &&
    popularityRank <= POPULAR_TOP &&
    stars >= POPULAR_GOLD_AT_STARS
  );
}
