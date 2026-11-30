// What a Google Play subscription means for the plan
// (src/plan/googlePurchases.ts planFromGoogle)
import {
  planFromGoogle,
  type GoogleSubscription,
} from "../../plan/googlePurchases.js";

const now = new Date();
const later = new Date(now.getTime() + 30 * 86_400_000);
const inState = (subscriptionState: string): GoogleSubscription => ({
  subscriptionState,
  lineItems: [
    {
      productId: "collector",
      expiryTime: later.toISOString(),
      autoRenewingPlan: { autoRenewEnabled: true },
      offerDetails: { basePlanId: "yearly" },
    },
  ],
});

test("active renews; in the grace period it's paid and renews, as Play is still trying", () => {
  expect(
    planFromGoogle(inState("SUBSCRIPTION_STATE_ACTIVE"), { now }),
  ).toMatchObject({
    until: later,
    renews: true,
    ended: false,
    product: "collector.yearly",
  });
  expect(
    planFromGoogle(inState("SUBSCRIPTION_STATE_IN_GRACE_PERIOD"), { now }),
  ).toMatchObject({ until: later, renews: true, ended: false });
});

test("cancelled runs to its end without renewing", () => {
  expect(
    planFromGoogle(inState("SUBSCRIPTION_STATE_CANCELED"), { now }),
  ).toMatchObject({ until: later, renews: false, ended: false });
});

test("expired or on hold ends the plan now", () => {
  for (const state of [
    "SUBSCRIPTION_STATE_EXPIRED",
    "SUBSCRIPTION_STATE_ON_HOLD",
  ])
    expect(planFromGoogle(inState(state), { now })).toMatchObject({
      until: now,
      renews: false,
      ended: true,
    });
});

test("refunded ends the plan now, whatever the state", () => {
  expect(
    planFromGoogle(inState("SUBSCRIPTION_STATE_CANCELED"), {
      now,
      refunded: true,
    }),
  ).toMatchObject({ until: now, renews: false, ended: true });
});

test("paused or pending is nothing paid", () => {
  for (const state of [
    "SUBSCRIPTION_STATE_PAUSED",
    "SUBSCRIPTION_STATE_PENDING",
    "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED",
  ])
    expect(planFromGoogle(inState(state), { now })).toBeNull();
});

test("only the collector subscription counts, the latest of its line items", () => {
  const sub = inState("SUBSCRIPTION_STATE_ACTIVE");
  expect(
    planFromGoogle({ ...sub, lineItems: [{ productId: "coins" }] }, { now }),
  ).toBeNull();
  const sooner = new Date(now.getTime() + 86_400_000).toISOString();
  const two = planFromGoogle(
    {
      ...sub,
      lineItems: [
        { productId: "collector", expiryTime: sooner },
        ...sub.lineItems!,
      ],
    },
    { now },
  );
  expect(two?.until).toEqual(later);
});
