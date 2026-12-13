// The scanner's own colours: a camera's surround is dark whatever theme is
// worn, so these are the dark look's, said outright rather than taken from
// the theme (the app's global.css, the website's index.css). Each answer's colour also fills the bar that names
// the book, with CHROME for the words on it
export const CHROME = "#16140f";
export const ON_CHROME = "#fffaf2";
export const SOFT = "#c8bfab";
export const QUIET = "#a39a86";
export const RULE = "#3a3429";
export const ACCENT = "#d27a66";

export const TONES = {
  // on their shelf because of this scan
  added: "#6fbf8f",
  // theirs before it
  yours: "#f2b630",
  // something in it isn't theirs
  new: "#eee6d4",
  // on order
  coming: "#9fb0ec",
  // no answer
  bad: ACCENT,
} as const;
export type Tone = keyof typeof TONES;
