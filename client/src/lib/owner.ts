// The owner area's own server routes (server src/owner/): who you are in
// it, its log, and who helps run the site. A change always carries a reason,
// which goes in the log. One the server wants a recent sign-in for comes
// back as SignInAgain, for the page to offer
import { apiFetch, getJson, HttpError } from "./api";

export type OwnerRole = "owner" | "moderator" | "viewer";
export type OwnerMe = {
  name: string;
  role: OwnerRole;
  // until when the sign-in counts as recent (ISO); null if it doesn't now
  freshUntil: string | null;
};
export type LogLine = {
  id: string;
  at: string;
  actor: string;
  action: string;
  targetUserId: number | null;
  targetName: string | null;
  target: string | null;
  reason: string;
  before: unknown;
  after: unknown;
  undoneAt: string | null;
  undoneBy: string | null;
  canUndo: boolean;
};
export type TeamMember = { id: number; name: string; role: OwnerRole };

const RANK: Record<OwnerRole, number> = { viewer: 1, moderator: 2, owner: 3 };
export const reaches = (role: OwnerRole | undefined, needed: OwnerRole) =>
  role !== undefined && RANK[role] >= RANK[needed];

// the server wants a sign-in in the last 30 minutes before this change
export class SignInAgain extends HttpError {}

export const getOwnerMe = (signal?: AbortSignal) =>
  getJson<OwnerMe>("/api/owner/me", signal);

export function getLog(
  { before, userId, q }: { before?: string; userId?: number; q?: string },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (before) params.set("before", before);
  if (userId) params.set("userId", String(userId));
  if (q) params.set("q", q);
  return getJson<{ lines: LogLine[]; more: boolean }>(
    `/api/owner/log?${params}`,
    signal,
  );
}

export const getTeam = (signal?: AbortSignal) =>
  getJson<{ team: TeamMember[] }>("/api/owner/team", signal);

// sends a change; throws SignInAgain or HttpError with the server's words
export async function ownerSend(
  path: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body: Record<string, unknown>,
) {
  const res = await apiFetch(path, { method, body });
  if (res.ok) return res.status === 204 ? null : res.json().catch(() => null);
  const data = (await res.json().catch(() => null)) as {
    error?: { msg: string }[];
    signInAgain?: boolean;
  } | null;
  const msg = data?.error?.[0]?.msg ?? "That didn't go through. Try again.";
  if (data?.signInAgain) throw new SignInAgain(msg, res.status);
  throw new HttpError(msg, res.status);
}

export const undoLogLine = (id: string, reason: string) =>
  ownerSend(`/api/owner/log/${id}/undo`, "POST", { reason });

export const setRole = (
  username: string,
  role: Exclude<OwnerRole, "owner"> | null,
  reason: string,
) => ownerSend("/api/owner/team", "PUT", { username, role, reason });

// a log line's action in words
const ACTIONS: Record<string, string> = {
  "user.role": "Changed a role",
};
export function actionName(action: string) {
  const undo = action.endsWith(".undo");
  const base = undo ? action.slice(0, -5) : action;
  const name = ACTIONS[base] ?? base;
  return undo ? `Undid: ${name.toLowerCase()}` : name;
}
