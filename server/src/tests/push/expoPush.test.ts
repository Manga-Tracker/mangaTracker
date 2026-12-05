// What the phone app's alert is sent to Expo as (push/expoPush.ts): the
// Android channel above all, as an older build drops an unknown one
import { jest } from "@jest/globals";
import { channelFor, sendToExpo } from "../../push/expoPush.js";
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
    { channelId: "prices", ttl: 3600 },
    { channelId: "releases", ttl: 60 },
  ]);
});
