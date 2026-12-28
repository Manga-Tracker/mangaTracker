// What the phone app's alert is sent to Expo as (push/expoPush.ts): the
// Android channel above all, as an older build drops an unknown one
import { jest } from "@jest/globals";
import {
  channelFor,
  expoTokensGone,
  forgetExpoTickets,
  noteExpoTicket,
  sendToExpo,
} from "../../push/expoPush.js";
import { forgetPushTrouble } from "../../push/pushTrouble.js";
import type { Alert } from "../../push/pushRules.js";

const alert = (kind: Alert["kind"]) =>
  ({ kind, title: "t", body: "b", url: "/", keys: ["k"] }) as Alert;

test("prices go on their own channel only where the app has it", () => {
  expect(channelFor(alert("prices"), true)).toBe("prices");
  expect(channelFor(alert("prices"), false)).toBe("releases");
  expect(channelFor(alert("prices"), undefined)).toBe("releases");
  expect(channelFor(alert("releases"), true)).toBe("releases");
});

test("Expo is asked with that channel, and how long to keep it", async () => {
  const bodies: Record<string, unknown>[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = jest.fn(async (_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ data: { status: "ok" } }));
  }) as typeof fetch;
  try {
    const token = "ExponentPushToken[abcdefghijklmnop]";
    expect(await sendToExpo(token, alert("prices"), true, 3600)).toBe("sent");
    await sendToExpo(token, alert("prices"), false, 60);
  } finally {
    globalThis.fetch = realFetch;
  }
  expect(bodies).toMatchObject([
    // (without a sound an iPhone shows it silently)
    { channelId: "prices", ttl: 3600, sound: "default" },
    { channelId: "releases", ttl: 60, sound: "default" },
  ]);
});

test("a receipt's error is said, by its code only, and only a gone app's phone goes", async () => {
  forgetExpoTickets();
  forgetPushTrouble();
  const said: string[] = [];
  const spy = jest
    .spyOn(console, "error")
    .mockImplementation((line: unknown) => void said.push(String(line)));
  const sentAt = Date.now() - 20 * 60_000;
  const phone = (n: number) => `ExponentPushToken[aaaaaaaaaaaaaaaaaaaa${n}]`;
  for (const n of [1, 2, 3, 4]) noteExpoTicket(`t${n}`, phone(n), sentAt);
  const refused = {
    status: "error",
    message: `${phone(2)} was refused`,
    details: { error: "InvalidCredentials" },
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = jest.fn(
    async () =>
      new Response(
        JSON.stringify({
          data: {
            t1: { status: "error", details: { error: "DeviceNotRegistered" } },
            t2: refused,
            t3: refused,
            t4: { status: "ok" },
          },
        }),
      ),
  ) as typeof fetch;
  try {
    expect(await expoTokensGone()).toEqual([phone(1)]);
  } finally {
    globalThis.fetch = realFetch;
    spy.mockRestore();
  }
  // once, though two phones had it, and never a phone's token
  expect(said).toEqual([
    "expo receipt: alert not delivered: InvalidCredentials",
  ]);
});

test("a send Expo refuses names the code, never the phone", async () => {
  const token = "ExponentPushToken[abcdefghijklmnop]";
  const realFetch = globalThis.fetch;
  globalThis.fetch = jest.fn(
    async () =>
      new Response(
        JSON.stringify({
          data: {
            status: "error",
            message: `${token} is too big`,
            details: { error: "MessageTooBig" },
          },
        }),
      ),
  ) as typeof fetch;
  try {
    await expect(sendToExpo(token, alert("prices"), true, 60)).rejects.toThrow(
      /^Expo push failed: MessageTooBig$/,
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});
