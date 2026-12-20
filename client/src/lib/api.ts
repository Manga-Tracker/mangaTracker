// Talking to the API. Every request sends the session cookie, so the
// server knows who's signed in. VITE_API_URL is the API's address
// (http://localhost:8080 in development). It's empty in production, where
// /api on the site itself is passed on to the API (see client/server.ts)
import { withCountry } from "./country";
import { demoResponse, isDemo } from "./demo";
import { isOffline, noteAnswer, offlineAnswer, orOffline } from "./offline";
import { forgetSavedTo } from "./seriesMemory";
import type { ApiError } from "./types";
import { setSavedCovers } from "./anilist";

export const API_URL: string = import.meta.env.VITE_API_URL ?? "";

type FetchOptions = Omit<RequestInit, "body"> & { body?: unknown };

// thin wrapper around fetch that always sends the session cookie
// and serialises JSON bodies
export function apiFetch(
  path: string,
  { body, headers, ...options }: FetchOptions = {},
) {
  // a save: what series pages kept in memory of it is out of date, as it's
  // sent and again once it's done (lib/seriesMemory.ts)
  const method = (options.method ?? "GET").toUpperCase();
  forgetSavedTo(path, method);
  const done = () => forgetSavedTo(path, method);
  // the tour's practice account never touches the real server
  if (isDemo()) {
    return demoResponse(
      path,
      options.method,
      body !== undefined ? JSON.stringify(body) : undefined,
    );
  }
  // No connection: a change can't go, and is told so at once. The few that
  // wait to be sent are kept before they get here (lib/offlineChanges.ts)
  if (method !== "GET" && isOffline()) return Promise.resolve(offlineAnswer());
  return fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...options,
    headers:
      body !== undefined
        ? { "Content-Type": "application/json", ...headers }
        : headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).then(
    (res) => {
      done();
      // the copy the service worker kept, or a fresh answer (lib/offline.ts)
      noteAnswer(res);
      return res;
    },
    (e: unknown) => {
      done();
      // never reached the server: said in words a reader can act on, still a
      // TypeError so the changes that wait (isNetworkError) know it
      if (e instanceof TypeError)
        throw new TypeError(
          orOffline("Couldn't reach the server. Try again."),
          { cause: e },
        );
      throw e;
    },
  );
}

// a failed request, with the server's message and its status (404 and the
// rest), so callers can tell "not there" from "didn't answer"
export class HttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// GET as JSON. Throws with the server's own message so pages can show it
export async function getJson<T>(
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  // prices come in the country they shop in (lib/country.ts)
  const res = await apiFetch(withCountry(path), { signal });
  const data = await res.json().catch((e: Error) => {
    // Cancelled while the answer was still arriving (a page left, or the
    // effect that asked ran again): that's a cancelled request, said as
    // one. Passing it on as "null" handed callers an empty answer with a
    // 200, and a page that trusted it broke
    if (signal?.aborted) throw e;
    // cut off on its way (a weak signal): no answer, never an empty one. As
    // null, "is this on my shelf?" was heard as no
    if (res.ok && res.status !== 204)
      throw new TypeError(orOffline("Couldn't reach the server. Try again."), {
        cause: e,
      });
    return null;
  });
  if (!res.ok) {
    throw new HttpError(
      (data as ApiError | null)?.error?.[0]?.msg ??
        orOffline("Something went wrong. Try again."),
      res.status,
    );
  }
  return data as T;
}

// the messages in an error response, for showing under a form
export async function errorMessages(res: Response): Promise<string[]> {
  const data = (await res.json().catch(() => null)) as ApiError | null;
  return (
    data?.error?.map((e) => e.msg) ?? [
      orOffline("Something went wrong, please try again!"),
    ]
  );
}

// where to go after signing in: the page that sent people to sign in, if
// it's one of ours, otherwise the shelf
export const afterSignIn = (params: URLSearchParams) => {
  const next = params.get("next") ?? "";
  if (!next.startsWith("/")) return "/shelf";
  // read the way the browser will: "/\t/evil.com" and "/\\evil.com" turn
  // into another site, so only a path that stays on this one is followed
  try {
    const url = new URL(next, window.location.origin);
    if (url.origin !== window.location.origin) return "/shelf";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/shelf";
  }
};

// a sign-in link that comes back to `path` afterwards
export const signInPath = (path: string) =>
  `/signin?${new URLSearchParams({ next: path })}`;
// the same for someone who has no account yet, as most people pressing a
// price page's buttons don't: sign-up, with sign-in one link away on it
export const signUpPath = (path: string) =>
  `/signup?${new URLSearchParams({ next: path })}`;

// A search list's covers we already have, before AniList is asked (lib/
// anilist.ts listCovers): plugged in here, so that file stays free of the API
setSavedCovers(async (anilistIds, mangabakaIds, signal) => {
  const asked = new URLSearchParams();
  if (anilistIds.length) asked.set("al", anilistIds.slice(0, 50).join(","));
  if (mangabakaIds.length) asked.set("mb", mangabakaIds.slice(0, 50).join(","));
  const { covers } = await getJson<{ covers: Record<string, string> }>(
    `/api/prices/series-covers?${asked}`,
    signal,
  );
  return covers;
});
