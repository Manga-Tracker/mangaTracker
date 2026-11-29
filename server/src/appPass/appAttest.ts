// The iPhone app's proof (passes.ts), with Apple App Attest. The first time
// on a phone, the app makes a key in its secure chip and Apple vouches for
// it (an attestation, for our challenge): checked against Apple's root, for
// our team and app, and its public key kept. After that, the app signs each
// challenge with that key (an assertion), and each signature's count must be
// higher than the last, so an old one can't be played again
import { verifyAssertion, verifyAttestation } from "node-app-attest";
import { prisma } from "../config/prisma.js";
import { isProd } from "../config/config.js";

const BUNDLE = "xyz.mangatracker.app.rn";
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
  let publicKey: string;
  try {
    ({ publicKey } = verifyAttestation({
      attestation: Buffer.from(attestation, "base64"),
      challenge,
      keyId,
      bundleIdentifier: BUNDLE,
      teamIdentifier: TEAM,
      // TestFlight and App Store builds are production; a build from
      // Xcode on a local run is development
      allowDevelopmentEnvironment: !isProd,
    }));
  } catch {
    return false;
  }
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
  let signCount: number;
  try {
    ({ signCount } = verifyAssertion({
      assertion: Buffer.from(assertion, "base64"),
      payload: challenge,
      publicKey: key.publicKey,
      bundleIdentifier: BUNDLE,
      teamIdentifier: TEAM,
      signCount: key.signCount,
    }));
  } catch {
    return false;
  }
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
