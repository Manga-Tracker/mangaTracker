// What waits for the owner's decision. Here so the menu, the owner area's
// tabs and its first page always say the same number, and a decision made on
// one changes them all
import { create } from "zustand";
import { HttpError } from "../lib/api";
import { getOwnerMe, type OwnerMe } from "../lib/owner";
import { getWaiting, type Waiting } from "../lib/stats";

type WaitingState = {
  waiting: Waiting | null;
  total: number;
  // "refused": not the owner (the server says there's nothing here)
  problem: "refused" | "failed" | null;
  load: () => Promise<void>;
};

export const useWaiting = create<WaitingState>()((set) => ({
  waiting: null,
  total: 0,
  problem: null,
  load: async () => {
    try {
      const waiting = await getWaiting();
      const total = waiting.reviews + waiting.fixes + waiting.books;
      set({ waiting, total, problem: null });
    } catch (e) {
      const refused = e instanceof HttpError && e.status === 404;
      // nothing of the owner's is kept once the server says it isn't them
      if (refused) set({ waiting: null, total: 0, problem: "refused" });
      else set({ problem: "failed" });
    }
  },
}));

// Who you are in the owner area (server src/owner/roles.ts): the owner, a
// moderator or a viewer. Asked once a visit to the area; the tabs and
// buttons follow it, the server checks it again on every change
type MeState = {
  me: OwnerMe | null;
  // "refused": no role (the server says there's nothing here)
  problem: "refused" | "failed" | null;
  load: () => Promise<void>;
};

export const useOwnerMe = create<MeState>()((set) => ({
  me: null,
  problem: null,
  load: async () => {
    try {
      set({ me: await getOwnerMe(), problem: null });
    } catch (e) {
      const refused = e instanceof HttpError && e.status === 404;
      if (refused) set({ me: null, problem: "refused" });
      else set({ problem: "failed" });
    }
  },
}));
