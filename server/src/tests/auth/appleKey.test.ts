// The Sign in with Apple key as it may be pasted into Railway
// (auth/appleRevoke.ts keyPem): each way, a key the library takes
import { generateKeyPairSync } from "node:crypto";
import { importPKCS8 } from "jose";
import { keyPem } from "../../auth/appleRevoke.js";

const pem = generateKeyPairSync("ec", { namedCurve: "P-256" })
  .privateKey.export({ type: "pkcs8", format: "pem" })
  .toString();
const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").trim();

test.each([
  ["the .p8 file as it is", pem],
  ["only the lines between BEGIN and END", body],
  ["those lines run together", body.replace(/\s+/g, "")],
  ["its line breaks written as \\n", pem.replace(/\n/g, "\\n")],
  ["in quotes", `"${pem.trim()}"`],
])("%s", async (_, pasted) => {
  await expect(importPKCS8(keyPem(pasted), "ES256")).resolves.toBeDefined();
});
