// What's new: the big features, newest first. One list for the website's
// Updates page (pages/Updates) and the phone app's What's new (copied there
// by its sync-core), so a feature is written up once. Plain text only.

export type Update = {
  name: string;
  body: string;
  // a feature of one of them only: left off the other's list
  only?: "web" | "phone";
  // how the phone app says it, when the website's words are about the
  // website ("On iPhone, they work in the app")
  phoneBody?: string;
  // a few words, for the website's small spaces: the home page's list
  // (components/whatsNew) and the phones' bar (components/topBar). The
  // newest four there need one
  line?: string;
  // where to try it, for when it's the newest
  go?: { label: string; to: string };
};

// the big features only, a line each. Add new ones here when they ship
export const UPDATES: Update[] = [
  {
    name: "Your stats",
    body: "The collector you are, your shelf in real life, the hours you've read, your taste in genres and stars, and what you've paid, all on one page from the menu.",
    only: "phone",
  },
  {
    name: "Alerts on your phone",
    body: "Switch them on in Settings: a volume for your shelf the day it's out, and price drops on your To buy list. On iPhone, they work in the app.",
    phoneBody:
      "Switch them on in Settings: a volume for your shelf the day it's out, and price drops on your To buy list.",
    line: "Know the day a volume is out",
    go: { label: "Switch them on", to: "/settings/new-releases" },
  },
  {
    name: "The app on your phone",
    only: "web",
    line: "In the App Store and on Google Play, with the same shelf",
    body: "Get Manga Tracker in the App Store or on Google Play: same account, same shelf. It opens even with no signal, and the chapters and volumes you change offline save when you're back.",
  },
  {
    name: "Your shelf with no signal",
    body: "The app opens on your shelf even offline, and the chapters and volumes you change save when you're back.",
    only: "phone",
  },
  {
    name: "A weekly email",
    line: "The volumes out or due soon for your shelf",
    body: "Switch it on in Settings for one email a week: volumes for your shelf that just came out or are due soon. Quiet weeks, no email. Price drops come as alerts on your phone.",
  },
  {
    name: "Your shelf, by edition",
    line: "Your place, counted in VIZBIG or 3‑in‑1 books",
    body: "Collect a series as VIZBIG, Definitive or 3-in-1? Your shelf, your place and the New tab count in that edition's books, and say when its next one is out.",
  },
  {
    name: "Forgot your password?",
    body: "Add an email when you sign up or in Settings, and reset a forgotten password from the sign-in page.",
  },
  {
    name: "After the anime",
    body: "Finished a season? Look up the show and see which chapter of the manga to start at, which volume that's in, and what it costs.",
  },
  {
    name: "Read by volume",
    body: "Keep your place by chapter, by volume, or both. Switch it for one series on its page, or for your whole shelf in Settings.",
  },
  {
    name: "Deluxe and omnibus editions",
    body: "Tell a series which edition you collect, and the next book to buy and the cost to finish follow that edition instead of single volumes.",
  },
  {
    name: "What you've spent",
    body: "Note what you paid for each book and the day you bought it, and see what you've spent on a series and on your whole shelf. Only you can see it.",
  },
  {
    name: "Box sets up front",
    body: "A series' price page shows its box sets first, with its deluxe and omnibus books listed underneath.",
  },
  {
    name: "Upcoming Releases",
    body: "Every volume coming out for your shelf, circled on a calendar. Save the dates to Google, Apple or Outlook, one at a time or a whole month at once.",
  },
  {
    name: "A New tab that keeps up",
    body: "A big shelf's new volumes sort themselves into Next for you, A few to get and Long reads ahead, and the tab opens straight away.",
  },
  {
    name: "What your shelf is worth",
    body: "See what your collection is worth from the prices we've recorded, and which volumes are on sale right now.",
  },
  {
    name: "Preorder upcoming volumes",
    body: "Volumes show up before they're out, with their release date and where to preorder them.",
  },
  {
    name: "Scan your volumes",
    body: "Point your phone at the barcodes on a stack of volumes and they go straight onto your shelf.",
  },
  {
    name: "Finish the series",
    body: "See what the volumes not on your shelf cost, all together.",
  },
  {
    name: "Track the volumes you own",
    body: "Mark which volumes are on your shelf, and see what's next to get.",
  },
  {
    name: "Light novels",
    body: "Add and price light novels alongside your manga.",
  },
  {
    name: "A To read list",
    body: "Save what you want to read next, from your shelf or any series' price page, and start it when you're ready.",
  },
  {
    name: "Import from more places",
    body: "Bring your list from Goodreads, AniList, Kitsu, Book Catalogue, or any CSV, alongside MyAnimeList.",
  },
];

export const UPDATES_DESCRIPTION =
  "New on Manga Tracker: an app for your phone that works offline, a weekly email for your shelf, shelves that count in deluxe and omnibus books, and new English volumes.";

// the list as one of them shows it
export const updatesFor = (where: "web" | "phone") =>
  UPDATES.filter((update) => !update.only || update.only === where).map(
    (update) => ({
      name: update.name,
      body: (where === "phone" && update.phoneBody) || update.body,
      line: update.line,
      go: update.go,
    }),
  );

// what's coming next, under the list
export const COMING_SOON = {
  name: "A release calendar for everyone",
  body: "Every English volume coming out, week by week, whether you have a shelf or not.",
};
