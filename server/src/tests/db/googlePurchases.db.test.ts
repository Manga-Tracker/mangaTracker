// Collector bought through Google Play, through the real routes and a real
// database, with a stand-in for Google's answer about a purchase token only
// (src/plan/googlePurchases.ts)
import request from "supertest";
import { jest } from "@jest/globals";
import { app } from "../../app.js";
import config from "../../config/config.js";
import {
  googlePlay,
  type GoogleSubscription,
} from "../../plan/googlePurchases.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const PASSWORD = "a good password";
const day = 86_400_000;

// what "Google" says about each token; a token it doesn't know is null
const google = new Map<string, GoogleSubscription>();
let asked = 0;
googlePlay.subscription = async (token: string) => {
  asked += 1;
  return google.get(token) ?? null;
};
// the tokens we told "Google" we'd acknowledged
let acknowledged: string[] = [];
googlePlay.acknowledge = async (token: string) => {
  acknowledged.push(token);
};

// the push address's secret
const SECRET = "rtdn-secret-for-tests";
config.GOOGLE_RTDN_TOKEN = SECRET;

const TOKEN = "play-token-aaaaaaaaaa";
// a subscription to "collector" on one base plan, ending then
const collector = (
  over: Partial<GoogleSubscription> = {},
  { basePlanId = "yearly", ends = Date.now() + 365 * day } = {},
): GoogleSubscription => ({
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
  acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
  lineItems: [
    {
      productId: "collector",
      expiryTime: new Date(ends).toISOString(),
      autoRenewingPlan: { autoRenewEnabled: true },
      offerDetails: { basePlanId },
    },
  ],
  ...over,
});

// a Pub/Sub push about a token, as Google sends it
const push = (data: object) => ({
  message: {
    data: Buffer.from(JSON.stringify(data)).toString("base64"),
    messageId: "1",
  },
  subscription: "projects/x/subscriptions/play",
});
const aboutToken = (purchaseToken: string) =>
  push({
    packageName: "xyz.mangatracker.app",
    subscriptionNotification: { notificationType: 2, purchaseToken },
  });

// a push to our address, with the secret
const notify = (body: object, token = SECRET) =>
  request(app).post(`/api/google/notifications?token=${token}`).send(body);

async function reader(name = "reader", plan = "free") {
  const userId = (await userQueries.addUser(name, PASSWORD))!;
  await prisma.user.update({ where: { id: userId }, data: { plan } });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD })
    .expect(200);
  return { userId, agent };
}

const buy = (agent: ReturnType<typeof request.agent>, token = TOKEN) =>
  agent.post("/api/account/plan/google").send({ purchaseToken: token });

beforeEach(async () => {
  await emptyDb();
  google.clear();
  asked = 0;
  acknowledged = [];
});
afterAll(closeDb);

test("a purchase Google vouches for makes a Collector until it ends, on the base plan bought", async () => {
  const ends = Date.now() + 365 * day;
  google.set(TOKEN, collector({}, { ends }));
  const { userId, agent } = await reader();
  const res = await buy(agent).expect(200);
  expect(res.body).toMatchObject({
    plan: "collector",
    member: { period: "year", renews: true, sinceKind: "collector" },
  });
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({
    plan: "collector",
    googlePurchaseToken: TOKEN,
    googleProduct: "collector.yearly",
    planRenews: true,
  });
  expect(user?.planUntil?.getTime()).toBe(ends);
});

test("a monthly base plan is collector.monthly", async () => {
  google.set(TOKEN, collector({}, { basePlanId: "monthly" }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user?.googleProduct).toBe("collector.monthly");
});

test("another product, an expired subscription, or a token Google doesn't know changes nothing", async () => {
  google.set("coins-token-aaaaaaa", {
    ...collector(),
    lineItems: [{ productId: "coins", expiryTime: new Date().toISOString() }],
  });
  google.set(
    "expired-token-aaaaa",
    collector({ subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" }),
  );
  google.set(
    "pending-token-aaaaa",
    collector({ subscriptionState: "SUBSCRIPTION_STATE_PENDING" }),
  );
  const { userId, agent } = await reader();
  for (const token of [
    "coins-token-aaaaaaa",
    "expired-token-aaaaa",
    "pending-token-aaaaa",
    "unknown-token-aaaaa",
  ]) {
    const res = await buy(agent, token).expect(400);
    expect(res.body.error[0].msg).toBe("Google didn't confirm that purchase.");
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ plan: "free", googlePurchaseToken: null });
});

test("a purchase token that isn't one is refused before Google is asked", async () => {
  const { agent } = await reader();
  for (const bad of [undefined, 42, "short", "x".repeat(513)]) {
    const res = await agent
      .post("/api/account/plan/google")
      .send({ purchaseToken: bad })
      .expect(400);
    expect(res.body.error[0].msg).toBe("That purchase couldn't be read.");
  }
  expect(asked).toBe(0);
});

test("signed out, a purchase is turned away", async () => {
  await request(app)
    .post("/api/account/plan/google")
    .send({ purchaseToken: TOKEN })
    .expect(401);
});

test("restored on another account, the subscription moves with the Google account, and the log says so", async () => {
  google.set(TOKEN, collector());
  const first = await reader("first");
  await buy(first.agent).expect(200);
  const second = await reader("second");
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  await buy(second.agent).expect(200);
  expect(warn).toHaveBeenCalledWith(
    `Google Play subscription moved from user ${first.userId} to user ${second.userId}`,
  );
  warn.mockRestore();
  const [a, b] = await Promise.all(
    [first.userId, second.userId].map((id) =>
      prisma.user.findUnique({ where: { id } }),
    ),
  );
  expect(a).toMatchObject({ plan: "free", googlePurchaseToken: null });
  expect(b).toMatchObject({ plan: "collector", googlePurchaseToken: TOKEN });
});

test("moved to another account, the old one keeps a plan the App Store pays for", async () => {
  google.set(TOKEN, collector());
  const first = await reader("first");
  await buy(first.agent).expect(200);
  const appleEnd = new Date(Date.now() + 200 * day);
  await prisma.user.update({
    where: { id: first.userId },
    data: {
      appleSubscription: "apple-sub-1",
      planUntil: appleEnd,
      appleUntil: appleEnd,
    },
  });
  const second = await reader("second");
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  await buy(second.agent).expect(200);
  warn.mockRestore();
  const a = await prisma.user.findUnique({ where: { id: first.userId } });
  expect(a).toMatchObject({
    plan: "collector",
    googlePurchaseToken: null,
    planUntil: appleEnd,
  });
});

test("an early member who subscribes stays an early member", async () => {
  google.set(TOKEN, collector());
  const { userId, agent } = await reader("early", "early");
  await buy(agent).expect(200);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ plan: "early", googlePurchaseToken: TOKEN });
});

test("a notification is checked with Google, then moves the end on", async () => {
  google.set(TOKEN, collector({}, { ends: Date.now() + day }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  const later = Date.now() + 400 * day;
  google.set(TOKEN, collector({}, { ends: later }));
  await notify(aboutToken(TOKEN)).expect(204);
  let user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user?.planUntil?.getTime()).toBe(later);
  // cancelled: still a Collector until it ends, no longer renewing
  google.set(
    TOKEN,
    collector(
      { subscriptionState: "SUBSCRIPTION_STATE_CANCELED" },
      { ends: later },
    ),
  );
  await notify(aboutToken(TOKEN)).expect(204);
  user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ plan: "collector", planRenews: false });
  // expired (a refund, or it ran out): over now
  google.set(
    TOKEN,
    collector({ subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" }),
  );
  await notify(aboutToken(TOKEN)).expect(204);
  expect((await agent.get("/api/account/plan").expect(200)).body.plan).toBe(
    "free",
  );
  user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({
    googlePurchaseToken: null,
    googleProduct: null,
    planRenews: false,
  });
});

// fix: on hold let go of the token, so the card working again found no one
test("a card that fails, then works again, brings Premium back by itself", async () => {
  google.set(TOKEN, collector());
  const { agent } = await reader();
  await buy(agent).expect(200);
  const planNow = async () =>
    (await agent.get("/api/account/plan").expect(200)).body.plan;
  google.set(
    TOKEN,
    collector({ subscriptionState: "SUBSCRIPTION_STATE_ON_HOLD" }),
  );
  await notify(aboutToken(TOKEN)).expect(204);
  expect(await planNow()).toBe("free");
  google.set(TOKEN, collector());
  await notify(aboutToken(TOKEN)).expect(204);
  expect(await planNow()).toBe("collector");
});

test("a token Google no longer knows ends Google's part of the plan", async () => {
  google.set(TOKEN, collector());
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  google.delete(TOKEN);
  await notify(aboutToken(TOKEN)).expect(204);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ googlePurchaseToken: null });
  expect(user!.planUntil!.getTime()).toBeLessThanOrEqual(Date.now());
});

test("a notification for a token nobody holds changes nothing", async () => {
  google.set(TOKEN, collector());
  const { userId } = await reader();
  await notify(aboutToken(TOKEN)).expect(204);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ plan: "free", googlePurchaseToken: null });
});

test("a refund (a voided purchase) ends the plan now, once Google knows the token", async () => {
  const later = Date.now() + 300 * day;
  google.set(TOKEN, collector({}, { ends: later }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  // refunded without the subscription being cut short at Google
  google.set(
    TOKEN,
    collector(
      { subscriptionState: "SUBSCRIPTION_STATE_CANCELED" },
      { ends: later },
    ),
  );
  await notify(
    push({
      packageName: "xyz.mangatracker.app",
      voidedPurchaseNotification: { purchaseToken: TOKEN, productType: 1 },
    }),
  ).expect(204);
  expect(asked).toBe(2);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ googlePurchaseToken: null });
  expect(user!.planUntil!.getTime()).toBeLessThanOrEqual(Date.now());
  expect((await agent.get("/api/account/plan").expect(200)).body.plan).toBe(
    "free",
  );
});

test("Google's end never cuts short a plan the App Store pays for", async () => {
  google.set(TOKEN, collector({}, { ends: Date.now() + day }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  const appleEnds = new Date(Date.now() + 200 * day);
  await prisma.user.update({
    where: { id: userId },
    data: {
      appleSubscription: "2000000111",
      planUntil: appleEnds,
      appleUntil: appleEnds,
      planRenews: true,
    },
  });
  google.set(
    TOKEN,
    collector({ subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" }),
  );
  await notify(aboutToken(TOKEN)).expect(204);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({
    plan: "collector",
    googlePurchaseToken: null,
    googleProduct: null,
    planRenews: true,
  });
  expect(user?.planUntil?.getTime()).toBe(appleEnds.getTime());
});

test("an upgrade's new token moves the account holding the old one", async () => {
  google.set(TOKEN, collector({}, { basePlanId: "monthly" }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  const NEW = "play-token-bbbbbbbbbb";
  google.set(NEW, collector({ linkedPurchaseToken: TOKEN }));
  await notify(aboutToken(NEW)).expect(204);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({
    plan: "collector",
    googlePurchaseToken: NEW,
    googleProduct: "collector.yearly",
  });
});

test("the push address is off without its secret, and turns away a wrong one", async () => {
  google.set(TOKEN, collector());
  config.GOOGLE_RTDN_TOKEN = undefined;
  try {
    await notify(aboutToken(TOKEN)).expect(404);
  } finally {
    config.GOOGLE_RTDN_TOKEN = SECRET;
  }
  await notify(aboutToken(TOKEN), "wrong").expect(403);
  await request(app)
    .post("/api/google/notifications")
    .send(aboutToken(TOKEN))
    .expect(403);
  expect(asked).toBe(0);
});

test("a push from another subscription or about another app is answered and ignored", async () => {
  google.set(TOKEN, collector({}, { ends: Date.now() + day }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  asked = 0;
  config.GOOGLE_RTDN_SUBSCRIPTION = "projects/ours/subscriptions/play";
  try {
    await notify(aboutToken(TOKEN)).expect(204);
  } finally {
    config.GOOGLE_RTDN_SUBSCRIPTION = undefined;
  }
  await notify(
    push({
      packageName: "com.someone.else",
      subscriptionNotification: { purchaseToken: TOKEN },
    }),
  ).expect(204);
  expect(asked).toBe(0);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ googlePurchaseToken: TOKEN });
});

test("when Google can't be reached for a notification, it's answered 500 so Pub/Sub sends it again", async () => {
  const real = googlePlay.subscription;
  googlePlay.subscription = async () => {
    throw new Error("Google is down");
  };
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    await notify(aboutToken(TOKEN)).expect(500);
  } finally {
    googlePlay.subscription = real;
    spy.mockRestore();
  }
});

test("a purchase not yet acknowledged is acknowledged; an acknowledged one isn't again", async () => {
  google.set(
    TOKEN,
    collector({ acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING" }),
  );
  const first = await reader("first");
  await buy(first.agent).expect(200);
  expect(acknowledged).toEqual([TOKEN]);
  google.set(TOKEN, collector());
  await buy(first.agent).expect(200);
  expect(acknowledged).toEqual([TOKEN]);
});

test("a notification about one not yet acknowledged acknowledges it", async () => {
  google.set(TOKEN, collector());
  const { agent } = await reader();
  await buy(agent).expect(200);
  google.set(
    TOKEN,
    collector({ acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING" }),
  );
  await notify(aboutToken(TOKEN)).expect(204);
  expect(acknowledged).toEqual([TOKEN]);
});

test("when acknowledging fails, the purchase still goes through", async () => {
  google.set(
    TOKEN,
    collector({ acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING" }),
  );
  const real = googlePlay.acknowledge;
  googlePlay.acknowledge = async () => {
    throw new Error("Google is down");
  };
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { agent } = await reader();
    const res = await buy(agent).expect(200);
    expect(res.body.plan).toBe("collector");
    expect(spy).toHaveBeenCalled();
  } finally {
    googlePlay.acknowledge = real;
    spy.mockRestore();
  }
});

test("Play Console's test message is answered; a body that isn't a push is turned away", async () => {
  await notify(
    push({ packageName: "xyz.mangatracker.app", testNotification: {} }),
  ).expect(204);
  for (const bad of [{}, { message: {} }, { message: { data: "%%%" } }])
    await notify(bad).expect(400);
  expect(asked).toBe(0);
});

test("a plan about to end is checked with Google when the app reads it, at most once an hour", async () => {
  google.set(TOKEN, collector({}, { ends: Date.now() + 2 * 60 * 60_000 }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  asked = 0;
  // renewed at Google, but no notification came
  const renewed = Date.now() + 30 * day;
  google.set(TOKEN, collector({}, { ends: renewed }));
  // the purchase just asked Google: not again within the hour
  await agent.get("/api/account/plan").expect(200);
  expect(asked).toBe(0);
  // an hour later it's asked
  await prisma.user.update({
    where: { id: userId },
    data: { googleCheckedAt: new Date(Date.now() - 61 * 60_000) },
  });
  await agent.get("/api/account/plan").expect(200);
  expect(asked).toBe(1);
  let user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user?.planUntil?.getTime()).toBe(renewed);
  // now a month away: not asked, however long since the last time
  await prisma.user.update({
    where: { id: userId },
    data: { googleCheckedAt: new Date(Date.now() - 5 * 60 * 60_000) },
  });
  await agent.get("/api/account/plan").expect(200);
  expect(asked).toBe(1);
  user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user?.planUntil?.getTime()).toBe(renewed);
});

test("once Google says it has ended, the plan ends and is never asked about again", async () => {
  google.set(TOKEN, collector({}, { ends: Date.now() + 60 * 60_000 }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  google.set(
    TOKEN,
    collector({ subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" }),
  );
  await prisma.user.update({
    where: { id: userId },
    data: { googleCheckedAt: null },
  });
  asked = 0;
  expect((await agent.get("/api/account/plan").expect(200)).body.plan).toBe(
    "free",
  );
  expect(asked).toBe(1);
  await prisma.user.update({
    where: { id: userId },
    data: { googleCheckedAt: new Date(Date.now() - 5 * 60 * 60_000) },
  });
  await agent.get("/api/account/plan").expect(200);
  expect(asked).toBe(1);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user).toMatchObject({ googlePurchaseToken: null });
});

test("when Google can't be asked, reading the plan still works", async () => {
  google.set(TOKEN, collector({}, { ends: Date.now() + 60 * 60_000 }));
  const { userId, agent } = await reader();
  await buy(agent).expect(200);
  await prisma.user.update({
    where: { id: userId },
    data: { googleCheckedAt: null },
  });
  const real = googlePlay.subscription;
  googlePlay.subscription = async () => {
    throw new Error("Google is down");
  };
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    const res = await agent.get("/api/account/plan").expect(200);
    expect(res.body.plan).toBe("collector");
    const purchase = await buy(agent).expect(503);
    expect(purchase.body.error[0].msg).toBe(
      "Google Play couldn't be reached. Try again in a minute.",
    );
  } finally {
    googlePlay.subscription = real;
    spy.mockRestore();
  }
});

test("a lapsed App Store subscription doesn't keep a refunded Google plan, and a refund can't be bought back", async () => {
  google.set(TOKEN, collector({}, { ends: Date.now() + 365 * day }));
  const { userId, agent } = await reader();
  // an old Apple subscription on record, long over
  await prisma.user.update({
    where: { id: userId },
    data: {
      appleSubscription: "2000000999",
      appleUntil: new Date(Date.now() - 30 * day),
    },
  });
  await buy(agent).expect(200);
  // refunded
  await notify(
    push({
      packageName: "xyz.mangatracker.app",
      voidedPurchaseNotification: { purchaseToken: TOKEN },
    }),
  ).expect(204);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user!.planUntil!.getTime()).toBeLessThanOrEqual(Date.now());
  // Google may still call it active: posting it again doesn't bring it back
  google.set(TOKEN, collector({}, { ends: Date.now() + 365 * day }));
  await buy(agent).expect(400);
});
