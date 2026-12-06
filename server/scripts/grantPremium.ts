// Gives Premium to the named accounts for some months (a giveaway's winners),
// ending on its own; see src/plan/grantPremium.ts for who is skipped and why.
// Usernames are the ones readers sign in with (capitals don't matter).
//
//   node dist/scripts/grantPremium.js name1 name2 ...             dry run
//   node dist/scripts/grantPremium.js name1 name2 ... --apply     write
//   --months <n>: how long, 12 unless given
//   locally: npx tsx scripts/grantPremium.ts ... (DATABASE_URL in server/.env)
//
// Running it twice gives nothing twice: the second time they're Premium already.
import "dotenv/config";
import { pool, prisma } from "../src/config/prisma.js";
import { grantPremium } from "../src/plan/grantPremium.js";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const at = args.indexOf("--months");
const months = at >= 0 ? Number(args[at + 1]) : 12;
// each name once, however it's written (capitals don't matter at sign-in)
const names = [
  ...new Map(
    args
      .filter((arg, i) => !arg.startsWith("--") && !(at >= 0 && i === at + 1))
      .map((name) => [name.toLowerCase(), name]),
  ).values(),
];

async function main() {
  if (names.length === 0 || !Number.isInteger(months) || months < 1) {
    console.error("usage: grantPremium <username> ... [--months 12] [--apply]");
    process.exitCode = 1;
    return;
  }
  const host = new URL(process.env.DATABASE_URL ?? "postgres://unknown").host;
  console.log(`${apply ? "GRANTING" : "DRY RUN"}: ${months} months, ${host}\n`);
  const results = await grantPremium(names, { months, apply });
  for (const r of results) {
    const day = r.until ? ` (until ${r.until.toISOString().slice(0, 10)})` : "";
    console.log(`${r.name}: ${r.outcome}${day}`);
  }
  const given = results.filter(
    (r) => r.outcome === "granted" || r.outcome === "would grant",
  );
  console.log(
    `\n${given.length} of ${results.length} ${apply ? "given Premium" : "would be given Premium; add --apply to write"}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
