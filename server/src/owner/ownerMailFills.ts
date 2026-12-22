// The owner's messages, filled in for each reader (owner/emailRouter.ts and
// the owner's alerts): the same words, each reader's own name and next
// volume. A fill-in the reader has nothing for leaves them out of that
// message (no "Hi ," or "your next volume, , is"), and the count says so.
//   {name}         what they're called here ("there" for a name we made up)
//   {next volume}  the next volume of a series on their shelf, out now and
//                  not theirs, as the weekly email reads it ("D.Gray-man,
//                  Vol. 4")
//   {next price}   its cheapest copy now, new or used ("$9.98 used on eBay")
import { prisma } from "../config/prisma.js";
import { isShelfOnly, type Prefs } from "../models/userQueries.js";
import { getCheapestCopies } from "../models/priceHistory.js";
import { shopName } from "../prices/volumeNames.js";
import { shelfNextVolumes, shelfOf } from "../digest/digestData.js";
import { greetName } from "../digest/digestEmail.js";

export const FILL_INS = ["{name}", "{next volume}", "{next price}"] as const;

// the series read for a next volume: their latest, as the background does
// (collector/emailVolumes.ts), so a huge shelf costs no more than a page
const SERIES_READ = 40;

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export type Fills = {
  name: string;
  next: { title: string; isbn13: string; price: string | null } | null;
};

const needsNext = (text: string) =>
  text.includes("{next volume}") || text.includes("{next price}");

// what a reader's fill-ins are: only what the words use is looked up
export async function fillsFor(
  user: { id: number; username: string; prefs: unknown },
  words: string,
  now = new Date(),
): Promise<Fills> {
  const name = greetName(user.username) ?? "there";
  if (!needsNext(words)) return { name, next: null };
  const prefs = (user.prefs ?? {}) as Prefs;
  const [shelf, toBuy] = await Promise.all([
    shelfOf(user.id, prefs.trackBy, { take: SERIES_READ, skip: 0 }),
    prisma.toBuy.findMany({
      where: { userId: user.id },
      select: { isbn13: true },
    }),
  ]);
  const [first] = shelfNextVolumes(
    shelf,
    new Set(toBuy.map((t) => t.isbn13.trim())),
    now.toISOString().slice(0, 10),
  );
  if (!first) return { name, next: null };
  // shelf-only mode: no price for them, so a {next price} message skips them
  if (isShelfOnly(prefs))
    return {
      name,
      next: { title: first.title, isbn13: first.isbn13, price: null },
    };
  const country = prefs.country === "ca" ? "ca" : "us";
  const copies = (
    await getCheapestCopies([first.isbn13], undefined, country)
  ).get(first.isbn13);
  const cheapest = [copies?.new, copies?.used]
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .sort((a, b) => a.cents - b.cents)[0];
  const price = cheapest
    ? `${money(cheapest.cents)}${cheapest === copies?.used ? " used" : ""} at ${shopName(cheapest.store)}`
    : null;
  return { name, next: { title: first.title, isbn13: first.isbn13, price } };
}

// the words filled in, or null when they ask for something this reader
// has none of. `html`: the words are HTML, so what's filled in is escaped
// (a username can't add markup)
export function fill(text: string, fills: Fills, html = false): string | null {
  if (text.includes("{next volume}") && !fills.next) return null;
  if (text.includes("{next price}") && !fills.next?.price) return null;
  const put = (value: string) => (html ? escHtml(value) : value);
  return text
    .replaceAll("{name}", put(fills.name))
    .replaceAll("{next volume}", put(fills.next?.title ?? ""))
    .replaceAll("{next price}", put(fills.next?.price ?? ""));
}
const escHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
