// What an answer from the API means for a page the site server sends.
// Only a real "there's no such thing" (404, or 400: not even a valid ISBN or
// name) may tell search engines a page is gone. Anything the API couldn't
// answer right now (429 "slow down", a 5xx, a timeout) is "busy": the page
// is sent as 503 with Retry-After, which search engines take as "come back
// later" and which keeps what they already know. Never a blank 200, never
// noindex: those make a real page look empty or unwanted
export type ApiAnswer = "found" | "empty" | "missing" | "busy";

export function answerOf(status: number): ApiAnswer {
  if (status === 200) return "found";
  // it exists, with nothing stored to describe it yet
  if (status === 204) return "empty";
  if (status === 404 || status === 400) return "missing";
  return "busy";
}

// thrown when a page's own data couldn't be had right now
export class ApiBusy extends Error {
  constructor(path: string, status: number | "timeout") {
    super(`API busy (${status}) for ${path}`);
  }
}

// how long a search engine is asked to wait before trying again
export const RETRY_AFTER_SECONDS = 120;
