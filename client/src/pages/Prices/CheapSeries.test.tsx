// @vitest-environment jsdom
// "Complete series under $60": the list, and what's said when there's none
import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import CheapSeries from "./CheapSeries";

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
      router={createMemoryRouter([{ path: "/", element: <CheapSeries /> }])}
    />,
  );
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("each series with its total, its volumes and its day, to its page", async () => {
  answer(200, {
    series: [
      {
        name: "A Silent Voice",
        coverUrl: null,
        volumes: 7,
        totalCents: 5768,
        shippingExtra: true,
        checkedAt: "2026-11-26T20:00:00Z",
      },
      {
        name: "Imperfect Girl",
        coverUrl: null,
        volumes: 3,
        totalCents: 4114,
        shippingExtra: false,
        checkedAt: "2026-12-15T20:00:00Z",
      },
    ],
  });
  open();
  const [first, second] = await screen.findAllByRole("link", {
    name: /checked/,
  });
  expect(first!.getAttribute("href")).toBe("/prices/series/a-silent-voice");
  expect(first!.textContent).toContain("$57.68+ shipping");
  expect(first!.textContent).toContain("7 volumes, checked Nov 26");
  expect(second!.textContent).not.toContain("shipping");
  expect(screen.getByText(/Amazon's prices aren't counted/)).toBeTruthy();
});

test("none, or a failure, is said", async () => {
  answer(200, { series: [] });
  open();
  expect(
    await screen.findByText("No series under $60 right now."),
  ).toBeTruthy();
  cleanup();
  answer(500, { error: ["no"] });
  open();
  expect(await screen.findByText("The list didn't load.")).toBeTruthy();
});
