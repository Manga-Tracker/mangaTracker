// The signed-in account's details. Here so the header's picture and the settings
// page always agree.
import { create } from "zustand";
import { markTold } from "../lib/weeklyTold";
import {
  getAccount,
  linkGoogle,
  saveAccount,
  setFirstPassword,
  setWeeklyEmail,
  type Account,
} from "../lib/account";

type AccountState = {
  account: Account | null;
  loadFailed: boolean;
  load: () => Promise<void>;
  // throws with what was wrong, in words for the page
  save: (patch: Parameters<typeof saveAccount>[0]) => Promise<void>;
  // the weekly email's switch; throws the same way
  weeklyEmail: (on: boolean) => Promise<void>;
  // the weekly email with no address saved yet: saving the first address
  // switches it on and mails the confirm link. Throws the same way
  startWeeklyEmail: (email: string) => Promise<void>;
  // signing in with Google too, and a Google account's first password;
  // both throw the same way
  linkGoogle: (credential: string) => Promise<void>;
  firstPassword: (password: string) => Promise<void>;
  clear: () => void;
};

// moved on by clear: an answer still on its way as they sign out never
// lands for whoever signs in next
let generation = 0;

export const useAccount = create<AccountState>()((set) => ({
  account: null,
  loadFailed: false,
  load: async () => {
    const asked = generation;
    try {
      const account = await getAccount();
      if (asked === generation) set({ account, loadFailed: false });
    } catch {
      if (asked === generation) set({ loadFailed: true });
    }
  },
  save: async (patch) => {
    set({ account: await saveAccount(patch) });
  },
  weeklyEmail: async (on) => {
    set({ account: await setWeeklyEmail(on) });
    // they switched it themselves: never told it's on as news
    markTold();
  },
  // an account's first address switches the weekly email on and mails its
  // confirm link by itself (server models/userQueries.ts updateAccount), so
  // saving it is the whole of it: a second "on" would mail the link twice
  startWeeklyEmail: async (email) => {
    set({ account: await saveAccount({ recoveryEmail: email }) });
    markTold();
  },
  linkGoogle: async (credential) => {
    set({ account: await linkGoogle(credential) });
  },
  firstPassword: async (password) => {
    set({ account: await setFirstPassword(password) });
  },
  clear: () => {
    generation += 1;
    set({ account: null, loadFailed: false });
  },
}));
