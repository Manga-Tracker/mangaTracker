// The reader's own address behind Cloudflare (util/clientIp.ts), and the
// rate limiter keeping each reader to their own count
import express from "express";
import request from "supertest";
import { rateLimit } from "../middlewares/rateLimit.js";
import { addressBlock, clientIp, fromTrustedProxy } from "../util/clientIp.js";

const echo = express();
echo.get("/ip", (req, res) => {
  res.json({ ip: clientIp(req) });
});

test("Cloudflare's CF-Connecting-IP names the reader", async () => {
  const res = await request(echo)
    .get("/ip")
    .set("CF-Connecting-IP", "203.0.113.7");
  expect(res.body.ip).toBe("203.0.113.7");
});

test("an IPv6 reader is named too", async () => {
  const res = await request(echo)
    .get("/ip")
    .set("CF-Connecting-IP", "2001:db8::1");
  expect(res.body.ip).toBe("2001:db8::1");
});

test("without it, or with junk in it, the connection's own address", async () => {
  const plain = await request(echo).get("/ip");
  expect(plain.body.ip).toMatch(/127\.0\.0\.1|::1/);
  const junk = await request(echo)
    .get("/ip")
    .set("CF-Connecting-IP", "<script>alert(1)</script>");
  expect(junk.body.ip).toMatch(/127\.0\.0\.1|::1/);
});

test("two readers behind one Cloudflare edge each get their own limit", async () => {
  const app = express();
  app.get("/x", rateLimit({ max: 2, windowMs: 60_000 }), (_req, res) => {
    res.json({ ok: true });
  });
  const as = (who: string) =>
    request(app).get("/x").set("CF-Connecting-IP", who);
  expect((await as("198.51.100.1")).status).toBe(200);
  expect((await as("198.51.100.1")).status).toBe(200);
  // the first is now limited...
  expect((await as("198.51.100.1")).status).toBe(429);
  // ...and the second, arriving through the same edge, isn't
  expect((await as("198.51.100.2")).status).toBe(200);
});

test("the header is believed only from Cloudflare or this machine", () => {
  expect(fromTrustedProxy("172.70.1.2")).toBe(true);
  expect(fromTrustedProxy("::ffff:104.16.5.5")).toBe(true);
  expect(fromTrustedProxy("2606:4700::1")).toBe(true);
  expect(fromTrustedProxy("127.0.0.1")).toBe(true);
  // someone reaching the server around Cloudflare
  expect(fromTrustedProxy("203.0.113.9")).toBe(false);
  expect(fromTrustedProxy("2001:db8::9")).toBe(false);
  expect(fromTrustedProxy(undefined)).toBe(false);
  expect(fromTrustedProxy("not an address")).toBe(false);
});

test("an IPv6 reader is counted by their /64, an IPv4 one by their address", () => {
  expect(addressBlock("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
  expect(addressBlock("2001:db8:1:2:bbbb:cccc:dddd:eeee")).toBe(
    "2001:db8:1:2::/64",
  );
  expect(addressBlock("2001:db8::1")).toBe("2001:db8:0:0::/64");
  expect(addressBlock("2001:0DB8:0001:0002::")).toBe("2001:db8:1:2::/64");
  expect(addressBlock("::1")).toBe("0:0:0:0::/64");
  expect(addressBlock("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  expect(addressBlock("::ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(addressBlock("::FFFF:203.0.113.7")).toBe("203.0.113.7");
  expect(addressBlock("203.0.113.7")).toBe("203.0.113.7");
});

test("new IPv6 addresses from one /64 share one count", async () => {
  const limited = express();
  limited.get("/x", rateLimit({ max: 2, windowMs: 60_000 }), (_req, res) => {
    res.sendStatus(204);
  });
  const from = (who: string) =>
    request(limited).get("/x").set("CF-Connecting-IP", who);
  await from("2001:db8:1:2::a").expect(204);
  await from("2001:db8:1:2::b").expect(204);
  await from("2001:db8:1:2::c").expect(429);
  // another line is counted apart
  await from("2001:db8:1:3::a").expect(204);
});
