// A new Google or Apple account in Europe or Canada is asked before any
// weekly email; elsewhere, and accounts already made, are left as they are
// (src/digest/emailConsent.ts, via models/userQueries.ts updatePrefs)
import userQueries from "../../models/userQueries.js";
import { needsYesFirst } from "../../digest/emailConsent.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const DAY = 24 * 60 * 60 * 1000;
beforeEach(emptyDb);
afterAll(closeDb);

const google = (name: string) =>
  userQueries.addGoogleUser({
    googleId: `g-${name}`,
    name,
    email: `${name}@example.com`,
  });
const weekly = async (id: number) =>
  (await prisma.user.findUniqueOrThrow({ where: { id } })).weeklyEmail;

test("which places need a yes first", () => {
  expect(needsYesFirst({ timeZone: "Europe/Berlin" })).toBe(true);
  expect(needsYesFirst({ timeZone: "Europe/London" })).toBe(true);
  expect(needsYesFirst({ timeZone: "America/Toronto" })).toBe(true);
  expect(needsYesFirst({ country: "ca" })).toBe(true);
  // EU lands whose zones aren't "Europe/..."
  expect(needsYesFirst({ timeZone: "Asia/Nicosia" })).toBe(true);
  expect(needsYesFirst({ timeZone: "Indian/Reunion" })).toBe(true);
  expect(needsYesFirst({ timeZone: "America/Martinique" })).toBe(true);
  expect(needsYesFirst({ timeZone: "America/New_York" })).toBe(false);
  // Japan, South Korea, Australia: a yes first as well
  expect(needsYesFirst({ timeZone: "Asia/Tokyo" })).toBe(true);
  expect(needsYesFirst({ timeZone: "Asia/Seoul" })).toBe(true);
  expect(needsYesFirst({ timeZone: "Australia/Sydney" })).toBe(true);
  expect(needsYesFirst({ timeZone: "Asia/Singapore" })).toBe(false);
  expect(needsYesFirst({})).toBe(false);
});

test("a new Google account starts off, and in Europe stays off (asked)", async () => {
  const id = await google("berliner");
  // nothing known yet: nothing sent
  expect(await weekly(id)).toBe(false);
  await userQueries.updatePrefs(id, { timeZone: "Europe/Berlin" });
  expect(await weekly(id)).toBe(false);
});

test("a new Google account in the US: on once its place is known", async () => {
  const id = await google("newyorker");
  expect(await weekly(id)).toBe(false);
  await userQueries.updatePrefs(id, { timeZone: "America/New_York" });
  expect(await weekly(id)).toBe(true);
});

test("an account already made is left as it is", async () => {
  const id = await google("oldtimer");
  await prisma.user.update({
    where: { id },
    data: { createdAt: new Date(Date.now() - 10 * DAY), weeklyEmail: true },
  });
  await userQueries.updatePrefs(id, { timeZone: "Europe/Paris" });
  expect(await weekly(id)).toBe(true);
  // nor switched on, off for long enough
  const other = await google("oldquiet");
  await prisma.user.update({
    where: { id: other },
    data: { createdAt: new Date(Date.now() - 10 * DAY) },
  });
  await userQueries.updatePrefs(other, { timeZone: "America/Chicago" });
  expect(await weekly(other)).toBe(false);
});

test("only the first place learned: a yes given later isn't undone", async () => {
  const id = await google("traveller");
  await userQueries.updatePrefs(id, { timeZone: "Europe/Rome" });
  expect(await weekly(id)).toBe(false);
  // they said yes on the site
  await userQueries.setWeeklyEmail(id, true);
  await userQueries.updatePrefs(id, { timeZone: "Europe/Madrid" });
  expect(await weekly(id)).toBe(true);
});

test("a password sign-up is never switched: it confirmed by the mailed link", async () => {
  const id = (await userQueries.addUser(
    "pwreader",
    "a long password",
    "pw@example.com",
  ))!;
  const was = await weekly(id);
  await userQueries.updatePrefs(id, { timeZone: "Europe/Berlin" });
  expect(await weekly(id)).toBe(was);
});

test("the account says how it was made", async () => {
  const id = await userQueries.addAppleUser({
    appleId: "a-1",
    name: "Apple",
    email: "apple@example.com",
  });
  const account = await userQueries.getAccount(id);
  expect(account).toMatchObject({ apple: true, google: false });
});

test("a zone that says nothing (UTC, from a privacy browser) isn't a place", async () => {
  const id = await google("privacyfan");
  await userQueries.updatePrefs(id, { timeZone: "UTC" });
  expect(await weekly(id)).toBe(false);
  // still waiting: the site doesn't ask meanwhile
  expect((await userQueries.getAccount(id))?.weeklyWaitsForPlace).toBe(true);
  // a real place later still counts as the first
  await userQueries.updatePrefs(id, { timeZone: "America/Chicago" });
  expect(await weekly(id)).toBe(true);
  expect((await userQueries.getAccount(id))?.weeklyWaitsForPlace).toBe(
    undefined,
  );
});

test("in Europe, once known: no longer waiting, so the site asks", async () => {
  const id = await google("parisian");
  expect((await userQueries.getAccount(id))?.weeklyWaitsForPlace).toBe(true);
  await userQueries.updatePrefs(id, { timeZone: "Europe/Paris" });
  const account = await userQueries.getAccount(id);
  expect(account?.weeklyEmail).toBe(false);
  expect(account?.weeklyWaitsForPlace).toBe(undefined);
});

test("an off they chose themselves stays off when their place is learned", async () => {
  const id = await google("chooser");
  // a privacy browser: no place yet; they switch it on, then off
  await userQueries.updatePrefs(id, { timeZone: "UTC" });
  await userQueries.setWeeklyEmail(id, true);
  await userQueries.setWeeklyEmail(id, false);
  // their phone, later: a real place
  await userQueries.updatePrefs(id, { timeZone: "America/Chicago" });
  expect(await weekly(id)).toBe(false);
});

test("decided once: a later place (another browser, a trip) changes nothing", async () => {
  const id = await google("traveller2");
  await userQueries.updatePrefs(id, { timeZone: "Europe/Berlin" });
  expect(await weekly(id)).toBe(false);
  // a privacy browser, then home in the US: still the first decision
  await userQueries.updatePrefs(id, { timeZone: "UTC" });
  await userQueries.updatePrefs(id, { timeZone: "America/New_York" });
  expect(await weekly(id)).toBe(false);
});

test("stopped for them (a bounce, a spam report): never switched back on", async () => {
  const id = await google("bounced");
  await prisma.digestItem.create({
    data: { userId: id, item: "stopped:weekly", sentAt: new Date() },
  });
  await userQueries.updatePrefs(id, { timeZone: "America/Denver" });
  expect(await weekly(id)).toBe(false);
});
