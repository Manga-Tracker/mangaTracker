// @vitest-environment jsdom
// "Complete series under $60" and the other budgets: the list, the budgets,
// and what's said when there's none
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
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
const open = (budget = 60) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "*", element: <CheapSeries /> }], {
        initialEntries: [`/complete-series-under-${budget}`],
      })}
    />,
  );
const series = (name: string, totalCents: number) => ({
  name,
  coverUrl: null,
  volumes: 2,
  totalCents,
  shippingExtra: false,
  checkedAt: "2026-12-15T20:00:00Z",
});
const names = () =>
  screen
    .queryAllByRole("link", { name: /checked/ })
    .map((a) => a.getAttribute("href")!.split("/").pop());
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

test("a budget pressed changes the list, with everything cheaper in it", async () => {
  answer(200, {
    series: [
      series("Dear", 19999),
      series("Known", 10001),
      series("Edge", 6000),
      series("Over", 6001),
    ],
  });
  open();
  const budgets = within(screen.getByRole("navigation", { name: /budget/ }));
  await screen.findByRole("link", { name: /Edge/ });
  expect(names()).toEqual(["edge"]);
  expect(budgets.getAllByRole("link").map((a) => a.textContent)).toEqual([
    "Under $601 series",
    "Under $1203 series",
    "Under $2004 series",
  ]);
  fireEvent.click(budgets.getByRole("link", { name: /\$120/ }));
  expect(
    await screen.findByRole("heading", {
      name: "Complete manga series under $120",
    }),
  ).toBeTruthy();
  expect(names()).toEqual(["known", "edge", "over"]);
  // asked for once, for every budget
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole("link", { name: "See 1 more under $200" }),
  ).toBeTruthy();
});

test("a budget with nothing points to the next that has something", async () => {
  answer(200, { series: [series("Known", 11000)] });
  open();
  expect(
    await screen.findByText("No series under $60 right now."),
  ).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "See 1 under $120" }).getAttribute("href"),
  ).toBe("/complete-series-under-120");
});
