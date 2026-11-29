// /api/app: how a phone app earns its pass (passes.ts)
//   POST /challenge   a one-time challenge, good for 5 minutes
//   POST /pass        its proof for that challenge, for an hour-long pass:
//     { platform: "android", challenge, token }        Play Integrity
//     { platform: "ios", challenge, keyId, attestation } a new phone's key
//     { platform: "ios", challenge, keyId, assertion }   a known key's
//     { platform: "dev" }   a simulator, on a local run only
//   GET  /key/:keyId  whether an iPhone's key is known (else it attests)
import { Router, type Request, type Response } from "express";
import { rateLimit } from "../middlewares/rateLimit.js";
import { sendError } from "../middlewares/errorHandler.js";
import { isProd } from "../config/config.js";
import { challengeOk, newChallenge, newPass } from "./passes.js";
import {
  decodeToken,
  playIntegrityOn,
  verdictProblem,
} from "./playIntegrity.js";
import { assert, attest, knownKey } from "./appAttest.js";

export const appPassRouter = Router();
// a pass lasts an hour: a phone asks a few times a day, a script more
const tries = rateLimit({ max: 30, windowMs: 60_000 });
appPassRouter.use(tries);

appPassRouter.post("/challenge", (_req: Request, res: Response) => {
  const challenge = newChallenge();
  if (!challenge) return sendError(res, 503, "App passes aren't on.");
  res.json({ challenge });
});

appPassRouter.get("/key/:keyId", async (req: Request, res: Response) => {
  res.json({ known: await knownKey(String(req.params.keyId)) });
});

const text = (value: unknown, most: number) =>
  typeof value === "string" && value.length > 0 && value.length <= most
    ? value
    : null;

appPassRouter.post("/pass", async (req: Request, res: Response) => {
  const platform = req.body?.platform;
  const refuse = () => sendError(res, 403, "That didn't prove the app.");
  // a simulator or emulator can't prove itself: on a local run only
  if (platform === "dev") {
    if (isProd) return refuse();
    return res.json({ pass: newPass("dev") });
  }
  const challenge = text(req.body?.challenge, 300);
  if (!challenge || !challengeOk(challenge)) return refuse();

  if (platform === "android") {
    const token = text(req.body?.token, 20_000);
    if (!token || !playIntegrityOn()) return refuse();
    try {
      const problem = verdictProblem(await decodeToken(token), challenge);
      if (problem) return refuse();
    } catch (e) {
      console.error("Play Integrity decode failed:", (e as Error).message);
      return sendError(res, 503, "Couldn't check the app just now.");
    }
    return res.json({ pass: newPass("android") });
  }

  if (platform === "ios") {
    const keyId = text(req.body?.keyId, 100);
    const attestation = text(req.body?.attestation, 20_000);
    const assertion = text(req.body?.assertion, 5_000);
    if (!keyId || (!attestation && !assertion)) return refuse();
    const proven = attestation
      ? await attest(keyId, attestation, challenge)
      : await assert(keyId, assertion!, challenge);
    if (!proven) return refuse();
    return res.json({ pass: newPass("ios") });
  }
  return refuse();
});
