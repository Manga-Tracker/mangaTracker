// What's in the owner's area, in one place. To add a page: a line in TABS
// (and its route in pages/routes.tsx). A list of things to decide: a line in
// QUEUES, its page in Review.tsx and its count in the server's
// src/stats/waiting.ts. A dashboard or script: a line below; Tools draws it
import type { OwnerRole } from "../../lib/owner";
import type { Waiting } from "../../lib/stats";

// `min`: the least role that sees it (lib/owner.ts). The server checks again.
// `group`: the kinds of work, each a row of its own, named for the job:
// Readers (today, the readers, writing to them), Moderate (reviews to look
// at), Content (what readers see) and Site (how it runs). Within a group,
// the order is the order of use: a helper lands on the first tab their role
// sees, so a moderator's first is To review
export type TabGroup = "Readers" | "Moderate" | "Content" | "Site";
export const GROUPS: TabGroup[] = ["Readers", "Moderate", "Content", "Site"];
export const TABS: {
  to: string;
  name: string;
  min: OwnerRole;
  group: TabGroup;
}[] = [
  { to: "/owner", name: "Today", min: "owner", group: "Readers" },
  {
    to: "/owner/review",
    name: "To review",
    min: "moderator",
    group: "Moderate",
  },
  {
    to: "/owner/reviews",
    name: "Reviews",
    min: "moderator",
    group: "Moderate",
  },
  { to: "/owner/people", name: "People", min: "viewer", group: "Readers" },
  { to: "/owner/messages", name: "Messages", min: "owner", group: "Readers" },
  { to: "/owner/to-buy", name: "To buy", min: "owner", group: "Readers" },
  { to: "/owner/catalog", name: "Catalog", min: "viewer", group: "Content" },
  { to: "/owner/prices", name: "Prices", min: "viewer", group: "Content" },
  { to: "/owner/sales", name: "Sales", min: "owner", group: "Content" },
  { to: "/owner/stats", name: "Stats", min: "owner", group: "Site" },
  { to: "/owner/health", name: "Health", min: "owner", group: "Site" },
  { to: "/owner/settings", name: "Settings", min: "owner", group: "Site" },
  { to: "/owner/tools", name: "Tools", min: "owner", group: "Site" },
  { to: "/owner/privacy", name: "Privacy", min: "owner", group: "Site" },
  { to: "/owner/log", name: "Log", min: "viewer", group: "Site" },
  { to: "/owner/help", name: "Help", min: "viewer", group: "Site" },
];

// "How this works", folded under each page's tabs (Owner.tsx): what the
// page is for and what's worth knowing before using it. A few lines each
export const HOW: Record<string, string[]> = {
  "/owner": [
    "What needs you today, this week's numbers, new readers and the sales readers see.",
    "Numbers are counted on the site's clock (Pacific).",
  ],
  "/owner/review": [
    "Reports from readers wait here. Keep clears the reports and shows the review again; Take it down hides it from every page.",
    "Tick several to act on them together. Keys: J and K move, X ticks, Y keeps, T takes down.",
    "A review by someone on the team is the owner's to decide.",
  ],
  "/owner/reviews": [
    "Every review on the site, newest first. Search by words, writer or series.",
    "Taking one down hides it everywhere; its writer still sees their own. Put it back here.",
  ],
  "/owner/people": [
    "Every reader. Search by username; the owner also finds readers by email or share code.",
    "Open a reader for their shelf, reviews and account. Moderators can rename, suspend up to 30 days and turn off a shared shelf; the rest is the owner's.",
  ],
  "/owner/catalog": [
    "Change what a series' page says: facts, volumes, covers, box sets and After the anime.",
    "Your edits sit over what the catalogs find, and no background job changes them.",
  ],
  "/owner/prices": [
    "A volume's prices as readers see them. Add a price the checks miss, hide a wrong one, or keep a volume off the deals.",
    "An added price stands over that store's checked one until it ends.",
  ],
  "/owner/sales": [
    "The store sales readers see on the site, and when they end.",
  ],
  "/owner/to-buy": [
    "Every reader's To buy list at once: by volume, the books most wanted first, or by reader.",
    "A volume's price now is beside it, and the price a reader asked to be told at. Open a reader to write to them.",
  ],
  "/owner/messages": [
    "Write to readers yourself, by email or as a phone alert: everyone, a group, or one person.",
    "Emails go only to readers who get the weekly email, never within 20 hours of another of ours, in their own daytime. One to everyone counts as their email for that week.",
    "Alerts: one a day at most, counting their own, and one of yours to anyone every 3 days.",
    "Neither can be taken back once sent. See how it looks and send yourself a test first.",
  ],
  "/owner/health": [
    "Whether the site is well: server errors, crawlers, outside lookups used this month and the background jobs.",
    "Errors show with emails and codes masked.",
  ],
  "/owner/stats": [
    "How many readers come, come back and sign up, and what they shelve.",
  ],
  "/owner/settings": [
    "Switches and limits without a deploy, who's on the team, background jobs and redirects.",
    "Each change asks why and goes in the Log. Some apply after a restart: it says which.",
  ],
  "/owner/tools": ["Dashboards and scripts outside the site, in one place."],
  "/owner/privacy": [
    "Requests for a reader's data, or for it to be deleted or corrected. Answer within 30 days, then mark it done with what you did.",
  ],
  "/owner/log": [
    "Every change made here: who, why, and what it was before and after. Newest first.",
    "The owner can undo most lines; an undo refuses if something changed since.",
  ],
};

export type Queue = keyof Waiting;
export const QUEUES: { queue: Queue; name: string; what: string }[] = [
  { queue: "reviews", name: "Reported reviews", what: "Keep or remove" },
  {
    queue: "fixes",
    name: "Anime fixes",
    what: "Corrections to After the anime",
  },
  {
    queue: "books",
    name: "Missing books",
    what: "Omnibus and deluxe books readers reported",
  },
];

type Dashboard = { href: string; name: string; what: string };
export const DASHBOARDS: { group: string; links: Dashboard[] }[] = [
  {
    group: "Money",
    links: [
      {
        href: "https://affiliate-program.amazon.com/home",
        name: "Amazon Associates",
        what: "Links and earnings",
      },
      {
        href: "https://members.cj.com/",
        name: "CJ",
        what: "Books-A-Million earnings",
      },
      {
        href: "https://app.impact.com/",
        name: "Impact",
        what: "Better World Books earnings",
      },
      {
        href: "https://appstoreconnect.apple.com/",
        name: "App Store Connect",
        what: "iPhone app and its Premium",
      },
      {
        href: "https://play.google.com/console",
        name: "Google Play Console",
        what: "Android app and its Premium",
      },
    ],
  },
  {
    group: "The site",
    links: [
      {
        href: "https://railway.com/dashboard",
        name: "Railway",
        what: "Deploys, logs and the console",
      },
      {
        href: "https://dash.cloudflare.com/",
        name: "Cloudflare",
        what: "Traffic, domain and cache",
      },
      {
        href: "https://search.google.com/search-console",
        name: "Search Console",
        what: "How Google lists the site",
      },
    ],
  },
  {
    group: "Where prices come from",
    links: [
      {
        href: "https://serpapi.com/dashboard",
        name: "SerpApi",
        what: "Searches left this month",
      },
      {
        href: "https://developer.ebay.com/my/keys",
        name: "eBay developers",
        what: "API keys and limits",
      },
    ],
  },
];

// Run in Railway's console. One that `writes` only looks until --apply.
// `args`: what goes after the script's name
export type Script = {
  file: string;
  what: string;
  writes: boolean;
  args?: string;
};
export const SCRIPTS: { group: string; scripts: Script[] }[] = [
  {
    group: "Readers",
    scripts: [
      {
        file: "grantPremium",
        what: "Give usernames a year of Premium, for giveaways",
        writes: true,
        args: "<username>",
      },
      {
        file: "seedImportMatches",
        what: "Fill the import's shared matches",
        writes: true,
      },
    ],
  },
  {
    group: "Prices",
    scripts: [
      {
        file: "recheckSamples",
        what: "Re-judge saved prices with today's rules",
        writes: true,
      },
      {
        file: "recheckEbaySets",
        what: "Ask eBay again about box sets and omnibuses",
        writes: true,
      },
    ],
  },
  {
    group: "Covers and names",
    scripts: [
      {
        file: "saveEnglishCovers",
        what: "Find English covers for saved series",
        writes: true,
      },
      {
        file: "saveHardcoverCovers",
        what: "Find covers for volumes without one",
        writes: true,
      },
      {
        file: "retitleNovels",
        what: "Rename light novels saved under the manga's name",
        writes: true,
      },
      {
        file: "mixedEditions",
        what: "List series that mix two numberings",
        writes: false,
      },
    ],
  },
];

export const commandOf = (script: Script, apply: boolean) =>
  [
    `node dist/scripts/${script.file}.js`,
    script.args,
    apply ? "--apply" : undefined,
  ]
    .filter(Boolean)
    .join(" ");
