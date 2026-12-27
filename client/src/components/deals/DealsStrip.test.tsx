// @vitest-environment jsdom
// The sales strip on the home page: there from the first drawing when the
// page came with the sales in it (server.ts), so nothing moves down later
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import DealsStrip from "./DealsStrip";

const SALE = {
  id: 1,
  store: "Right Stuf",
  text: "30% off all box sets",
  url: "https://example.com/",
  ends: "2099-12-31",
  pages: ["home"],
  spot: "top",
};
const inPage = (text: string) => {
  const script = document.createElement("script");
  script.id = "sales-now";
  script.type = "application/json";
  script.textContent = text;
  document.head.append(script);
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  // an answer that never comes: only the page's own sales can show
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(() => {
  cleanup();
  document.getElementById("sales-now")?.remove();
  vi.unstubAllGlobals();
});

test("shows the sales the page came with, before any answer", () => {
  inPage(JSON.stringify([SALE]));
  render(<DealsStrip page="home" spot="top" />);
  expect(screen.getByText("Right Stuf")).toBeTruthy();
});

test("shows nothing without them, or when they can't be read", () => {
  render(<DealsStrip page="home" spot="top" />);
  expect(screen.queryByText("Sales right now")).toBeNull();
  cleanup();
  inPage("{not json");
  render(<DealsStrip page="home" spot="top" />);
  expect(screen.queryByText("Sales right now")).toBeNull();
});
