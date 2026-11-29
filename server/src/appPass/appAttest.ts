// The iPhone app's proof (passes.ts), with Apple App Attest. The first time
// on a phone, the app makes a key in its secure chip and Apple vouches for
// it (an attestation, for our challenge): checked against Apple's root, for
// our team and app, and its public key kept. After that, the app signs each
// challenge with that key (an assertion), and each signature's count must be
// higher than the last, so an old one can't be played again
import { verifyAssertion, verifyAttestation } from "node-app-attest";
import { prisma } from "../config/prisma.js";
import { isProd } from "../config/config.js";

// the app on the App Store (a release build's ID, app.config.js); a local
// run also takes a development build's own (".rn")
const BUNDLES = isProd
  ? ["xyz.mangatracker.app"]
  : ["xyz.mangatracker.app", "xyz.mangatracker.app.rn"];
// the Apple developer team (developer.apple.com, Membership)
const TEAM = "84JH94RQR3";

const MOST_KEY_ID = 100;

// The first proof from a phone: Apple's word on its new key. True when it
// checks out (the key is kept)
export async function attest(
  keyId: string,
  attestation: string,
  challenge: string,
) {
  if (!keyId || keyId.length > MOST_KEY_ID) return false;
  let publicKey: string | null = null;
  for (const bundleIdentifier of BUNDLES) {
    try {
      ({ publicKey } = verifyAttestation({
        attestation: Buffer.from(attestation, "base64"),
        challenge,
        keyId,
        bundleIdentifier,
        teamIdentifier: TEAM,
        // TestFlight and App Store builds are production; a build from
        // Xcode on a local run is development
        allowDevelopmentEnvironment: !isProd,
      }));
      break;
    } catch {
      // not this app's (or not good at all)
    }
  }
  if (!publicKey) return false;
  await prisma.appAttestKey.upsert({
    where: { keyId },
    create: { keyId, publicKey: String(publicKey), signCount: 0 },
    update: { publicKey: String(publicKey), signCount: 0, usedAt: new Date() },
  });
  return true;
}

// A later proof: the challenge signed with a key Apple vouched for. True
// when it checks out (its count is saved)
export async function assert(
  keyId: string,
  assertion: string,
  challenge: string,
) {
  if (!keyId || keyId.length > MOST_KEY_ID) return false;
  const key = await prisma.appAttestKey.findUnique({ where: { keyId } });
  if (!key) return false;
  let signCount: number | null = null;
  for (const bundleIdentifier of BUNDLES) {
    try {
      ({ signCount } = verifyAssertion({
        assertion: Buffer.from(assertion, "base64"),
        payload: challenge,
        publicKey: key.publicKey,
        bundleIdentifier,
        teamIdentifier: TEAM,
        signCount: key.signCount,
      }));
      break;
    } catch {
      // not this app's (or not good at all)
    }
  }
  if (signCount === null) return false;
  // the count only goes up: saved only if it's still the highest (two
  // signatures checked at once can't both pass on the same count)
  const saved = await prisma.appAttestKey.updateMany({
    where: { keyId, signCount: { lt: Number(signCount) } },
    data: { signCount: Number(signCount), usedAt: new Date() },
  });
  return saved.count === 1;
}

// whether this phone's key is known yet (else it attests first)
export const knownKey = async (keyId: string) =>
  Boolean(
    keyId &&
    keyId.length <= MOST_KEY_ID &&
    (await prisma.appAttestKey.findUnique({
      where: { keyId },
      select: { keyId: true },
    })),
  );
