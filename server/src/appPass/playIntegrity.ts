// The Android app's proof (passes.ts): a Google Play Integrity token, asked
// for our challenge on the phone. Google decodes it for us (the service
// account in PLAY_INTEGRITY_KEY or _FILE), and it must say: our app, from
// Play, unmodified, on a real device, for this very challenge, and lately
// not asking unusually often
import { GoogleAuth } from "google-auth-library";
import config, { isProd } from "../config/config.js";

// the app on Play (a release build's package, app.config.js); a local run
// also takes a development build's own (".rn")
export const PACKAGE = "xyz.mangatracker.app";
export const PACKAGES = isProd ? [PACKAGE] : [PACKAGE, `${PACKAGE}.rn`];

// what Google's decode answers, the parts we read
export type IntegrityPayload = {
  requestDetails?: {
    requestPackageName?: string;
    requestHash?: string;
    timestampMillis?: string;
  };
  appIntegrity?: { appRecognitionVerdict?: string; packageName?: string };
  accountDetails?: { appLicensingVerdict?: string };
  deviceIntegrity?: {
    deviceRecognitionVerdict?: string[];
    recentDeviceActivity?: { deviceActivityLevel?: string };
  };
};

// a token is only good this long after it was made
const FRESH_FOR_MS = 5 * 60 * 1000;

// Why a verdict doesn't count, or null when it does
export function verdictProblem(
  payload: IntegrityPayload,
  challenge: string,
  now = Date.now(),
) {
  const request = payload.requestDetails ?? {};
  const app = request.requestPackageName ?? "";
  if (!PACKAGES.includes(app)) return "another app";
  if (request.requestHash !== challenge) return "another challenge";
  const made = Number(request.timestampMillis);
  if (!(made > now - FRESH_FOR_MS && made <= now + 60_000)) return "too old";
  if (payload.appIntegrity?.appRecognitionVerdict !== "PLAY_RECOGNIZED")
    return "not the Play app";
  if (payload.appIntegrity?.packageName !== app) return "another app";
  if (payload.accountDetails?.appLicensingVerdict !== "LICENSED")
    return "not installed from Play";
  if (
    !payload.deviceIntegrity?.deviceRecognitionVerdict?.includes(
      "MEETS_DEVICE_INTEGRITY",
    )
  )
    return "not a real device";
  // the busiest level: one device asking far more than any reader would
  if (
    payload.deviceIntegrity?.recentDeviceActivity?.deviceActivityLevel ===
    "LEVEL_4"
  )
    return "asking too often";
  return null;
}

let auth: GoogleAuth | null = null;
function googleAuth() {
  if (auth) return auth;
  const scopes = ["https://www.googleapis.com/auth/playintegrity"];
  if (config.PLAY_INTEGRITY_KEY)
    auth = new GoogleAuth({
      credentials: JSON.parse(config.PLAY_INTEGRITY_KEY),
      scopes,
    });
  else if (config.PLAY_INTEGRITY_KEY_FILE)
    auth = new GoogleAuth({ keyFile: config.PLAY_INTEGRITY_KEY_FILE, scopes });
  return auth;
}

export const playIntegrityOn = () =>
  Boolean(config.PLAY_INTEGRITY_KEY || config.PLAY_INTEGRITY_KEY_FILE);

// Google's reading of the token; throws when Google can't be asked
export async function decodeToken(token: string) {
  const client = await googleAuth()!.getClient();
  const res = await client.request<{ tokenPayloadExternal?: IntegrityPayload }>(
    {
      // (Google decodes tokens of the app it's asked about)
      url: `https://playintegrity.googleapis.com/v1/${PACKAGE}:decodeIntegrityToken`,
      method: "POST",
      data: { integrity_token: token },
      timeout: 8000,
    },
  );
  return res.data.tokenPayloadExternal ?? {};
}
