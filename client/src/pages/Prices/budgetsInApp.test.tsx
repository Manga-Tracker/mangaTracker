// @vitest-environment jsdom
// The budget pages are the website's only: the Google Play app shows this same
// site, so its price home and All series leave the ways in out
import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import PriceSearch from "./PriceSearch";
import SeriesIndex from "./SeriesIndex";

const deal = {
  isbn13: "9780000000001",
  title: "Zz Deal, Vol. 1",
  coverUrl: null,
  priceCents: 500,
  avgCents: 1000,
  store: "eBay",
};
const ANSWERS: [string, unknown][] = [
  ["/highlights", { trending: [], deals: [], recent: [deal] }],
  [
    "/cheap-series",
    {
      series: [
        {
          name: "Zz Short",
          coverUrl: null,
          volumes: 2,
          totalCents: 2000,
          shippingExtra: false,
          checkedAt: "2026-12-15T20:00:00Z",
        },
      ],
    },
  ],
];
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const found = ANSWERS.find(([path]) => String(url).includes(path));
      return Promise.resolve(
        new Response(JSON.stringify(found?.[1] ?? { series: [] }), {
          status: found || String(url).includes("series") ? 200 : 404,
        }),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const open = (page: React.ReactNode) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", element: page }])}
    />,
  );
const row = () => screen.queryByRole("heading", { name: "Buy a whole series" });
const link = () =>
  screen.queryByRole("link", { name: /Complete manga series for your budget/ });

test("the website's price home has the row, the Play app's doesn't", async () => {
  open(<PriceSearch />);
  await screen.findByText("Prices just checked");
  expect(row()).toBeTruthy();
  cleanup();
  sessionStorage.setItem("inPlayApp", "yes");
  open(<PriceSearch />);
  await screen.findByText("Prices just checked");
  expect(row()).toBeNull();
});

test("the website's All series has the link, the Play app's doesn't", () => {
  open(<SeriesIndex />);
  expect(link()).toBeTruthy();
  cleanup();
  sessionStorage.setItem("inPlayApp", "yes");
  open(<SeriesIndex />);
  expect(screen.getByRole("link", { name: /Omnibus and deluxe/ })).toBeTruthy();
  expect(link()).toBeNull();
});
