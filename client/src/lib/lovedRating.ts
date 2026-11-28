// A series readers love: its rating's number in a moving rainbow (the star
// stays the stars' gold, as on every rating). Rated 4.2 stars or more, or
// among AniList's 100 most popular and rated 4.0 or more. The series pages on
// the website and in the app read it here, so they agree
export const LOVED_AT_STARS = 4.2;
export const POPULAR_TOP = 100;
export const POPULAR_LOVED_AT_STARS = 4.0;

// AniList's 0-100 score as the stars the pages show (4.6), as starsOf rounds it
const starsFrom = (percent: number) => Math.round(percent / 2) / 10;

export function isLoved(
  percent: number | null | undefined,
  popularityRank: number | null | undefined,
) {
  if (percent == null) return false;
  const stars = starsFrom(percent);
  if (stars >= LOVED_AT_STARS) return true;
  return (
    popularityRank != null &&
    popularityRank <= POPULAR_TOP &&
    stars >= POPULAR_LOVED_AT_STARS
  );
}

// the rainbow's inks, in order, each dark enough to read on the paper; and
// in the dark theme, light enough to read on the dark paper (the website's
// own are index.css --rainbow-1 to 5: keep the two in step)
export const RAINBOW = ["#c8402a", "#c97a00", "#3f8a3a", "#2a6db5", "#7a3d9e"];
export const RAINBOW_DARK = [
  "#e8735d",
  "#e6a93a",
  "#7cc47a",
  "#7fb0ec",
  "#c39be0",
];
