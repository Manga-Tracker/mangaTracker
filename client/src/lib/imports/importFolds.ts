// How a book import's list keeps a big library short (the website's
// pages/Import/ImportList.tsx and the app's): what needs a look shows open,
// "Found" folds once it's long, and every group draws so many rows at a time
export const FOLD_FOUND_FROM = 20;
export const ROWS_AT_A_TIME = 50;

// closed until they open it: the found series, past a few, once matching is
// done (while it's matching the list is one group, in the file's order)
export const startsClosed = (id: string, rows: number, lookingUp: boolean) =>
  !lookingUp && id === "matched" && rows > FOLD_FOUND_FROM;

// "Show 50 more", or what's left when that's fewer
export const moreLabel = (left: number) =>
  `Show ${Math.min(left, ROWS_AT_A_TIME)} more`;
