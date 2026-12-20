// @vitest-environment jsdom
// The price home's "Complete series for your budget" row
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import BudgetRow from "./BudgetRow";

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify(body), { status })),
    ),
  );
const open = () =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", element: <BudgetRow /> }])}
    />,
  );
const series = (name: string, totalCents: number) => ({
  name,
  coverUrl: null,
  volumes: 2,
  totalCents,
  shippingExtra: true,
  checkedAt: "2026-12-15T20:00:00Z",
});
const heading = () =>
  screen.queryByRole("heading", { name: "Complete series for your budget" });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("eight series up to $120, and each budget's page", async () => {
  const cheap = Array.from({ length: 10 }, (_, i) =>
    series(`Short ${i}`, 5000),
  );
  answer(200, { series: [series("Dear One", 19_000), ...cheap] });
  open();
  const cards = await screen.findAllByRole("link", { name: /\$\d+\.\d\d/ });
  expect(cards).toHaveLength(8);
  expect(cards[0]!.textContent).toContain("Short 0");
  const to = (name: RegExp) =>
    screen.getByRole("link", { name }).getAttribute("href");
  expect(to(/Under \$60\s*10 series/)).toBe("/complete-series-under-60");
  expect(to(/Under \$200\s*11 series/)).toBe("/complete-series-under-200");
  expect(to(/See all/)).toBe("/complete-series-under-120");
});

test.each([
  ["nothing under $120", 200, { series: [series("Dear One", 19_000)] }],
  ["no answer", 500, { error: ["no"] }],
])("%s: no row", async (_, status, body) => {
  answer(status, body);
  open();
  await waitFor(() => expect(heading()).toBeNull());
});
