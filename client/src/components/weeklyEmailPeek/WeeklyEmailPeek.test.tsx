// @vitest-environment jsdom
// "Your weekly email is on!" is said once an account, however it goes away;
// the question about one that's off waits for an answer
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Account } from "../../lib/account";
import { syncPrefs } from "../../lib/prefs";
import { markTold } from "../../lib/weeklyTold";
import { useAccount } from "../../store/account";
import WeeklyEmailPeek from "./WeeklyEmailPeek";

vi.mock("../../lib/notes", () => ({
  noteFree: () => true,
  claimNote: () => {},
}));

const account = (weeklyEmail: boolean) =>
  ({
    username: "amy",
    google: true,
    recoveryEmail: "amy@example.com",
    emailConfirmed: true,
    weeklyEmail,
  }) as unknown as Account;

// the account's own settings, as the server keeps them
let prefs: Record<string, string>;
beforeEach(() => {
  localStorage.clear();
  prefs = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.includes("/api/prefs"))
        return new Response(JSON.stringify(account(true)));
      if (init?.method === "PUT")
        Object.assign(prefs, JSON.parse(init.body as string));
      return new Response(JSON.stringify(prefs));
    }),
  );
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// a visit to the shelf, left alone until any note has gone
const visit = async (words: RegExp) => {
  render(<WeeklyEmailPeek blocked={false} />);
  await act(() => vi.advanceTimersByTimeAsync(3_000));
  const shown = screen.queryByText(words) !== null;
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  cleanup();
  return shown;
};

test("told it's on once, though it was left alone", async () => {
  useAccount.setState({ account: account(true) });
  expect(await visit(/weekly email is on/)).toBe(true);
  expect(await visit(/weekly email is on/)).toBe(false);
});

test("switched on by themselves in Settings: not told", async () => {
  await useAccount.getState().weeklyEmail(true);
  expect(useAccount.getState().account?.weeklyEmail).toBe(true);
  expect(await visit(/weekly email is on/)).toBe(false);
});

test("off: asked again another visit when it was left alone", async () => {
  useAccount.setState({ account: account(false) });
  expect(await visit(/Want a weekly email/)).toBe(true);
  expect(await visit(/Want a weekly email/)).toBe(true);
});

test("told on one device: another one doesn't say it", async () => {
  useAccount.setState({ account: account(true) });
  expect(await visit(/weekly email is on/)).toBe(true);
  expect(prefs).toEqual({ weeklyTold: "yes" });
  localStorage.clear();
  expect(await visit(/weekly email is on/)).toBe(false);
});

test("told here before the account kept it: the account learns it", async () => {
  localStorage.setItem("weeklyEmailTold", "yes");
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  await syncPrefs();
  expect(prefs.weeklyTold).toBe("yes");
});

test("the server doesn't answer: nothing is said", async () => {
  useAccount.setState({ account: account(true) });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  expect(await visit(/weekly email is on/)).toBe(false);
});

test("the account can't keep it: not said, and another visit tries again", async () => {
  useAccount.setState({ account: account(true) });
  const server = fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? new Response("{}", { status: 500 })
        : server(url, init),
    ),
  );
  expect(await visit(/weekly email is on/)).toBe(false);
  vi.stubGlobal("fetch", server);
  expect(await visit(/weekly email is on/)).toBe(true);
});

test("offline, an old copy of the settings proves nothing: not said", async () => {
  useAccount.setState({ account: account(true) });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { headers: { "x-saved-at": "1" } })),
  );
  expect(await visit(/weekly email is on/)).toBe(false);
});

test("a switch in the tour leaves no mark for whoever signs up next", () => {
  sessionStorage.setItem("demoTour", "on");
  markTold();
  sessionStorage.clear();
  expect(localStorage.getItem("weeklyEmailTold")).toBeNull();
});
