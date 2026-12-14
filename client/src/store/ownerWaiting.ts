// What waits for the owner's decision. Here so the menu, the owner area's
// tabs and its first page always say the same number, and a decision made on
// one changes them all
import { create } from "zustand";
import { HttpError } from "../lib/api";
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
