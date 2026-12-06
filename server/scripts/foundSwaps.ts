// The swaps the release fill's books would make once RELEASE_SWAPS=on
// (prices/trustedBooks.ts): for each saved series list, the listed book a
// PRH+ANN book would take the place of. Reads only; writes nothing, asks no
// outside source. Look these over before switching swaps on: a swap moves
// readers' books and can't be undone.
//
//   npx tsx scripts/foundSwaps.ts            the local database
//   --db <url>                               another one (read only)
import "dotenv/config";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
if (arg("db")) process.env.DATABASE_URL = arg("db");
// (this process only: what the swaps would be)
process.env.RELEASE_SWAPS = "on";

const { prisma } = await import("../src/config/prisma.js");
const { knownSeries } = await import("../src/collector/fillShared.js");
const { finalKey } = await import("../src/prices/seriesCache.js");
const { hasReissue } = await import("../src/prices/reissue.js");
const { withTrustedBooks } = await import("../src/prices/trustedBooks.js");
const { FOUND_SOURCES } = await import("../src/prices/releaseRecords.js");

let total = 0;
for (const info of await knownSeries()) {
  if (hasReissue([info.name])) continue;
  const saved = await prisma.seriesVolumes.findUnique({
    where: { key: finalKey(info.name) },
  });
  if (!Array.isArray(saved?.volumes) || !saved.volumes.length) continue;
  const { volumes, swaps } = await withTrustedBooks(
    info.name,
    info,
    saved.volumes as never,
  );
  const found = swaps.filter((swap) => FOUND_SOURCES.includes(swap.source));
  if (!found.length) continue;
  const titleOf = new Map(volumes.map((v) => [v.isbn13, v.title]));
  console.log(`\n${info.name}`);
  for (const swap of found)
    console.log(
      `  vol. ${swap.volume}: ${swap.from} -> ${swap.to} (${swap.source}) ${titleOf.get(swap.to) ?? ""}`,
    );
  total += found.length;
}
console.log(`\n${total} swaps would be made`);
await prisma.$disconnect();
