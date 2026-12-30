// @vitest-environment jsdom
// A series' cost box: the whole run can be bought from it, and someone new is
// taken to the add form with this series in it, not back here with nothing
import { seriesCost } from "../../lib/finishCost";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { getCopies } from "../../lib/copies";
import { SEE_STORES } from "../../lib/seeStores";
import SeriesCostBox from "./SeriesCostBox";
import {
  booksToGet,
  editionUsed,
  editionWay,
  pricedNow,
  type Checked,
} from "./seriesPageRules";

const books = [1, 2, 3].map((n) => ({
  isbn13: `978000000000${n}`,
  label: `Vol. ${n}`,
  corner: String(n),
  coverUrl: null,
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
// (the person check loads Cloudflare's script, which no test has)
vi.mock("../../lib/turnstile", () => ({ humanQuery: async () => "" }));
const server = vi.fn<typeof fetch>();
// the saved lists asked for, the checks under them aside
const listsAsked = () =>
  server.mock.calls.filter(([url]) => !String(url).includes("/copies/check"))
    .length;
const open = (
  isSignedIn: boolean,
  used: { estimateCents: number; complete: boolean } | null = null,
  state: object | null = null,
) => {
  vi.stubGlobal("fetch", server);
  return render(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path: "/",
            element: (
              <SeriesCostBox
                cost={null}
                newTotal={{ cents: 3000, exact: true }}
                title="Collect all 3"
                used={used}
                isSignedIn={isSignedIn}
                comingSoon={false}
                books={books}
                addPath="/add?title=Zz+Run"
              />
            ),
          },
        ],
        { initialEntries: [{ pathname: "/", state }] },
      )}
    />,
  );
};
afterEach(() => {
  cleanup();
  server.mockReset();
  vi.unstubAllGlobals();
});
const press = () =>
  fireEvent.click(screen.getByRole("button", { name: "See stores" }));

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
  expect(screen.getByText("Includes paid links")).toBeTruthy();
  const second = screen.getByRole("link", { name: /^Vol\. 2/ });
  expect(second.getAttribute("rel")).not.toContain("sponsored");
  // each store says how many are cheapest there, and what they come to
  const sum = (store: string) =>
    screen.getByRole("region", { name: store }).querySelector("p")!.textContent;
  expect(sum("Books-A-Million")).toBe("$11.24 + shipping");
  expect(sum("eBay")).toBe("$13.71 shipping included");
  // no price: its own page looks one up
  const none = screen.getByRole("link", { name: "Check the price of Vol. 3" });
  expect(none.getAttribute("href")).toMatch(/^\/prices\/9780000000003/);
  // shut and opened again: not asked twice
  fireEvent.click(screen.getByRole("button", { name: "Hide stores" }));
  press();
  expect(listsAsked()).toBe(1);
});

test("a failure is said, with another try", async () => {
  server.mockResolvedValueOnce(new Response("{}", { status: 500 }));
  open(true);
  press();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "didn't load",
  );
  server.mockResolvedValueOnce(new Response(JSON.stringify(COPIES)));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("region", { name: "eBay" })).toBeTruthy();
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

test("the used total only when it's cheaper than new", () => {
  // $30 new: a few sellers asking $200 is no way to buy it
  open(true, { estimateCents: 20_000, complete: false });
  expect(screen.getByText("$30.00")).toBeTruthy();
  expect(screen.queryByText("used")).toBeNull();
  cleanup();
  // "about $30" beside $30.00 saves nothing to look at
  open(true, { estimateCents: 2_900, complete: false });
  expect(screen.queryByText("used")).toBeNull();
  cleanup();
  open(true, { estimateCents: 2_100, complete: true });
  expect(screen.getByText("used")).toBeTruthy();
  expect(screen.getByText("$21.00")).toBeTruthy();
});

test("a book holding two volumes is one to buy", () => {
  const vol = (volume: number, isbn13: string) => ({
    isbn13,
    volume,
    title: `Zz Run ${volume}`,
    coverUrl: "/zz.jpg",
  });
  expect(
    booksToGet([vol(1, "a"), vol(2, "a"), vol(3, "b")]).map((b) => b.label),
  ).toEqual(["Vols. 1 & 2", "Vol. 3"]);
});

test("a run longer than one ask is asked for in parts", async () => {
  server.mockImplementation(async (url) => {
    const isbns = new URL(String(url), "http://site.test").searchParams;
    const asked = isbns.get("isbns")!.split(",");
    return new Response(
      JSON.stringify(Object.fromEntries(asked.map((i) => [i, { cents: 1 }]))),
    );
  });
  vi.stubGlobal("fetch", server);
  const isbns = Array.from({ length: 250 }, (_, i) => String(i));
  expect(Object.keys(await getCopies(isbns))).toHaveLength(250);
  expect(server).toHaveBeenCalledTimes(2);
});

test("pressing the used total shows the used copies", async () => {
  server.mockImplementation(
    async (url) =>
      new Response(
        JSON.stringify(
          String(url).includes("used=1")
            ? {
                "9780000000001": {
                  ...COPIES["9780000000002"],
                  cents: 700,
                  url: "https://www.example.com/used",
                },
              }
            : COPIES,
        ),
      ),
  );
  open(true, { estimateCents: 2_100, complete: true });
  const total = (name: RegExp) => screen.getByRole("button", { name });
  // shut: neither is on show
  expect(total(/used/).getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(total(/used/));
  const copy = await screen.findByRole("link", { name: /^Vol\. 1: \$7\.00/ });
  expect(copy.getAttribute("href")).toBe("https://www.example.com/used");
  expect(total(/used/).getAttribute("aria-pressed")).toBe("true");
  // never a new copy in its place
  expect(screen.getByRole("region", { name: "No used copy" })).toBeTruthy();
  fireEvent.click(total(/new/));
  await screen.findByRole("link", { name: /^Vol\. 1: \$11\.24/ });
  // back to used: already here
  fireEvent.click(total(/used/));
  await screen.findByRole("link", { name: /^Vol\. 1: \$7\.00/ });
  expect(listsAsked()).toBe(2);
});

test("open on arrival from Buy a whole series, and only from there", async () => {
  server.mockImplementation(async () => new Response(JSON.stringify(COPIES)));
  open(false, null, SEE_STORES);
  expect(screen.getByRole("button", { name: "Hide stores" })).toBeTruthy();
  expect(await screen.findByRole("region", { name: "eBay" })).toBeTruthy();
  cleanup();
  open(false);
  expect(screen.getByRole("button", { name: "See stores" })).toBeTruthy();
});

test("an edition's used copies are added up, once half its books have one", () => {
  const book = (number: number, usedCents: number | null) => ({
    number,
    volumes: [number],
    listed: true,
    title: `Zz Deluxe ${number}`,
    isbn13: `978000000000${number}`,
    usedCents,
  });
  expect(editionUsed([book(1, 900), book(2, 1100)])).toMatchObject({
    estimateCents: 2000,
    complete: true,
  });
  expect(editionUsed([book(1, 900), book(2, null), book(3, null)])).toBeNull();
});

test("singles against an edition: both can be bought from the box", async () => {
  server.mockImplementation(
    async (url) =>
      new Response(
        JSON.stringify(
          String(url).includes("9780000000009")
            ? { "9780000000009": COPIES["9780000000001"] }
            : {},
        ),
      ),
  );
  vi.stubGlobal("fetch", server);
  const box = (first: boolean) =>
    render(
      <RouterProvider
        router={createMemoryRouter([
          {
            path: "/",
            element: (
              <SeriesCostBox
                cost={null}
                newTotal={{ cents: 10_000, exact: false }}
                title="Finish your series"
                used={null}
                isSignedIn
                comingSoon={false}
                books={books}
                addPath="/add?title=Zz+Run"
                cheaper={{
                  books: "VIZBIG books 12",
                  plus: null,
                  newCents: 4000,
                  usedCents: null,
                  newExact: true,
                  usedExact: false,
                  clearlyNew: true,
                  clearlyUsed: false,
                  newUnderUsed: false,
                  oldNew: false,
                  oldUsed: false,
                }}
                edition={{
                  books: [
                    {
                      isbn13: "9780000000009",
                      label: "VIZBIG 12",
                      corner: "12",
                      title: "Zz VIZBIG 12",
                      coverUrl: null,
                    },
                  ],
                  unlisted: [],
                  first,
                }}
              />
            ),
          },
        ])}
      />,
    );
  const its = { name: /^VIZBIG 12: \$11\.24 at Books-A-Million/ };
  // no single has a price: the stores open on the edition
  box(true);
  press();
  expect(await screen.findByRole("link", its)).toBeTruthy();
  const half = (name: RegExp) => screen.getByRole("button", { name });
  expect(half(/^VIZBIG/).getAttribute("aria-pressed")).toBe("true");
  // to the cent, and no saving claimed on singles that are mostly guesses
  expect(half(/^VIZBIG/).textContent).toContain("$40.00");
  expect(screen.queryByText(/Saves/)).toBeNull();
  fireEvent.click(half(/^Singles/));
  expect(
    await screen.findByRole("region", { name: "No price yet" }),
  ).toBeTruthy();
  expect(screen.queryByRole("link", its)).toBeNull();
  cleanup();
  // else on the singles, the edition a press away
  box(false);
  expect(screen.getByText("Saves $60 new")).toBeTruthy();
  press();
  await screen.findByRole("region", { name: "No price yet" });
  fireEvent.click(half(/^VIZBIG/));
  expect(await screen.findByRole("link", its)).toBeTruthy();
});

test("an edition's way to buy: its books, then the volumes it lacks", () => {
  const single = (volume: number, knownPriceCents: number | null) => ({
    isbn13: `978000000010${volume}`,
    volume,
    title: `Zz ${volume}`,
    coverUrl: "/zz.jpg",
    knownPriceCents,
  });
  const way = {
    line: {
      key: "vizbig",
      kind: "deluxe" as const,
      label: "VIZBIG",
      books: [],
    },
    books: [
      {
        number: 1,
        volumes: [1, 2, 3],
        isbn13: "9780000000009",
        title: "Zz VIZBIG 1",
        listed: true,
      },
    ],
    rest: [4],
    newCents: 4000,
    usedCents: null,
    newExact: true,
    usedExact: false,
    clearlyNew: true,
    clearlyUsed: false,
    newUnderUsed: false,
    oldNew: false,
    oldUsed: false,
  };
  const all = (cents: number | null) =>
    [1, 2, 3, 4].map((v) => single(v, cents));
  const unpriced = editionWay(way, all(null));
  expect(unpriced.books.map((b) => [b.label, b.corner])).toEqual([
    ["VIZBIG 1", "1"],
    ["Vol. 4", "Vol. 4"],
  ]);
  expect(unpriced.first).toBe(true);
  expect(editionWay(way, all(900)).first).toBe(false);
});

test("a new edition under what used singles cost says what it saves", () => {
  vi.stubGlobal("fetch", server);
  render(
    <RouterProvider
      router={createMemoryRouter([
        {
          path: "/",
          element: (
            <SeriesCostBox
              cost={null}
              newTotal={null}
              title="Collect all 3"
              used={{ estimateCents: 78_300, complete: false }}
              isSignedIn
              comingSoon={false}
              books={books}
              addPath="/add?title=Zz+Run"
              cheaper={{
                books: "Perfect Edition books 1–9",
                plus: null,
                newCents: 15_746,
                usedCents: null,
                newExact: true,
                usedExact: false,
                clearlyNew: false,
                clearlyUsed: false,
                newUnderUsed: true,
                oldNew: false,
                oldUsed: false,
              }}
              edition={{ books, unlisted: [], first: true }}
            />
          ),
        },
      ])}
    />,
  );
  // $780 as shown, less $157.46
  expect(screen.getByText("Saves $623")).toBeTruthy();
});

test("in Canada the stores are asked for in Canada, said once", async () => {
  localStorage.setItem("country", "ca");
  server.mockImplementation(async () => new Response("{}"));
  vi.stubGlobal("fetch", server);
  await getCopies(["9780000000001"]);
  const asked = new URL(String(server.mock.calls[0]![0]), "http://site.test");
  // twice, and the server hears neither: it answered with US stores
  expect(asked.searchParams.getAll("country")).toEqual(["ca"]);
  localStorage.removeItem("country");
});

// saved prices first, then what the check says once it's let through
const withCheck = (fresh: unknown) => {
  let finish = () => {};
  const held = new Promise<void>((go) => (finish = go));
  const asked: string[] = [];
  server.mockImplementation(async (url) => {
    const path = new URL(String(url), "http://site.test").pathname;
    asked.push(path);
    if (!path.endsWith("/check")) return new Response(JSON.stringify(COPIES));
    await held;
    return new Response(JSON.stringify(fresh));
  });
  return { asked, finish };
};
const checkedBox = (onChecked: (found: Checked) => void) => {
  vi.stubGlobal("fetch", server);
  render(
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
              isSignedIn
              comingSoon={false}
              books={books}
              addPath="/add?title=Zz+Run"
              onChecked={onChecked}
            />
          ),
        },
      ])}
    />,
  );
  press();
};
const FRESH = {
  ...COPIES,
  "9780000000003": { ...COPIES["9780000000001"], cents: 999 },
};

test("the stores are asked once more under the saved prices, and all changes together", async () => {
  // every price after it, as the server says it, with its own day
  const prices = {
    "9780000000001": {
      knownPriceCents: 1124,
      knownCheckedAt: "2026-12-30T00:00:00.000Z",
      usedCents: 500,
      usedCheckedAt: "2026-12-30T00:00:00.000Z",
    },
  };
  const { asked, finish } = withCheck({ looked: true, copies: FRESH, prices });
  const onChecked = vi.fn();
  checkedBox(onChecked);
  // the saved ones are up while it runs
  await screen.findByRole("link", { name: /^Vol\. 1/ });
  expect(await screen.findByText(/Checking for newer prices/)).toBeTruthy();
  expect(screen.getByRole("region", { name: "No price yet" })).toBeTruthy();
  finish();
  await screen.findByRole("link", { name: /^Vol\. 3: \$9\.99/ });
  expect(await screen.findByText("Prices updated just now.")).toBeTruthy();
  // the page's own prices are told, for its totals
  expect(onChecked).toHaveBeenCalledWith(prices);
  // shut and opened again: once is enough
  fireEvent.click(screen.getByRole("button", { name: "Hide stores" }));
  press();
  expect(asked.filter((p) => p.endsWith("/check"))).toHaveLength(1);
});

test("once a copy is tapped, nothing moves under their finger", async () => {
  const { finish } = withCheck({ looked: true, copies: FRESH });
  const onChecked = vi.fn();
  checkedBox(onChecked);
  const link = await screen.findByRole("link", { name: /^Vol\. 1/ });
  link.addEventListener("click", (e) => e.preventDefault());
  fireEvent.click(link);
  finish();
  await waitFor(() =>
    expect(screen.queryByText(/Checking for newer prices/)).toBeNull(),
  );
  expect(screen.getByRole("region", { name: "No price yet" })).toBeTruthy();
  expect(onChecked).not.toHaveBeenCalled();
});

test("every copy fresh and priced: the stores aren't asked again", async () => {
  const asked: string[] = [];
  server.mockImplementation(async (url) => {
    asked.push(new URL(String(url), "http://site.test").pathname);
    return new Response(JSON.stringify(FRESH));
  });
  checkedBox(() => {});
  await screen.findByRole("link", { name: /^Vol\. 3/ });
  expect(asked).toEqual(["/api/prices/copies"]);
});

test("the page's prices follow a check, each with its own day", () => {
  const now = Date.now();
  const daysAgo = (days: number) =>
    new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
  const book = (isbn13: string) => ({
    isbn13,
    knownPriceCents: 900,
    knownCheckedAt: daysAgo(60),
    usedCents: null as number | null,
    usedCheckedAt: null as string | null,
  });
  const found = {
    // looked at: a new copy today
    a: { ...book("a"), knownPriceCents: 800, knownCheckedAt: daysAgo(0) },
    // looked at: only a used one now, which the card shows instead
    b: {
      knownPriceCents: null,
      knownCheckedAt: null,
      usedCents: 500,
      usedCheckedAt: daysAgo(0),
    },
    // not looked at: as old as it was
    c: book("c"),
  };
  const [a, b, c, d] = pricedNow(["a", "b", "c", "d"].map(book), found);
  expect(a).toMatchObject({ knownPriceCents: 800 });
  expect(b).toMatchObject({ knownPriceCents: null, usedCents: 500 });
  expect(d).toEqual(book("d"));
  // so a total still counting the old one stays "about"
  expect(seriesCost([a!])?.complete).toBe(true);
  expect(seriesCost([a!, c!])?.complete).toBe(false);
});

test.each([
  [
    "nothing was due",
    { looked: true, copies: null },
    "No newer prices right now.",
  ],
  [
    "nothing changed",
    { looked: true, copies: COPIES },
    "No newer prices right now.",
  ],
  [
    "they couldn't be asked",
    { looked: false, copies: null },
    "Couldn't check for newer prices.",
  ],
])("the line says what came of it: %s", async (_, answer, words) => {
  const { finish } = withCheck(answer);
  checkedBox(() => {});
  await screen.findByText(/Checking for newer prices/);
  finish();
  expect(await screen.findByText(words)).toBeTruthy();
  // and the saved prices are still there
  expect(screen.getByRole("link", { name: /^Vol\. 1/ })).toBeTruthy();
});

test("in Canada no check is started, or said to be", async () => {
  localStorage.setItem("country", "ca");
  const { asked } = withCheck({ looked: true, copies: FRESH });
  checkedBox(() => {});
  await screen.findByRole("link", { name: /^Vol\. 1/ });
  expect(screen.queryByText(/Checking for newer prices/)).toBeNull();
  expect(asked).toEqual(["/api/prices/copies"]);
  localStorage.removeItem("country");
});
