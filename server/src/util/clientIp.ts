// The reader's own address, for the per-visitor limits and budgets.
// Requests reach us through Cloudflare, then Railway's proxy, so Express's
// req.ip is the Cloudflare edge that passed it on: shared by everyone near
// that edge. Cloudflare names the reader in CF-Connecting-IP (it overwrites
// any such header a visitor sends). That's believed only from Cloudflare
// itself (its published ranges) or this machine (a local run, the tests):
// someone reaching Railway around Cloudflare could otherwise name a new
// address on every request and never hit a limit. Otherwise, req.ip
import { timingSafeEqual } from "node:crypto";
import { BlockList } from "node:net";
import type { Request } from "express";

const ADDRESS = /^[0-9a-f:.]{3,45}$/i;

// https://www.cloudflare.com/ips/ (they change rarely; a new range only
// means its visitors share their edge's limit until it's added)
const CLOUDFLARE_V4 = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];
const CLOUDFLARE_V6 = [
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];
const trusted = new BlockList();
for (const range of CLOUDFLARE_V4) {
  const [net, bits] = range.split("/");
  trusted.addSubnet(net!, Number(bits), "ipv4");
}
for (const range of CLOUDFLARE_V6) {
  const [net, bits] = range.split("/");
  trusted.addSubnet(net!, Number(bits), "ipv6");
}
trusted.addAddress("127.0.0.1", "ipv4");
trusted.addAddress("::1", "ipv6");

// the address that handed us the request, from Cloudflare or this machine
export function fromTrustedProxy(ip: string | undefined) {
  if (!ip) return false;
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  try {
    return v4.includes(":")
      ? trusted.check(v4, "ipv6")
      : trusted.check(v4, "ipv4");
  } catch {
    return false;
  }
}

// Proof a request came through our own Cloudflare, not just any of its
// addresses (its WARP VPN hands those out too, so someone could reach the
// API's origin directly and name any address to dodge every limit). With
// API_ORIGIN_SECRET set (Railway), CF-Connecting-IP is believed only beside
// the x-origin-auth header holding it, added by a Cloudflare Transform Rule
// on the API's hostname. Unset, nothing changes. (The website has its own:
// client/visitorIp.ts, CLOUDFLARE_ORIGIN_SECRET)
const ORIGIN_SECRET = process.env.API_ORIGIN_SECRET?.trim()
  ? Buffer.from(process.env.API_ORIGIN_SECRET.trim())
  : null;
function throughOurCloudflare(req: Request) {
  if (!ORIGIN_SECRET) return true;
  const header = req.headers?.["x-origin-auth"];
  const given = Buffer.from((Array.isArray(header) ? header[0] : header) ?? "");
  return (
    given.length === ORIGIN_SECRET.length &&
    timingSafeEqual(given, ORIGIN_SECRET)
  );
}

export function clientIp(req: Request): string {
  const header = req.headers?.["cf-connecting-ip"];
  const named = (Array.isArray(header) ? header[0] : header)?.trim();
  if (
    named &&
    ADDRESS.test(named) &&
    fromTrustedProxy(req.ip) &&
    throughOurCloudflare(req)
  )
    return named;
  return req.ip ?? "unknown";
}

// Whose count a request is, for the rate limits: the reader's address, but
// an IPv6 one only by its first half (its /64). One home or phone line is
// handed a whole /64, billions of addresses, so counting each alone would let
// anyone start afresh on every request
export function limitKey(req: Request): string {
  return addressBlock(clientIp(req));
}

export function addressBlock(ip: string): string {
  const lower = ip.toLowerCase();
  const address = lower.startsWith("::ffff:") ? lower.slice(7) : lower;
  if (!address.includes(":")) return address;
  return `${firstHalfOfIpv6(address.split("%")[0]!)}::/64`;
}

// the first four of an IPv6 address's eight groups, written out in full
// ("2001:db8::1" is 2001:db8:0:0:0:0:0:1, so 2001:db8:0:0)
function firstHalfOfIpv6(address: string): string {
  const [head = "", tail] = address.split("::");
  const groupsOf = (part: string) => (part ? part.split(":") : []);
  // a dotted IPv4 ending fills the last two groups
  const width = (groups: string[]) =>
    groups.reduce((n, g) => n + (g.includes(".") ? 2 : 1), 0);
  const left = groupsOf(head);
  const right = tail === undefined ? [] : groupsOf(tail);
  const zeros = Array<string>(Math.max(0, 8 - width(left) - width(right))).fill(
    "0",
  );
  const groups = tail === undefined ? left : [...left, ...zeros, ...right];
  return groups
    .slice(0, 4)
    .map((group) => (parseInt(group, 16) || 0).toString(16))
    .join(":");
}
