// The reader's own address, for the per-visitor limits and budgets.
// Requests reach us through Cloudflare, then Railway's proxy, so Express's
// req.ip is the Cloudflare edge that passed it on: shared by everyone near
// that edge. Cloudflare names the reader in CF-Connecting-IP (it overwrites
// any such header a visitor sends). That's believed only from Cloudflare
// itself (its published ranges) or this machine (a local run, the tests):
// someone reaching Railway around Cloudflare could otherwise name a new
// address on every request and never hit a limit. Otherwise, req.ip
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

export function clientIp(req: Request): string {
  const header = req.headers?.["cf-connecting-ip"];
  const named = (Array.isArray(header) ? header[0] : header)?.trim();
  if (named && ADDRESS.test(named) && fromTrustedProxy(req.ip)) return named;
  return req.ip ?? "unknown";
}
