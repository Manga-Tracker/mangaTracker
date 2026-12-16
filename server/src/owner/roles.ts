// Who may run the site, and how far (the owner area, src/owner/):
//   owner      ADMIN_USERNAME (util/siteOwner.ts): everything
//   moderator  reviews, reports and the catalog; never accounts or settings
//   viewer     sees the owner area, changes nothing
// Each change is checked on the server: a button the page hides is never
// the only thing in the way
import { isSiteOwner } from "../util/siteOwner.js";

export const ROLES = ["owner", "moderator", "viewer"] as const;
export type OwnerRole = (typeof ROLES)[number];
// the roles an account can be given; the owner is named in ADMIN_USERNAME
export const GIVEN_ROLES = ["moderator", "viewer"] as const;
export type GivenRole = (typeof GIVEN_ROLES)[number];

const RANK: Record<OwnerRole, number> = { viewer: 1, moderator: 2, owner: 3 };

export function roleOf(account: {
  username: string;
  ownerAs: string | null;
  role: string | null;
}): OwnerRole | null {
  if (isSiteOwner(account)) return "owner";
  return (GIVEN_ROLES as readonly string[]).includes(account.role ?? "")
    ? (account.role as GivenRole)
    : null;
}

// whether `role` reaches `needed`
export const reaches = (role: OwnerRole | null, needed: OwnerRole) =>
  role !== null && RANK[role] >= RANK[needed];
