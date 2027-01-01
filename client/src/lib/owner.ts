// The owner area's own server routes (server src/owner/): who you are in
// it, its log, and who helps run the site. A change always carries a reason,
// which goes in the log. One the server wants a recent sign-in for comes
// back as SignInAgain, for the page to offer
import { apiFetch, getJson, HttpError } from "./api";

export type OwnerRole = "owner" | "moderator" | "viewer";
export type OwnerMe = {
  name: string;
  role: OwnerRole;
  // until when the sign-in counts as recent (ISO); null if it doesn't now
  freshUntil: string | null;
};
export type LogLine = {
  id: string;
  at: string;
  actor: string;
  action: string;
  targetUserId: number | null;
  targetName: string | null;
  target: string | null;
  reason: string;
  before: unknown;
  after: unknown;
  undoneAt: string | null;
  undoneBy: string | null;
  canUndo: boolean;
};
export type TeamMember = { id: number; name: string; role: OwnerRole };

const RANK: Record<OwnerRole, number> = { viewer: 1, moderator: 2, owner: 3 };
export const reaches = (role: OwnerRole | undefined, needed: OwnerRole) =>
  role !== undefined && RANK[role] >= RANK[needed];

// the server wants a sign-in in the last 30 minutes before this change
export class SignInAgain extends HttpError {}

export const getOwnerMe = (signal?: AbortSignal) =>
  getJson<OwnerMe>("/api/owner/me", signal);

export function getLog(
  { before, userId, q }: { before?: string; userId?: number; q?: string },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (before) params.set("before", before);
  if (userId) params.set("userId", String(userId));
  if (q) params.set("q", q);
  return getJson<{ lines: LogLine[]; more: boolean }>(
    `/api/owner/log?${params}`,
    signal,
  );
}

export const getTeam = (signal?: AbortSignal) =>
  getJson<{ team: TeamMember[] }>("/api/owner/team", signal);

// the log line the last change wrote, taken once by whoever made it
// (pages/Owner/Reasoned.tsx): the "Done · Undo" note's Undo undoes it
let lastWritten: { id: string; undoable: boolean } | null = null;
export function takeWritten() {
  const line = lastWritten;
  lastWritten = null;
  return line;
}

// sends a change; throws SignInAgain or HttpError with the server's words
export async function ownerSend(
  path: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body: Record<string, unknown>,
) {
  let res: Response;
  try {
    res = await apiFetch(path, { method, body });
  } catch {
    throw new HttpError(
      "Couldn't reach the site. Check your connection, then press it again: nothing was changed.",
      0,
    );
  }
  if (res.ok) {
    // the log line it wrote ("123;undo"), for the "Done · Undo" note
    const line = res.headers.get("X-Owner-Line");
    if (line) {
      const [id, undo] = line.split(";");
      lastWritten = { id: id!, undoable: undo === "undo" };
    } else lastWritten = null;
    return res.status === 204 ? null : res.json().catch(() => null);
  }
  const data = (await res.json().catch(() => null)) as {
    error?: { msg: string }[];
    signInAgain?: boolean;
  } | null;
  // the server's own words when it gave some; else what to do, by kind
  const msg =
    data?.error?.[0]?.msg ??
    (res.status === 429
      ? "Too many at once. Wait a minute, then press it again."
      : res.status === 403
        ? "Your role can't do that. Ask the owner, or check Settings: Team."
        : res.status === 404
          ? "That's gone: someone changed it meanwhile. Reload the page to see it now."
          : res.status >= 500
            ? "The site had a problem saving it. Press it again in a minute; if it keeps failing, Health shows the error."
            : "That didn't go through. Press it again.");
  if (data?.signInAgain) throw new SignInAgain(msg, res.status);
  throw new HttpError(msg, res.status);
}

export const undoLogLine = (id: string, reason: string) =>
  ownerSend(`/api/owner/log/${id}/undo`, "POST", { reason });

export const setRole = (
  username: string,
  role: Exclude<OwnerRole, "owner"> | null,
  reason: string,
) => ownerSend("/api/owner/team", "PUT", { username, role, reason });

// a log line's action in words
const ACTIONS: Record<string, string> = {
  "user.role": "Changed a role",
  "user.username": "Renamed",
  "user.premium": "Changed Premium",
  "user.sign-out": "Signed out everywhere",
  "user.counted": "Changed whether stats count them",
  "user.suspend": "Suspended",
  "user.unsuspend": "Lifted a suspension",
  "user.delete": "Deleted an account",
  "user.reset-link": "Sent a password reset link",
  "user.sharing": "Changed shelf sharing",
  "user.export": "Downloaded their data",
  "shelf.add": "Added a series to a shelf",
  "shelf.edit": "Changed a series on a shelf",
  "shelf.remove": "Took a series off a shelf",
  "setting.change": "Changed a setting",
  "job.run": "Ran a background job",
  "job.pause": "Paused or resumed a job",
  "server.restart": "Restarted the server",
  "redirect.set": "Changed a redirect",
  "user.erase": "Erased an account for good",
  "review.keep": "Kept a reported review",
  "review.remove": "Removed a reported review",
  "fix.accept": "Accepted an anime correction",
  "fix.reject": "Turned down an anime correction",
  "book.approve": "Added a reported edition book",
  "book.reject": "Turned down a reported edition book",
  "catalog.facts": "Changed a series' facts",
  "catalog.volume": "Changed a volume",
  "catalog.boxset": "Changed a box set",
  "catalog.anime": "Changed After the anime",
  "price.add": "Added or removed a price",
  "price.check": "Checked every store for a price again",
  "price.hide": "Hid or showed a store's price",
  "deal.hide": "Took a volume off the deals, or put it back",
  "push.send": "Sent an alert to readers",
  "email.send": "Sent an email to readers",
  "weekly.edit": "Changed a reader's next weekly email",
  "weekly.send": "Sent a reader's weekly email now",
  "privacy.add": "Noted a privacy request",
  "privacy.status": "Answered a privacy request",
  "review.takedown": "Took a review down",
  "review.putback": "Put a review back",
};
export function actionName(action: string) {
  const undo = action.endsWith(".undo");
  const base = undo ? action.slice(0, -5) : action;
  const name = ACTIONS[base] ?? base;
  return undo ? `Undid: ${name.toLowerCase()}` : name;
}

// ---------- People (server src/owner/people*.ts) ----------

export const PEOPLE_FILTERS = [
  ["all", "All"],
  ["new", "New this week"],
  ["active", "Active this week"],
  ["never", "Never added a series"],
  ["big", "Big shelves 50+"],
  ["reviewers", "Reviewers"],
  ["unreviewed", "Finished, no review"],
  ["premium", "Premium"],
  ["team", "Team"],
  ["sharing", "Sharing a shelf"],
  ["suspended", "Suspended"],
  ["deleting", "Deleting"],
] as const;
export type PeopleFilter = (typeof PEOPLE_FILTERS)[number][0];
export const PEOPLE_SORTS = [
  ["newest", "Newest"],
  ["active", "Last active"],
  ["series", "Biggest shelf"],
  ["name", "Name"],
] as const;
export type PeopleSort = (typeof PEOPLE_SORTS)[number][0];

export type Person = {
  id: number;
  name: string;
  joined: string;
  joinedEarlier: boolean;
  signIn: "google" | "apple" | "password";
  plan: string;
  premiumUntil: string | null;
  role: OwnerRole | null;
  series: number;
  volumes: number;
  reviews: number;
  toBuy: number;
  lastActive: string | null;
  finished: number;
  suspendedUntil: string | null;
  deletingAt: string | null;
  sharing: boolean;
  // where they first came from: a few words, and the whole of it (null:
  // joined before it was kept, Dec 22, 2026)
  cameFrom: string | null;
  cameFromFull: string | null;
};

// where readers came from, grouped (server owner/people.ts CAME_FROM_GROUPS)
export type CameFromCount = {
  group: string;
  readers: number;
  withShelf: number;
  cameBack: number;
};

export function getPeople(
  {
    q,
    from,
    filter,
    sort,
    page,
  }: {
    q?: string;
    from?: string;
    filter?: PeopleFilter;
    sort?: PeopleSort;
    page?: number;
  },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (from) params.set("from", from);
  if (filter && filter !== "all") params.set("filter", filter);
  if (sort && sort !== "newest") params.set("sort", sort);
  if (page) params.set("page", String(page));
  return getJson<{
    people: Person[];
    more: boolean;
    counts: Record<PeopleFilter, number>;
    cameFrom: { groups: CameFromCount[]; notKept: number };
  }>(`/api/owner/people?${params}`, signal);
}

export type ShelfSeries = {
  id: number;
  name: string;
  image: string | null;
  lightNovel: boolean;
  edition: string | null;
  owned: number;
  ownedList: number[];
  orderedList: number[];
  readVolume: number | null;
  rating: number | null;
  updatedAt: string;
  // where they are with it
  reading: "reading" | "toRead" | "finished";
  // the chapter they're on, when they keep their place by the chapter
  bookmark: number | null;
  byVolume: boolean;
};
export type PersonPage = {
  id: number;
  name: string;
  role: OwnerRole | null;
  joined: string;
  // where they first came from ("reddit.com · landed on /after-anime/x");
  // null before it was kept (Dec 22, 2026)
  cameFrom: string | null;
  signIn: { google: boolean; apple: boolean; password: boolean };
  email: string | null;
  emailConfirmed: boolean;
  weeklyEmail: boolean;
  plan: {
    plan: string;
    until: string | null;
    renews: boolean | null;
    store: "apple" | "google" | null;
    since: string | null;
    scansUsed: number;
  };
  sharing: { on: boolean; code: string | null };
  suspended: { until: string; reason: string | null } | null;
  deletingAt: string | null;
  note: string;
  // left out of the stats: by the owner, or as one of Google's robots
  notCounted: boolean;
  robot: boolean;
  paidSearches: number;
  sessions: number;
  phones: number;
  shelf: ShelfSeries[];
  reviews: {
    id: number;
    isbn13: string | null;
    title: string | null;
    seriesSlug: string;
    volume: number | null;
    rating: number;
    body: string;
    spoiler: boolean;
    status: string;
    createdAt: string;
  }[];
  toBuy: {
    isbn13: string;
    title: string | null;
    addedAt: string;
    alertCents: number | null;
    note: string | null;
  }[];
  following: { id: number; name: string }[];
  followers: { id: number; name: string }[];
  blocks: { blocking: number; blockedBy: number };
  events: {
    at: string;
    kind: string;
    series: string;
    volume: number | null;
    amount: number;
  }[];
  visitDays: string[];
};

export const getPerson = (id: number, signal?: AbortSignal) =>
  getJson<PersonPage>(`/api/owner/people/${id}`, signal);

const person = (id: number, what: string) => `/api/owner/people/${id}/${what}`;
export const peopleActions = {
  note: (id: number, note: string) =>
    ownerSend(person(id, "note"), "PUT", { note }),
  rename: (id: number, username: string, reason: string) =>
    ownerSend(person(id, "username"), "PATCH", { username, reason }),
  premium: (id: number, until: string | null, reason: string) =>
    ownerSend(person(id, "premium"), "PUT", { until, reason }),
  counted: (id: number, counted: boolean, reason: string) =>
    ownerSend(person(id, "counted"), "PUT", { counted, reason }),
  signOut: (id: number, reason: string) =>
    ownerSend(person(id, "sign-out"), "POST", { reason }),
  suspend: (id: number, until: string, message: string, reason: string) =>
    ownerSend(person(id, "suspend"), "POST", { until, message, reason }),
  unsuspend: (id: number, reason: string) =>
    ownerSend(person(id, "unsuspend"), "POST", { reason }),
  remove: (id: number, reason: string) =>
    ownerSend(person(id, "delete"), "POST", { reason }),
  resetLink: (id: number, reason: string) =>
    ownerSend(person(id, "reset-link"), "POST", { reason }),
  sharing: (id: number, on: boolean, reason: string) =>
    ownerSend(person(id, "sharing"), "PUT", { on, reason }),
  addSeries: (id: number, name: string, reason: string) =>
    ownerSend(person(id, "shelf"), "POST", { name, reason }),
  editSeries: (
    id: number,
    mangaId: number,
    change: {
      owned?: string;
      readVolume?: number | null;
      rating?: number | null;
    },
    reason: string,
  ) =>
    ownerSend(person(id, `shelf/${mangaId}`), "PATCH", { ...change, reason }),
  removeSeries: (id: number, mangaId: number, reason: string) =>
    ownerSend(person(id, `shelf/${mangaId}`), "DELETE", { reason }),
};
// their data as a file: asked for with a POST (the reason in its body,
// never in an address), then saved from the answer. Problems come back as
// ownerSend's, sign-in-again included
export async function downloadExport(id: number, name: string, reason: string) {
  const res = await apiFetch(`/api/owner/people/${id}/export`, {
    method: "POST",
    body: { reason },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as {
      error?: { msg: string }[];
      signInAgain?: boolean;
    } | null;
    const msg = data?.error?.[0]?.msg ?? "That didn't download. Try again.";
    if (data?.signInAgain) throw new SignInAgain(msg, res.status);
    throw new HttpError(msg, res.status);
  }
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `manga-tracker-${name}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// "1, 2, 3, 5" -> "1-3, 5"
export function volumesText(list: number[]) {
  const sorted = [...list].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    parts.push(j > i ? `${sorted[i]}-${sorted[j]}` : String(sorted[i]));
    i = j + 1;
  }
  return parts.join(", ");
}

// ---------- Settings and Operations (server src/owner/operationsRouter.ts) ----------

export type Setting = {
  key: string;
  group: string;
  name: string;
  help: string;
  applies: "now" | "restart";
  type: "switch" | "choice" | "number" | "text";
  choices?: string[];
  min?: number;
  max?: number;
  // what's in use, whether the owner set it, and Railway's own
  value: string;
  fromOwner: boolean;
  railway: string;
};
export type Job = {
  name: string;
  everyMinutes: number;
  running: boolean;
  paused: boolean;
  lastStart: string | null;
  lastEnd: string | null;
  lastError: string | null;
  runs: number;
};

export const getSettings = (signal?: AbortSignal) =>
  getJson<{ settings: Setting[] }>("/api/owner/settings", signal);
export const saveSetting = (
  key: string,
  value: string | null,
  reason: string,
) =>
  ownerSend(`/api/owner/settings/${key}`, "PUT", { value, reason }) as Promise<{
    applies: "now" | "restart";
  }>;
export const getJobs = (signal?: AbortSignal) =>
  getJson<{ jobs: Job[] }>("/api/owner/jobs", signal);
export const runJob = (name: string, reason: string) =>
  ownerSend(`/api/owner/jobs/${encodeURIComponent(name)}/run`, "POST", {
    reason,
  });
export const pauseJob = (name: string, paused: boolean, reason: string) =>
  ownerSend(`/api/owner/jobs/${encodeURIComponent(name)}`, "PUT", {
    paused,
    reason,
  });
export const restartServer = (reason: string) =>
  ownerSend("/api/owner/restart", "POST", { reason });
export const getRedirects = (signal?: AbortSignal) =>
  getJson<{ redirects: { fromPath: string; toPath: string }[] }>(
    "/api/owner/redirects",
    signal,
  );
export const setRedirect = (from: string, to: string, reason: string) =>
  ownerSend("/api/owner/redirects", "PUT", { from, to, reason });
export const removeRedirect = (from: string, reason: string) =>
  ownerSend("/api/owner/redirects", "DELETE", { from, reason });

// ---------- Catalog (server src/owner/catalog*.ts) ----------

export const SERIES_STATUSES = [
  ["FINISHED", "Finished"],
  ["RELEASING", "Still coming out"],
  ["HIATUS", "On hiatus"],
  ["CANCELLED", "Cancelled"],
  ["NOT_YET_RELEASED", "Not out yet"],
] as const;

export type OwnerVolume = {
  isbn13: string;
  seriesSlug: string;
  volume: number | null;
  title: string | null;
  published: string | null;
  coverUrl: string | null;
  hidden: boolean;
};
export type CatalogSeries = {
  name: string;
  slug: string;
  info: {
    description: string;
    status: string | null;
    volumes: number | null;
    coverUrl: string | null;
  } | null;
  page: {
    volumes: {
      isbn13: string;
      volume: number | null;
      title: string;
      published: string | null;
    }[];
    boxSets: {
      store: string;
      priceCents: number;
      url: string | null;
      owner?: true;
    }[];
  };
  facts: {
    description: string | null;
    status: string | null;
    volumes: number | null;
    coverUrl: string | null;
    hiddenSetUrls: string[];
  } | null;
  volumes: OwnerVolume[];
  sets: {
    id: number;
    title: string;
    store: string;
    priceCents: number;
    url: string;
  }[];
  anime: {
    label: string;
    endChapter: number | null;
    nextVolume: number | null;
    corrected: boolean;
  }[];
  fixes: {
    id: number;
    label: string;
    chapter: number | null;
    volume: number | null;
    source: string;
  }[];
};

export const getCatalogSeries = (name: string, signal?: AbortSignal) =>
  getJson<CatalogSeries>(
    `/api/owner/catalog/series?name=${encodeURIComponent(name)}`,
    signal,
  );

const catalog = "/api/owner/catalog";
export const catalogActions = {
  facts: (
    s: { name: string; slug: string },
    facts: Partial<{
      description: string | null;
      status: string | null;
      volumes: number | null;
      coverUrl: string | null;
    }>,
    reason: string,
  ) =>
    ownerSend(`${catalog}/series/${s.slug}`, "PUT", {
      name: s.name,
      ...facts,
      reason,
    }),
  hideSet: (
    s: { name: string; slug: string },
    url: string,
    hidden: boolean,
    reason: string,
  ) =>
    ownerSend(`${catalog}/series/${s.slug}/hidden-sets`, "PUT", {
      name: s.name,
      url,
      hidden,
      reason,
    }),
  volume: (
    s: { name: string; slug: string },
    isbn: string,
    edit: Partial<Omit<OwnerVolume, "isbn13" | "seriesSlug">>,
    reason: string,
  ) =>
    ownerSend(`${catalog}/volumes/${encodeURIComponent(isbn)}`, "PUT", {
      name: s.name,
      seriesSlug: s.slug,
      ...edit,
      reason,
    }),
  forgetVolume: (s: { name: string }, isbn: string, reason: string) =>
    ownerSend(`${catalog}/volumes/${encodeURIComponent(isbn)}`, "DELETE", {
      name: s.name,
      reason,
    }),
  addSet: (
    s: { name: string; slug: string },
    set: { title: string; store: string; priceCents: number; url: string },
    reason: string,
  ) =>
    ownerSend(`${catalog}/series/${s.slug}/box-sets`, "POST", {
      name: s.name,
      ...set,
      reason,
    }),
  removeSet: (s: { name: string }, id: number, reason: string) =>
    ownerSend(`${catalog}/box-sets/${id}`, "DELETE", { name: s.name, reason }),
  anime: (
    s: { name: string; slug: string },
    stop: { label: string; chapter: number | null; volume: number | null },
    reason: string,
  ) =>
    ownerSend(`${catalog}/series/${s.slug}/anime`, "POST", {
      name: s.name,
      ...stop,
      reason,
    }),
  removeAnime: (id: number, reason: string) =>
    ownerSend(`${catalog}/anime/${id}`, "DELETE", { reason }),
};

// ---------- Prices (server src/owner/ownerPrices.ts, pricesRouter.ts) ----------

export type PriceCountry = "us" | "ca";
export type ShownPrice = {
  store: string;
  source: string;
  format: string;
  condition: string;
  priceCents: number;
  currency: string;
  inStock: boolean;
  url: string | null;
  fetchedAt: string;
};
export type VolumePrices = {
  isbn13: string;
  title: string | null;
  prices: Record<PriceCountry, ShownPrice[]>;
  added: {
    id: number;
    country: PriceCountry;
    store: string;
    condition: string;
    priceCents: number;
    url: string;
    until: string;
    createdBy: string | null;
  }[];
  hidden: { country: PriceCountry; store: string }[];
  dealHidden: boolean;
};

// which stores a check asked, and which answered
export type StoreCheck = {
  answered: string[];
  silent: string[];
  notAsked: string[];
};

const prices = "/api/owner/prices";
export const getVolumePrices = (isbn: string, signal?: AbortSignal) =>
  getJson<VolumePrices>(`${prices}/${encodeURIComponent(isbn)}`, signal);

export const priceActions = {
  // every store asked again now: up to three paid searches
  check: (isbn: string, reason: string) =>
    ownerSend(`${prices}/${isbn}/check`, "POST", { reason }).catch(
      (e: Error) => {
        // cut off or broken partway: the server may well have gone on, and
        // pressing again would pay for the same searches twice
        if (e instanceof HttpError && e.status > 0 && e.status < 500) throw e;
        throw new Error(
          "It may have gone through. Reload the page and look at the prices' dates before pressing it again.",
        );
      },
    ),
  add: (
    isbn: string,
    price: {
      country: PriceCountry;
      store: string;
      condition: "new" | "used";
      priceCents: number;
      url: string;
      days: number;
    },
    reason: string,
  ) => ownerSend(`${prices}/${isbn}`, "POST", { ...price, reason }),
  remove: (id: number, reason: string) =>
    ownerSend(`${prices}/added/${id}`, "DELETE", { reason }),
  hide: (
    isbn: string,
    country: PriceCountry,
    store: string,
    hidden: boolean,
    reason: string,
  ) =>
    ownerSend(`${prices}/${isbn}/hidden`, "PUT", {
      country,
      store,
      hidden,
      reason,
    }),
  deal: (isbn: string, hidden: boolean, reason: string) =>
    ownerSend(`${prices}/${isbn}/deal`, "PUT", { hidden, reason }),
};

// ---------- Push (server src/owner/pushRouter.ts) ----------

export type PushAudience = "everyone" | "premium" | "series" | "reader";
export type PushTo = {
  audience: PushAudience;
  series?: string;
  username?: string;
};
export async function countPush(to: PushTo) {
  return (await ownerSend("/api/owner/push/count", "POST", to)) as {
    readers: number;
    // left out: they had one of the owner's alerts in the last 3 days
    heardLately: number;
    devices: number;
  };
}
export const sendPush = (
  to: PushTo,
  message: { title: string; body: string; url: string },
  expectReaders: number,
  reason: string,
) =>
  ownerSend("/api/owner/push/send", "POST", {
    ...to,
    ...message,
    expectReaders,
    reason,
  });

// ---------- Email (server src/owner/emailRouter.ts) ----------

export type EmailAudience = "everyone" | "active" | "series" | "reader";
export type EmailTo = {
  audience: EmailAudience;
  series?: string;
  username?: string;
};
export type EmailWords = {
  subject: string;
  body: string;
  // `body` is HTML the owner designed (server digestEmail.ts ownerHtmlMail)
  html?: boolean;
  buttonLabel?: string;
  buttonPath?: string;
};
export async function countEmail(to: EmailTo, words?: EmailWords) {
  return (await ownerSend("/api/owner/email/count", "POST", {
    ...to,
    ...words,
  })) as {
    readers: number;
    // had another of our emails in the last 20 hours: theirs waits a day
    waiting: number;
    // nothing for its fill-ins (no next volume): left out
    leftOut: number;
    // the most of our emails a day (every kind together), and about how
    // many days this one takes to reach them all
    perDay: number;
    days: number;
  };
}
export async function previewEmail(to: EmailTo, words: EmailWords) {
  return (await ownerSend("/api/owner/email/preview", "POST", {
    ...to,
    ...words,
  })) as { reader: string; subject: string; html: string; text: string };
}
export async function testEmail(words: EmailWords) {
  return (await ownerSend("/api/owner/email/test", "POST", words)) as {
    to: string;
  };
}
export const sendOwnerEmail = (
  to: EmailTo,
  words: EmailWords,
  expectReaders: number,
  reason: string,
) =>
  ownerSend("/api/owner/email/send", "POST", {
    ...to,
    ...words,
    expectReaders,
    reason,
  });

// ---------- Everyone's To buy (server src/owner/toBuyRouter.ts) ----------

export type ToBuyRow = {
  isbn13: string;
  title: string | null;
  coverUrl: string | null;
  addedAt: string;
  // the price they asked to be told at
  alertCents: number | null;
  note: string | null;
  // where they shop: their target and the price now are in its dollars
  country: "us" | "ca";
  // its price now, when known
  priceCents: number | null;
  reader: { id: number; name: string; email: boolean; alerts: boolean };
};
export const getAllToBuy = (signal?: AbortSignal) =>
  getJson<{ cut: boolean; rows: ToBuyRow[] }>("/api/owner/to-buy", signal);

// ---------- A reader's next weekly email (server src/owner/weeklyRouter.ts) ----------

export type WeeklyLine = {
  key: string;
  kind: string;
  label: string;
  hidden: boolean;
};
export type NextWeekly = {
  // why it can't go to them at all, or null
  blocked: string | null;
  // nothing in it (and no note): it won't go this week
  empty: boolean;
  skip: boolean;
  prices: boolean;
  lastSent: string | null;
  // not before then, even sent now
  readyAt: string | null;
  edit: { note: string | null; hidden: string[]; skip: boolean };
  lines: WeeklyLine[];
  subject: string | null;
  html: string | null;
};
const weekly = (id: number) => `/api/owner/people/${id}/weekly`;
export const getNextWeekly = (id: number, signal?: AbortSignal) =>
  getJson<NextWeekly>(weekly(id), signal);
export const changeNextWeekly = (
  id: number,
  edit: { note?: string | null; hidden?: string[]; skip?: boolean },
) => ownerSend(weekly(id), "PUT", edit);
export const undoNextWeekly = (id: number) =>
  ownerSend(weekly(id), "DELETE", {});
// `force`: whatever the hour where they are, and however lately they had
// an email of ours (the server still keeps to their yes to email)
export const sendNextWeekly = (id: number, reason: string, force = false) =>
  ownerSend(`${weekly(id)}/send`, "POST", {
    reason,
    ...(force && { force: true }),
  });

// ---------- Stats and Health (server src/owner/ownerStats.ts, health.ts) ----------

export type ReaderStats = {
  active: { day: number; week: number; month: number };
  stickiness: number | null;
  signups: { week: number; month: number };
  cohorts: { week: string; size: number; back: (number | null)[] }[];
  shelved: { name: string; readers: number }[];
};
export const getReaderStats = (signal?: AbortSignal) =>
  getJson<ReaderStats>("/api/owner/stats/readers", signal);

export type Health = {
  startedAt: string;
  upMinutes: number;
  errorsToday: number;
  errors: { at: string; where: string; message: string }[];
  crawlers: { name: string; requests: number }[];
  // series pages missing books a catalog has: their titles, and how many
  // volumes the page lists all the same. Not sent by a server from before this
  unread?: { name: string; titles: string[]; listed: number; at: string }[];
  lookups: { name: string; calls: number }[];
  jobs: {
    name: string;
    running: boolean;
    paused: boolean;
    lastEnd: string | null;
    lastError: string | null;
  }[];
};
export const getHealth = (signal?: AbortSignal) =>
  getJson<Health>("/api/owner/health", signal);

// ---------- Privacy requests (server src/owner/privacyRouter.ts) ----------

export const PRIVACY_KINDS = [
  ["export", "A copy of their data"],
  ["delete", "Delete their data"],
  ["correct", "Correct their data"],
  ["stop", "Stop using their data"],
  ["other", "Something else"],
] as const;
export type PrivacyKind = (typeof PRIVACY_KINDS)[number][0];
export type PrivacyRequest = {
  id: number;
  kind: PrivacyKind;
  user: { id: number; username: string } | null;
  contact: string;
  details: string | null;
  receivedAt: string;
  dueAt: string;
  status: "open" | "done" | "refused";
  doneAt: string | null;
  doneBy: string | null;
  outcome: string | null;
};
export const getPrivacyRequests = (signal?: AbortSignal) =>
  getJson<{ open: PrivacyRequest[]; closed: PrivacyRequest[] }>(
    "/api/owner/privacy",
    signal,
  );
export const privacyActions = {
  add: (
    request: {
      kind: PrivacyKind;
      username: string;
      contact: string;
      details: string;
      receivedOn: string;
    },
    reason: string,
  ) => ownerSend("/api/owner/privacy", "POST", { ...request, reason }),
  status: (
    id: number,
    status: "open" | "done" | "refused",
    outcome: string,
    reason: string,
  ) =>
    ownerSend(`/api/owner/privacy/${id}`, "PUT", { status, outcome, reason }),
};

// ---------- Reviews (server src/owner/reviewsRouter.ts) ----------

export type ReviewStatus = "shown" | "hidden" | "removed";
export type OwnerReview = {
  id: number;
  rating: number;
  body: string;
  spoiler: boolean;
  status: ReviewStatus;
  written: string;
  edited: string | null;
  series: string;
  volume: number | null;
  isbn13: string | null;
  writer: { id: number; username: string; team: boolean };
  reports: number;
};
export type ReviewSearch = {
  q?: string;
  writer?: string;
  series?: string;
  status?: ReviewStatus | "all";
};
export function getReviews(
  search: ReviewSearch & { before?: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search))
    if (value !== undefined && value !== "") params.set(key, String(value));
  return getJson<{ reviews: OwnerReview[]; more: boolean }>(
    `/api/owner/reviews?${params}`,
    signal,
  );
}
export const reviewActions = {
  remove: (id: number, reason: string) =>
    ownerSend(`/api/owner/reviews/${id}/remove`, "POST", { reason }),
  show: (id: number, reason: string) =>
    ownerSend(`/api/owner/reviews/${id}/show`, "POST", { reason }),
};
