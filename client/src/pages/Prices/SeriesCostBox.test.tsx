// @vitest-environment jsdom
// A series' cost box: the whole run can be bought from it, and someone new is
// taken to the add form with this series in it, not back here with nothing
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import SeriesCostBox from "./SeriesCostBox";

const books = [1, 2, 3].map((n) => ({
  isbn13: `978000000000${n}`,
  label: `Vol. ${n}`,
  title: `Zz Run, Vol. ${n}`,
}));
const COPIES = {
  "9780000000001": {
    cents: 1124,
    store: "Books-A-Million",
    inStock: true,
    url: "https://www.example.com/one",
    affiliate: true,
  },
  "9780000000002": {
    cents: 1371,
    shippingCents: 400,
    store: "eBay",
    inStock: true,
    url: "https://www.example.com/two",
    affiliate: false,
  },
};
const server = vi.fn<typeof fetch>();
const open = (isSignedIn: boolean) => {
  vi.stubGlobal("fetch", server);
  return render(
    <RouterProvider
      router={createMemoryRouter([
        {
          path: "/",
          element: (
            <SeriesCostBox
              cost={null}
              newTotal={{ cents: 3000, exact: true }}
              title="Collect all 3"
              used={null}
              isSignedIn={isSignedIn}
              comingSoon={false}
              books={books}
              addPath="/add?title=Zz+Run"
            />
          ),
        },
      ])}
    />,
  );
};
afterEach(() => {
  cleanup();
  server.mockReset();
  vi.unstubAllGlobals();
});
const press = () =>
  fireEvent.click(screen.getByRole("button", { name: "Where to buy them" }));

test("every volume's store, asked for once it's opened", async () => {
  server.mockResolvedValue(new Response(JSON.stringify(COPIES)));
  open(true);
  expect(server).not.toHaveBeenCalled();
  press();
  const first = await screen.findByRole("link", {
    name: /^Vol\. 1: \$11\.24 at Books-A-Million\./,
  });
  expect(first.getAttribute("href")).toBe("https://www.example.com/one");
  // a link that pays us says so, to search engines and to the reader
  expect(first.getAttribute("rel")).toContain("sponsored");
  expect(screen.getByText(/affiliate links/)).toBeTruthy();
  const second = screen.getByRole("link", { name: /Vol\. 2.*with shipping/ });
  expect(second.getAttribute("rel")).not.toContain("sponsored");
  expect(screen.getByText(/Shipping may be extra/)).toBeTruthy();
  // no price: its own page looks one up
  const none = screen.getByRole("link", { name: "Check the price of Vol. 3" });
  expect(none.getAttribute("href")).toMatch(/^\/prices\/9780000000003/);
  // shut and opened again: not asked twice
  fireEvent.click(screen.getByRole("button", { name: "Hide stores" }));
  press();
  expect(server).toHaveBeenCalledTimes(1);
});

test("a failure is said, and opening it again asks again", async () => {
  server.mockResolvedValueOnce(new Response("{}", { status: 500 }));
  open(true);
  press();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "didn't load",
  );
  server.mockResolvedValueOnce(new Response(JSON.stringify(COPIES)));
  fireEvent.click(screen.getByRole("button", { name: "Hide stores" }));
  press();
  expect(await screen.findByText(/Shipping may be extra/)).toBeTruthy();
});

test("signed out: sign-up, then the add form with the series in it", () => {
  open(false);
  const link = screen.getByRole("link", { name: "Track what you own" });
  const to = new URL(link.getAttribute("href")!, "http://site.test");
  expect(to.pathname).toBe("/signup");
  expect(to.searchParams.get("next")).toBe("/add?title=Zz+Run");
  cleanup();
  open(true);
  expect(screen.queryByText("Track what you own")).toBeNull();
});
