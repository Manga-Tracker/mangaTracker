// @vitest-environment jsdom
// Adding a series that comes in more than single volumes: the edition is
// asked over the bookcase, which then holds its books, and it's saved as it
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useAuth } from "../../store/auth";
import { AddManga } from "./AddManga";

vi.mock("../../components/coverPicker/useCoverSearch", async (real) => {
  const { useEffect } = await import("react");
  return {
    ...(await real<object>()),
    // the price page's title, matched at once
    useCoverSearch: (
      title: string,
      { onFound }: { onFound: (hits: unknown[], query: string) => void },
    ) => {
      const hits = [
        {
          id: 1,
          title,
          cover: "https://x.test/c.jpg",
          lightNovel: false,
          genres: [],
          tags: [],
        },
      ];
      useEffect(() => {
        if (title) onFound(hits, title);
      });
      return { query: title, hits, guessed: false, status: "done" };
    },
  };
});

const line = (key: string, label: string, isbn: string) => ({
  key,
  kind: key === "vizbig" ? "omnibus" : "deluxe",
  label,
  books: [1, 2].map((n) => ({
    number: n,
    volumes: [n * 3 - 2, n * 3 - 1, n * 3],
    isbn13: `${isbn}${n}`,
    title: `${label}, Vol. ${n}`,
    listed: true,
  })),
});
const VIZBIG = line("vizbig", "VIZBIG", "978000000000");
const DEFINITIVE = line("definitive", "Definitive", "978111111111");
let lines: unknown[];
// the lines answer when let go (a slow publisher look-up)
let answerLines: () => void;
let held: Promise<void>;
let volumeIsbn: (volume: number) => string;
let linesFail: boolean;
let sent: Record<string, unknown>[];
let savedBooks: Record<string, unknown>[];

beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ isSignedIn: true });
  lines = [VIZBIG, DEFINITIVE];
  held = Promise.resolve();
  linesFail = false;
  volumeIsbn = (v) => `97822222222${v}0`;
  sent = [];
  savedBooks = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname } = new URL(String(input), "http://test");
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status });
      if (pathname === "/api/prices/editions") {
        await held;
        return linesFail ? json({}, 500) : json({ lines });
      }
      if (pathname.startsWith("/api/prices/series"))
        return json({
          name: "x",
          volumes: [1, 2, 3, 4, 5, 6, 7].map((volume) => ({
            volume,
            isbn13: volumeIsbn(volume),
            title: `Vol. ${volume}`,
            published: "2002-01-01",
          })),
        });
      if (pathname === "/api/manga" && init?.method === "POST") {
        sent.push(JSON.parse(String(init.body)));
        return json({ id: 5 }, 201);
      }
      if (pathname === "/api/manga/5/books") {
        savedBooks.push(JSON.parse(String(init?.body)));
        return json({ books: [] });
      }
      return json({}, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 40));
  });
// each its own title: answers are kept for a few minutes by name
const open = async (title: string, more = "") => {
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          { path: "/add", element: <AddManga /> },
          { path: "*", element: null },
        ],
        {
          initialEntries: [`/add?title=${encodeURIComponent(title)}${more}`],
        },
      )}
    />,
  );
  await settle();
};
const edition = () => screen.queryByRole("button", { name: /^Collect as/ });
const choose = (label: string) => {
  fireEvent.click(edition()!);
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(`^${label}`) }),
  );
};
const save = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Put it on the shelf" }));
  await settle();
  return sent.at(-1)!;
};
const spine = (name: string) => screen.getByRole("button", { name });

test("single volumes until another is picked, and nothing extra is sent", async () => {
  await open("A");
  expect(edition()!.textContent).toContain("Single volumes");
  expect(screen.getByText(/Each spine is a volume/)).toBeTruthy();
  expect(await save()).not.toHaveProperty("edition");
});

test("VIZBIG picked: its books to tap, saved as VIZBIG", async () => {
  await open("B");
  choose("VIZBIG");
  fireEvent.click(spine("VIZBIG 2, vols. 4–6"));
  const body = await save();
  expect(body).toMatchObject({ edition: "vizbig", ownedList: [4, 5, 6] });
  expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test("no other edition, or a novel: not asked", async () => {
  lines = [];
  await open("C");
  expect(edition()).toBeNull();
  cleanup();
  lines = [VIZBIG];
  await open("C2", "&format=novel");
  expect(edition()).toBeNull();
});

test("from a book's page: that book's edition, and it's saved by its name", async () => {
  await open(
    "D",
    "&ownedVolumes=1,2,3&bookTitle=D%20Definitive%20Edition%2C%20Vol.%201&bookIsbn=9781111111111",
  );
  expect(edition()!.textContent).toContain("Definitive");
  expect(await save()).toMatchObject({
    edition: "definitive",
    named: [1, 2, 3],
  });
  expect(savedBooks).toHaveLength(1);
});

test("sold only as books: opens as them, unless volumes were ticked before it knew", async () => {
  // vols 1-3 in one book, 4-7 in the other
  volumeIsbn = (v) => VIZBIG.books[v <= 3 ? 0 : 1]!.isbn13;
  lines = [VIZBIG];
  await open("E");
  expect(edition()!.textContent).toContain("VIZBIG");
  cleanup();
  held = new Promise((r) => (answerLines = r));
  await open("F");
  expect(edition()).toBeNull();
  fireEvent.change(screen.getByLabelText(/Up to vol/), {
    target: { value: "2" },
  });
  answerLines();
  await settle();
  // the choice appears, the spines they're tapping stay volumes
  expect(edition()!.textContent).toContain("Single volumes");
  // and it's saved as what the form says
  expect(await save()).toMatchObject({ edition: "singles" });
});

test("sold only as books: a finger or the cursor in the bookcase keeps it volumes", async () => {
  volumeIsbn = (v) => VIZBIG.books[v <= 3 ? 0 : 1]!.isbn13;
  lines = [VIZBIG];
  held = new Promise((r) => (answerLines = r));
  await open("H");
  const upTo = screen.getByLabelText(/Up to vol/);
  act(() => upTo.focus());
  answerLines();
  await settle();
  expect(edition()!.textContent).toContain("Single volumes");
  expect(document.activeElement).toBe(upTo);
});

test.each(["untick", "Clear"])(
  "back on single volumes after %s: no box still says all yours",
  async (how) => {
    await open(`I ${how}`);
    fireEvent.change(screen.getByLabelText(/Up to vol/), {
      target: { value: "7" },
    });
    expect(screen.getByRole("button", { name: /all yours/ })).toBeTruthy();
    choose("VIZBIG");
    fireEvent.click(
      how === "Clear"
        ? spine("Clear")
        : screen.getByRole("button", { name: /^VIZBIG 1, / }),
    );
    choose("Single volumes");
    expect(screen.queryByRole("button", { name: /all yours/ })).toBeNull();
  },
);

test("the editions asked again and no answer: the one picked stays", async () => {
  await open("J");
  cleanup();
  held = new Promise((r) => (answerLines = r));
  linesFail = true;
  await open("J");
  choose("VIZBIG");
  fireEvent.click(spine("VIZBIG 2, vols. 4–6"));
  answerLines();
  await settle();
  expect(edition()!.textContent).toContain("VIZBIG");
  expect(await save()).toMatchObject({ edition: "vizbig" });
});

test("the one picked no longer comes: saved as the form says", async () => {
  await open("K");
  cleanup();
  held = new Promise((r) => (answerLines = r));
  lines = [DEFINITIVE];
  await open("K");
  choose("VIZBIG");
  fireEvent.click(spine("VIZBIG 2, vols. 4–6"));
  answerLines();
  await settle();
  expect(edition()!.textContent).toContain("Single volumes");
  expect(await save()).not.toHaveProperty("edition");
});

test("a question about one edition's book goes when another is picked", async () => {
  await open("G", "&ownedVolume=2");
  choose("VIZBIG");
  fireEvent.click(screen.getByRole("button", { name: /VIZBIG 1: you have/ }));
  expect(screen.getByText(/Own the whole book\?/)).toBeTruthy();
  choose("Definitive");
  expect(screen.queryByText(/Own the whole book\?/)).toBeNull();
});
