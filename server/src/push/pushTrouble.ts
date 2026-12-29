// Alerts that didn't get through, for the owner's Health page: its error
// list, beside the server's own. Only what kind of trouble it was ("expo
// InvalidCredentials"), never a phone's token, a reader or an alert's words.
// Each kind is said once an hour, so a bad hour with many phones doesn't
// push every other error off the page
import { noteServerError } from "../owner/health.js";

const SAID_EVERY_MS = 60 * 60_000;
const said = new Map<string, number>();
export const forgetPushTrouble = () => said.clear();

// `where`: whose answer it was; `code`: a status or an error's own name
export function notePushTrouble(
  where: "expo" | "expo receipt" | "browser",
  code: string | number,
  now = Date.now(),
) {
  const what = `alert not delivered: ${code}`;
  const key = `${where} ${code}`;
  if (now - (said.get(key) ?? -Infinity) < SAID_EVERY_MS) return;
  said.set(key, now);
  console.error(`${where}: ${what}`);
  noteServerError("PUSH", where, new Error(what));
}
