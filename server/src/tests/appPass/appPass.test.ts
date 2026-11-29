// A phone app's pass (appPass/): signed challenges and passes that expire
// and can't be forged, and Google's verdict read strictly
import request from "supertest";
import express from "express";
import config from "../../config/config.js";
import {
  CHALLENGE_FOR_MS,
  PASS_FOR_MS,
  carriesAppPass,
  challengeOk,
  newChallenge,
  newPass,
  passOk,
} from "../../appPass/passes.js";
import {
  PACKAGE,
  verdictProblem,
  type IntegrityPayload,
} from "../../appPass/playIntegrity.js";
import { appPassRouter } from "../../appPass/appPassRoutes.js";

beforeEach(() => {
  Object.assign(config, { APP_PASS_SECRET: "a test secret, long enough" });
});

test("a challenge and a pass are good until they expire", () => {
  const now = Date.now();
  const challenge = newChallenge(now)!;
  expect(challengeOk(challenge, now)).toBe(true);
  expect(challengeOk(challenge, now + CHALLENGE_FOR_MS + 1)).toBe(false);
  const pass = newPass("android", now)!;
  expect(passOk(pass, now + PASS_FOR_MS - 1)).toBe(true);
  expect(passOk(pass, now + PASS_FOR_MS + 1)).toBe(false);
});

test("nothing forged counts: an edited pass, a challenge as a pass, junk", () => {
  const pass = newPass("ios")!;
  const [body, expires] = pass.split(".");
  // a later expiry, the signature kept
  expect(passOk(`${body}.${Number(expires) + 1e9}.${pass.split(".")[2]}`)).toBe(
    false,
  );
  // a challenge is signed for another use
  expect(passOk(newChallenge())).toBe(false);
  expect(passOk("ios.9999999999999.abc")).toBe(false);
  expect(passOk(undefined)).toBe(false);
  // another secret's
  Object.assign(config, { APP_PASS_SECRET: "another secret entirely" });
  expect(passOk(pass)).toBe(false);
});

test("without a secret there are no passes", () => {
  Object.assign(config, { APP_PASS_SECRET: undefined });
  expect(newChallenge()).toBeNull();
  expect(passOk("anything")).toBe(false);
});

test("a request's pass is read from X-App-Pass", () => {
  const pass = newPass("android")!;
  expect(carriesAppPass({ get: () => pass })).toBe(true);
  expect(carriesAppPass({ get: () => undefined })).toBe(false);
});

const good = (challenge: string, now: number): IntegrityPayload => ({
  requestDetails: {
    requestPackageName: PACKAGE,
    requestHash: challenge,
    timestampMillis: String(now - 1000),
  },
  appIntegrity: {
    appRecognitionVerdict: "PLAY_RECOGNIZED",
    packageName: PACKAGE,
  },
  accountDetails: { appLicensingVerdict: "LICENSED" },
  deviceIntegrity: {
    deviceRecognitionVerdict: ["MEETS_DEVICE_INTEGRITY"],
    recentDeviceActivity: { deviceActivityLevel: "LEVEL_1" },
  },
});

test("Google's verdict counts only when every part says so", () => {
  const now = Date.now();
  const c = "the-challenge";
  expect(verdictProblem(good(c, now), c, now)).toBeNull();
  const change = (edit: (p: IntegrityPayload) => void) => {
    const p = structuredClone(good(c, now));
    edit(p);
    return verdictProblem(p, c, now);
  };
  expect(change((p) => (p.requestDetails!.requestHash = "other"))).toBe(
    "another challenge",
  );
  expect(change((p) => (p.requestDetails!.requestPackageName = "x.y"))).toBe(
    "another app",
  );
  expect(
    change((p) => (p.requestDetails!.timestampMillis = String(now - 600_000))),
  ).toBe("too old");
  expect(
    change(
      (p) => (p.appIntegrity!.appRecognitionVerdict = "UNRECOGNIZED_VERSION"),
    ),
  ).toBe("not the Play app");
  expect(
    change((p) => (p.accountDetails!.appLicensingVerdict = "UNLICENSED")),
  ).toBe("not installed from Play");
  expect(
    change((p) => (p.deviceIntegrity!.deviceRecognitionVerdict = [])),
  ).toBe("not a real device");
  expect(
    change(
      (p) =>
        (p.deviceIntegrity!.recentDeviceActivity = {
          deviceActivityLevel: "LEVEL_4",
        }),
    ),
  ).toBe("asking too often");
});

const app = express();
app.use(express.json());
app.use("/api/app", appPassRouter);

test("a challenge is handed out, and a local run's simulator gets a pass", async () => {
  const challenge = await request(app).post("/api/app/challenge");
  expect(challengeOk(challenge.body.challenge)).toBe(true);
  const dev = await request(app)
    .post("/api/app/pass")
    .send({ platform: "dev" });
  expect(passOk(dev.body.pass)).toBe(true);
});

test("no proof, no pass", async () => {
  const { body } = await request(app).post("/api/app/challenge");
  for (const proof of [
    { platform: "android", challenge: body.challenge },
    { platform: "android", challenge: "made.up.challenge", token: "x" },
    { platform: "ios", challenge: body.challenge, keyId: "k" },
    { platform: "windows", challenge: body.challenge },
  ])
    expect((await request(app).post("/api/app/pass").send(proof)).status).toBe(
      403,
    );
});
