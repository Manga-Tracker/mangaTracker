// Volumes Open Library has no cover for get one from Hardcover when someone
// opens their series' page, or their own cover is shown
// (src/prices/sources/covers.ts fallbackCover). This asks Hardcover now for
// every saved volume still without a picture, so they're there before
// anyone looks. Vol. 1's picture is also its series' English cover
// (englishCover.ts).
//
// Hardcover answers 50 ISBNs a call, and one call goes out every couple of
// seconds: a few thousand volumes take a few minutes and a few dozen of the
// day's 4,500 calls (counted with the server's, in api_usage). Needs
// HARDCOVER_TOKEN. Google isn't asked, and a Hardcover thumbnail (under
// 200px) isn't saved: the cover route weighs it against Google's.
//
//   npx tsx scripts/saveHardcoverCovers.ts                     dry run: counts
//   npx tsx scripts/saveHardcoverCovers.ts --apply             ask and save
//   npx tsx scripts/saveHardcoverCovers.ts --apply --limit 500 only the first 500
//   --db <url>  another database (production); defaults to DATABASE_URL in
//               server/.env
//
// Safe to stop and run again: a volume Hardcover was asked about in the
// last 30 days is skipped.
import "dotenv/config";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
// set before the app's own code loads: it reads the address once, on import
const db = arg("db");
if (db) process.env.DATABASE_URL = db;
const apply = process.argv.includes("--apply");
const limit = Number(arg("limit")) || Infinity;

const A_CALL = 50;
const PAUSE_MS = 2_000;
const RETRY_NONE_MS = 30 * 24 * 60 * 60 * 1000;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function main() {
  const { prisma } = await import("../src/config/prisma.js");
  const { hasHardcover } = await import("../src/prices/sources/hardcover.js");
  const { warmHardcoverCovers } =
    await import("../src/prices/sources/covers.js");

  console.log(
    `${apply ? "SAVING" : "DRY RUN"}: ${new URL(process.env.DATABASE_URL!).host}\n`,
  );
  if (!hasHardcover()) {
    console.log("No HARDCOVER_TOKEN: nothing can be asked.");
    return;
  }
  const rows = await prisma.editionCover.findMany({
    where: {
      coverId: null,
      fallbackUrl: null,
      OR: [
        { hardcoverCheckedAt: null },
        { hardcoverCheckedAt: { lt: new Date(Date.now() - RETRY_NONE_MS) } },
      ],
    },
    select: { isbn13: true },
    orderBy: { isbn13: "asc" },
  });
  const todo = rows.map((r) => r.isbn13).slice(0, limit);
  console.log(`${rows.length} volumes without a picture to ask about`);
  console.log(`${Math.ceil(todo.length / A_CALL)} calls to Hardcover\n`);
  if (!apply) {
    console.log("Nothing asked. Add --apply to ask Hardcover and save.");
    return;
  }

  const withPicture = () =>
    prisma.editionCover.count({
      where: { isbn13: { in: todo }, fallbackUrl: { not: null } },
    });
  const before = await withPicture();
  for (let i = 0; i < todo.length; i += A_CALL) {
    await warmHardcoverCovers(todo.slice(i, i + A_CALL)).catch((e: Error) =>
      console.log(`  ! ${e.message}`),
    );
    console.log(
      `  ${Math.min(i + A_CALL, todo.length)}/${todo.length} asked, ${(await withPicture()) - before} found`,
    );
    await sleep(PAUSE_MS);
  }
  console.log(`\n${(await withPicture()) - before} volumes now have a cover.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  // the app's database pool would keep the script open
  .finally(() => process.exit());
