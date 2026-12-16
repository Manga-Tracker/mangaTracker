// What's in the owner's area, in one place. To add a page: a line in TABS
// (and its route in pages/routes.tsx). A list of things to decide: a line in
// QUEUES, its page in Review.tsx and its count in the server's
// src/stats/waiting.ts. A dashboard or script: a line below; Tools draws it
import type { OwnerRole } from "../../lib/owner";
import type { Waiting } from "../../lib/stats";

// `min`: the least role that sees it (lib/owner.ts). The server checks again
export const TABS: { to: string; name: string; min: OwnerRole }[] = [
  { to: "/owner", name: "Today", min: "owner" },
  { to: "/owner/people", name: "People", min: "viewer" },
  { to: "/owner/stats", name: "Stats", min: "owner" },
  { to: "/owner/review", name: "To review", min: "moderator" },
  { to: "/owner/reviews", name: "Reviews", min: "moderator" },
  { to: "/owner/catalog", name: "Catalog", min: "viewer" },
  { to: "/owner/prices", name: "Prices", min: "viewer" },
  { to: "/owner/push", name: "Push", min: "owner" },
  { to: "/owner/health", name: "Health", min: "owner" },
  { to: "/owner/privacy", name: "Privacy", min: "owner" },
  { to: "/owner/sales", name: "Sales", min: "owner" },
  { to: "/owner/tools", name: "Tools", min: "owner" },
  { to: "/owner/settings", name: "Settings", min: "owner" },
  { to: "/owner/log", name: "Log", min: "viewer" },
];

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
