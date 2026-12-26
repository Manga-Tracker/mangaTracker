// @vitest-environment jsdom
// The phones' bar under the header: who sees it, where, and closing it
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Manga } from "../../lib/types";
import { useShelf } from "../../store/shelf";
import TopBar from "./TopBar";

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => String(Date.now() - days * DAY);
const open = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TopBar />
    </MemoryRouter>,
  );
const app = () => screen.queryByRole("complementary", { name: "Get the app" });
const news = () => screen.queryByRole("complementary", { name: "What's new" });

let phone = true;
beforeEach(() => {
  phone = true;
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile",
  );
});
afterEach(() => {
  cleanup();
  useShelf.setState({ manga: null });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a first visit shows nothing, until there's a series on the shelf", () => {
  open("/shelf");
  expect(app()).toBeNull();
  cleanup();
  useShelf.setState({ manga: [{ id: 1 } as Manga] });
  open("/shelf");
  expect(app()).not.toBeNull();
  expect(screen.getByRole("link", { name: "Get app" })).toHaveProperty(
    "href",
    expect.stringContaining("play.google.com"),
  );
});

test("closed, it stays closed when the page opens again", () => {
  localStorage.setItem("firstVisitAt", ago(3));
  open();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(app()).toBeNull();
  cleanup();
  open();
  expect(app()).toBeNull();
  expect(news()).toBeNull();
});

test("the price pages have the app, not the news; forms have neither", () => {
  localStorage.setItem("firstVisitAt", ago(3));
  open("/prices/one-piece");
  expect(app()).not.toBeNull();
  cleanup();
  open("/signup");
  expect(app()).toBeNull();
  cleanup();
  localStorage.setItem("appBarClosedAt", ago(2));
  open("/prices/one-piece");
  expect(news()).toBeNull();
  cleanup();
  open("/");
  expect(news()).not.toBeNull();
});

test("never on a computer's layout", () => {
  phone = false;
  localStorage.setItem("firstVisitAt", ago(3));
  open();
  expect(app()).toBeNull();
});
