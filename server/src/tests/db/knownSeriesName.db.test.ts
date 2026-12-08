// A series address can be only the slug of its name; knownSeriesName finds
// the real name with slugify done in SQL (prices/sources/anilist.ts). The
// two must agree: before, Postgres turned "Pokémon" into "pok-mon" while
// slugify makes "poke-mon", so an accented series never opened by address
import { knownSeriesName } from "../../prices/sources/anilist.js";
import { slugify } from "../../prices/stores/match.js";
import { closeDb, prisma } from "./testDb.js";

const NAMES = [
  "Zzslug Pokémon Adventures",
  "Zzslug The World's Finest Assassin Gets Reincarnated in Another World as an Aristocrat Light Novel",
  "Zzslug Hunter × Hunter",
  // an uppercase accented letter: lower() and NFKD must agree with slugify
  "Zzslug Ōoku: The Inner Chambers",
];
const clean = () =>
  prisma.seriesInfo.deleteMany({
    where: { slug: { in: NAMES.map(slugify) } },
  });

beforeAll(async () => {
  await clean();
  await prisma.seriesInfo.createMany({
    data: NAMES.map((name) => ({
      slug: slugify(name),
      info: { name, status: "RELEASING" },
    })),
  });
});
afterAll(async () => {
  await clean();
  await closeDb();
});

test("an address finds the series whose slug it is, accents and long names too", async () => {
  for (const name of NAMES) {
    // the page gets the address with its dashes as spaces
    const fromAddress = slugify(name).replace(/-/g, " ");
    expect(await knownSeriesName(fromAddress)).toBe(name);
  }
});
