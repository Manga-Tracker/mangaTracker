// What Kenji says when nothing is on sale (the deals page, website and app):
// one of these, a different one each visit, so an empty page still gets a
// laugh. Short: a speech bubble, not a paragraph
export const DEAL_JOKES = [
  "My wallet's doing a victory pose.",
  "Prices are holding the line like a final boss.",
  "Even the discount bin went on a training arc.",
] as const;

// one for this visit
export const jokeForNow = (now = Date.now()) =>
  DEAL_JOKES[Math.floor(now / 1000) % DEAL_JOKES.length]!;
