// Premium given away (a giveaway's winners): a Collector plan that ends on
// its own after some months, with no store behind it. planOf (planRules.ts)
// already treats a Collector past its planUntil as free, so nothing has to
// run when it's over. Run by scripts/grantPremium.ts.
//
// Only a free account with no store subscription on record is given one:
// - an early member already has everything, for good;
// - anyone on Premium (paid, or given before) keeps what they have;
// - an account that ever held an App Store or Google Play subscription is
//   left to the stores, whose checks and notifications set the plan's end
//   (googlePurchases.ts would end a given year early on a lapsed token)
import { exactly } from "../models/exactly.js";
import { prisma } from "../config/prisma.js";
import { planOf } from "./planRules.js";

export type Grant = {
  name: string;
  // what happened, or would on a dry run
  outcome:
    | "granted"
    | "would grant"
    | "not found"
    | "early member"
    | "already Premium"
    | "store subscription";
  // the plan's end: the new one when granted, the current one otherwise
  until: Date | null;
};

// `months` from `now`, the same day of the month (Dec 6 to Dec 6)
const monthsOn = (now: Date, months: number) => {
  const end = new Date(now);
  end.setMonth(end.getMonth() + months);
  return end;
};

export async function grantPremium(
  names: string[],
  {
    months,
    apply,
    now = new Date(),
  }: { months: number; apply: boolean; now?: Date },
): Promise<Grant[]> {
  const until = monthsOn(now, months);
  const results: Grant[] = [];
  for (const name of names) {
    // as at sign-in: capitals don't matter
    const user = await prisma.user.findFirst({
      where: { username: exactly(name) },
      select: {
        id: true,
        plan: true,
        planUntil: true,
        appleSubscription: true,
        googlePurchaseToken: true,
      },
    });
    if (!user) {
      results.push({ name, outcome: "not found", until: null });
      continue;
    }
    const plan = planOf(user, now);
    if (plan === "early") {
      results.push({ name, outcome: "early member", until: null });
      continue;
    }
    if (plan === "collector") {
      results.push({ name, outcome: "already Premium", until: user.planUntil });
      continue;
    }
    if (user.appleSubscription || user.googlePurchaseToken) {
      results.push({
        name,
        outcome: "store subscription",
        until: user.planUntil,
      });
      continue;
    }
    if (apply) {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          // doesn't renew: the member card says "Ends <day>"
          data: { plan: "collector", planUntil: until, planRenews: false },
        }),
        // "Premium since", kept if they were a Collector before
        prisma.user.updateMany({
          where: { id: user.id, collectorSince: null },
          data: { collectorSince: now },
        }),
      ]);
    }
    results.push({ name, outcome: apply ? "granted" : "would grant", until });
  }
  return results;
}
