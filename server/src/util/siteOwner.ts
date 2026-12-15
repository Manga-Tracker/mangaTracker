// The site's owner: the account named in ADMIN_USERNAME, or the one that was
// when it changed its username (userQueries updateAccount keeps which name
// that was). Naming another account in ADMIN_USERNAME ends the old one's
// either way. No one else can take the old name: it's kept for the site
// (reservedNames.ts)
import config from "../config/config.js";

export const isSiteOwner = (account: {
  username: string;
  ownerAs: string | null;
}) =>
  Boolean(config.ADMIN_USERNAME) &&
  (account.username === config.ADMIN_USERNAME ||
    account.ownerAs === config.ADMIN_USERNAME);
