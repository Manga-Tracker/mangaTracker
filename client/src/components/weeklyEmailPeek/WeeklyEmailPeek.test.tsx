// @vitest-environment jsdom
// "Your weekly email is on!" is said once a device, however it goes away;
// the question about one that's off waits for an answer
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Account } from "../../lib/account";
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

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// a visit to the shelf, left alone until any note has gone
const visit = (words: RegExp) => {
  render(<WeeklyEmailPeek blocked={false} />);
  act(() => void vi.advanceTimersByTime(3_000));
  const shown = screen.queryByText(words) !== null;
  act(() => void vi.advanceTimersByTime(30_000));
  cleanup();
  return shown;
};

test("told it's on once, though it was left alone", () => {
  useAccount.setState({ account: account(true) });
  expect(visit(/weekly email is on/)).toBe(true);
  expect(visit(/weekly email is on/)).toBe(false);
});

test("switched on by themselves in Settings: not told", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(account(true)))),
  );
  await useAccount.getState().weeklyEmail(true);
  expect(useAccount.getState().account?.weeklyEmail).toBe(true);
  expect(visit(/weekly email is on/)).toBe(false);
});

test("off: asked again another visit when it was left alone", () => {
  useAccount.setState({ account: account(false) });
  expect(visit(/Want a weekly email/)).toBe(true);
  expect(visit(/Want a weekly email/)).toBe(true);
});
