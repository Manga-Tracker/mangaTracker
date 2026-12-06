import {
  cloudflareProof,
  isCloudflare,
  visitorIp,
} from "../../../../client/visitorIp.js";

test("Cloudflare's addresses are known, others aren't", () => {
  expect(isCloudflare("104.16.1.1")).toBe(true);
  expect(isCloudflare("172.71.150.20")).toBe(true);
  expect(isCloudflare("::ffff:162.158.90.3")).toBe(true);
  expect(isCloudflare("2606:4700:10::6816:101")).toBe(true);
  expect(isCloudflare("2a06:98c7::1")).toBe(true);
  expect(isCloudflare("8.8.8.8")).toBe(false);
  expect(isCloudflare("172.72.0.1")).toBe(false);
  expect(isCloudflare("2001:db8::1")).toBe(false);
  expect(isCloudflare(undefined)).toBe(false);
});

test("the named visitor is believed only from Cloudflare", () => {
  expect(visitorIp("104.16.1.1", "203.0.113.9")).toBe("203.0.113.9");
  // sent straight to the host with a made-up header: the real address counts
  expect(visitorIp("198.51.100.7", "203.0.113.9")).toBe("198.51.100.7");
  expect(visitorIp("104.16.1.1", undefined)).toBe("104.16.1.1");
  expect(visitorIp("104.16.1.1", "not an ip; drop table")).toBe("104.16.1.1");
});

test("with no secret set, every request is believed as before", () => {
  const believed = cloudflareProof(undefined, () => {});
  expect(believed(undefined)).toBe(true);
  expect(believed("anything")).toBe(true);
  expect(cloudflareProof("  ", () => {})(undefined)).toBe(true);
});

test("a rule that never arrives never switches the check on", () => {
  const said: string[] = [];
  const believed = cloudflareProof("s3cret-value", (line) => said.push(line));
  expect(believed(undefined)).toBe(true);
  expect(believed("wrong")).toBe(true);
  // said once, not on every request
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(/waiting/);
});

test("once the header has arrived, only requests carrying it are believed", () => {
  const said: string[] = [];
  const believed = cloudflareProof("s3cret-value", (line) => said.push(line));
  expect(believed("s3cret-value")).toBe(true);
  expect(said).toEqual(["Cloudflare origin check on: the header arrived"]);
  expect(believed(undefined)).toBe(false);
  expect(believed("s3cret-valuX")).toBe(false);
  expect(believed("s3cret")).toBe(false);
  expect(believed("s3cret-value")).toBe(true);
  // on WARP straight to Railway, without the header: their own address counts
  expect(visitorIp("104.28.1.1", "203.0.113.9", believed(undefined))).toBe(
    "104.28.1.1",
  );
  // through our Cloudflare: the named visitor
  expect(visitorIp("104.16.1.1", "203.0.113.9", believed("s3cret-value"))).toBe(
    "203.0.113.9",
  );
});
