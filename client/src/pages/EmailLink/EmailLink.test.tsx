// @vitest-environment jsdom
// The page our emails' links open: each link has its button, opening it
// sends nothing, and a press sends exactly what it says
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import EmailLink from "./EmailLink";

const CODE = "a-code-from-an-email-0000";
// what the server is asked, and what it answers
const server = vi.fn<typeof fetch>();
const answers = (status: number, body: unknown = null) =>
  server.mockImplementation(() =>
    Promise.resolve(
      new Response(body === null ? null : JSON.stringify(body), { status }),
    ),
  );
// each request: its address, and its body as the server would read it
const asked = () =>
  server.mock.calls.map(([url, init]) => ({
    path: new URL(String(url), "http://site.test").pathname,
    method: init?.method,
    body:
      init?.body === undefined
        ? undefined
        : (JSON.parse(String(init.body)) as unknown),
  }));

const open = (action: "confirm" | "unsubscribe", query = "") =>
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path: `/email/${action}/:code`,
            element: <EmailLink action={action} />,
          },
        ],
        { initialEntries: [`/email/${action}/${CODE}${query}`] },
      )}
    />,
  );
const buttons = () =>
  screen.queryAllByRole("button").map((b) => b.textContent.trim());
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const title = () => screen.getByRole("heading", { level: 1 });

beforeEach(() => {
  server.mockReset();
  vi.stubGlobal("fetch", server);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("unsubscribe: a button first, and the emails stop once it's pressed", async () => {
  answers(204);
  open("unsubscribe");
  expect(buttons()).toEqual(["Unsubscribe"]);
  expect(server).not.toHaveBeenCalled();
  press("Unsubscribe");
  await waitFor(() => expect(title().textContent).toBe("Unsubscribed"));
  expect(asked()).toEqual([
    {
      path: `/api/email/unsubscribe/${CODE}`,
      method: "POST",
      body: undefined,
    },
  ]);
});

test.each([
  ["Confirm + weekly email", true],
  ["Just confirm", false],
])(
  "%s: that choice is sent, and what came of it said",
  async (name, weekly) => {
    answers(200, { weekly });
    open("confirm", "?weekly");
    expect(buttons()).toEqual(["Confirm + weekly email", "Just confirm"]);
    expect(server).not.toHaveBeenCalled();
    press(name);
    await waitFor(() => expect(title().textContent).toBe("Email confirmed"));
    expect(asked()).toEqual([
      { path: `/api/email/confirm/${CODE}`, method: "POST", body: { weekly } },
    ]);
    // a screen reader hears it: the focus follows just after the words
    await waitFor(() => expect(document.activeElement).toBe(title()));
    // off: where to switch it on
    const turnOn = screen.queryByRole("link", {
      name: "Turn it on in Settings",
    });
    expect(turnOn?.getAttribute("href") ?? null).toBe(
      weekly ? null : "/settings/new-releases",
    );
  },
);

test("a link that doesn't ask about the weekly email: one button, no choice sent", async () => {
  answers(200, { weekly: false });
  open("confirm");
  expect(buttons()).toEqual(["Confirm my email"]);
  press("Confirm my email");
  await waitFor(() => expect(title().textContent).toBe("Email confirmed"));
  expect(asked()[0]!.body).toBeUndefined();
});

test("Try again sends the same choice again", async () => {
  answers(500);
  open("confirm", "?weekly");
  press("Just confirm");
  await screen.findByRole("button", { name: "Try again" });
  answers(200, { weekly: false });
  press("Try again");
  await waitFor(() => expect(title().textContent).toBe("Email confirmed"));
  expect(asked().map((a) => a.body)).toEqual([
    { weekly: false },
    { weekly: false },
  ]);
});

test.each([404, 400])("a link that's no good (%i) says so", async (status) => {
  answers(status, { message: "no" });
  open("confirm", "?weekly");
  press("Just confirm");
  await waitFor(() => expect(title().textContent).toBe("Link ran out"));
  expect(buttons()).toEqual([]);
});
