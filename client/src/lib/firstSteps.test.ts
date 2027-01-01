// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useAuth } from "../store/auth";
import { useShelf } from "../store/shelf";
import { noteFirstStep, useFirstStep, useSearchSteps } from "./firstSteps";

const sent = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  sent.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init: RequestInit) => {
      sent(JSON.parse(init.body as string).step);
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
  // signed out: what the last person said is forgotten
  useAuth.setState({ isSignedIn: false });
  useAuth.setState({ isSignedIn: true });
  useShelf.setState({ manga: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a step is said once, signed in with an empty shelf", () => {
  noteFirstStep("add");
  noteFirstStep("add");
  expect(sent.mock.calls).toEqual([["add"]]);
});

test("nothing is said signed out, or with a series on the shelf", () => {
  useShelf.setState({ manga: [{ id: 1 }] as never });
  noteFirstStep("add");
  useAuth.setState({ isSignedIn: false });
  useShelf.setState({ manga: [] });
  noteFirstStep("add");
  expect(sent).not.toHaveBeenCalled();
});

test("found nothing is said only once they've stopped typing", () => {
  const { rerender } = renderHook(
    ({ found, query }) => useSearchSteps(true, found, query),
    { initialProps: { found: 0, query: "vaga" } },
  );
  vi.advanceTimersByTime(1500);
  rerender({ found: 3, query: "vagabond" });
  vi.advanceTimersByTime(5000);
  expect(sent.mock.calls).toEqual([["searched"]]);
  rerender({ found: 0, query: "vagabondd" });
  vi.advanceTimersByTime(2500);
  expect(sent.mock.calls).toEqual([["searched"], ["nothing"]]);
});

test("the next person to sign in on the same page says their own", () => {
  renderHook(() => useFirstStep("shelf"));
  act(() => useAuth.setState({ isSignedIn: false }));
  act(() => useAuth.setState({ isSignedIn: true }));
  expect(sent.mock.calls).toEqual([["shelf"], ["shelf"]]);
});
