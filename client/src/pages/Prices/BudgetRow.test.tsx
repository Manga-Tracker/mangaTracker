// @vitest-environment jsdom
// The price home's "Buy a whole series" row
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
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
  screen.queryByRole("heading", { name: "Buy a whole series" });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cards = () => screen.findAllByRole("link", { name: /\$\d+\.\d\d/ });
const seeAll = () => screen.getByRole("link", { name: /See all/ });

test("opens on $120; a budget pressed changes the covers and See all", async () => {
  const cheap = Array.from({ length: 10 }, (_, i) =>
    series(`Short ${i}`, i < 2 ? 5_000 : 11_000),
  );
  answer(200, { series: [series("Dear One", 19_000), ...cheap] });
  open();
  expect(await cards()).toHaveLength(8);
  const button = (name: string) => screen.getByRole("button", { name });
  expect(button("Under $120").getAttribute("aria-pressed")).toBe("true");
  expect(seeAll().textContent).toContain("See all 10");
  // the price is for the whole run, and says so
  expect((await cards())[0]!.textContent).toContain("Vols.1–2");

  fireEvent.click(button("Under $200"));
  expect((await cards())[0]!.textContent).toContain("Dear One");
  expect(seeAll().getAttribute("href")).toBe("/complete-series-under-200");
  fireEvent.click(button("Under $60"));
  expect(await cards()).toHaveLength(2);
  expect(seeAll().getAttribute("href")).toBe("/complete-series-under-60");
});

test("a budget with nothing in it isn't offered", async () => {
  answer(200, { series: [series("Dear One", 19_000)] });
  open();
  expect(await cards()).toHaveLength(1);
  expect(screen.getAllByRole("button")).toHaveLength(1);
});

test.each([
  ["an empty list", 200, { series: [] }],
  ["no answer", 500, { error: ["no"] }],
])("%s: no row", async (_, status, body) => {
  answer(status, body);
  open();
  await waitFor(() => expect(heading()).toBeNull());
});
