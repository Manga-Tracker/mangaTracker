// The owner's own HTML for an email (digest/ownerHtml.ts): nothing that
// runs gets through, the foot can't be hidden, and broken or huge input
// costs no more than its length
import { ownerHtml } from "../../digest/ownerHtml.js";

const FOOT = '<div id="foot">Unsubscribe here</div>';
const via = (url: string) =>
  url.startsWith("https://mangatracker.xyz")
    ? `${url}${url.includes("?") ? "&" : "?"}via=email-owner`
    : url;
const clean = (source: string) =>
  ownerHtml(source, { foot: FOOT, ourHost: "mangatracker.xyz", via });

test.each([
  "<script>alert(1)</script>",
  "<SCRIPT >alert(1)</SCRIPT >",
  "<scr<script></script>ipt>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "<svg/onload=alert(1)>",
  '<a href="javascript:alert(1)">x</a>',
  '<a href="java\tscript:alert(1)">x</a>',
  '<a href=" JAVASCRIPT:alert(1)">x</a>',
  '<a href="vbscript:x">x</a>',
  '<a href="data:text/html,<script>alert(1)</script>">x</a>',
  '<iframe src="https://evil.example"></iframe>',
  '<object data="x"></object><embed src="x">',
  '<form action="https://evil.example"><input name="p"></form>',
  '<base href="https://evil.example/">',
  '<meta http-equiv="refresh" content="0;url=https://evil.example">',
  '<div style="color:red" onmouseover="alert(1)">x</div>',
  '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  "<template><script>alert(1)</script></template>",
  '<math><a xlink:href="javascript:alert(1)">x</a></math>',
])("nothing that runs gets through: %s", (attack) => {
  for (const source of [attack, `<html><body>${attack}</body></html>`]) {
    const { html } = clean(source);
    expect(html).not.toMatch(
      /<script|<iframe|<object|<embed|<form|<base|<input/i,
    );
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).not.toMatch(/(java|vb)\s*script:|data:text/i);
    expect(html).not.toMatch(/http-equiv/i);
  }
});

test("a picture's own data: link stays", () => {
  const { html } = clean('<img src="data:image/png;base64,AAAA" alt="">');
  expect(html).toContain("data:image/png;base64,AAAA");
});

test.each([
  ["an unclosed comment", "<html><body><p>Hi</p><!-- TODO"],
  ["a hidden block left open", '<html><body><div style="display:none"><p>Hi'],
  ["an unclosed title", "<html><head><title>Sale</head><body><p>Hi</p>"],
  [
    "a stray </body> in a comment",
    "<html><body><p>Hi</p></body><!-- </body> -->",
  ],
  ["two bodies", "<html><body><p>Hi</p></body></html><body><p>more</p></body>"],
  ["an unclosed textarea", "<html><body><p>Hi</p><textarea>"],
])("the foot is last in <body> and seen, even with %s", (_, source) => {
  const { html } = clean(source);
  const at = html.indexOf('<div id="foot">');
  expect(at).toBeGreaterThan(-1);
  // nothing after it but the page's own end
  expect(html.slice(at + FOOT.length).replace(/\s/g, "")).toBe(
    "</body></html>",
  );
});

test("its words, as a reader reads them", () => {
  const { words } = clean(
    '<html><head><style>p{}</style><title>T</title></head><body><!--[if mso]><table><![endif]--><h1>Big&nbsp;sale</h1><p>It&rsquo;s &amp;lt;b&amp;gt; &#8212; ok</p><a href="https://mangatracker.xyz/deals">Deals</a></body></html>',
  );
  expect(words).toBe(
    "Big sale\nIt’s &lt;b&gt; — ok\nDeals (https://mangatracker.xyz/deals?via=email-owner)",
  );
});

test("links to this site carry the source; others, mail and data-href are left", () => {
  const { html } = clean(
    '<a href="https://mangatracker.xyz/deals">a</a><a href="https://example.com/x">b</a><a href="mailto:x@y.z">c</a><span data-href="https://mangatracker.xyz/z">d</span>',
  );
  expect(html).toContain(
    'href="https://mangatracker.xyz/deals?via=email-owner"',
  );
  expect(html).toContain('href="https://example.com/x"');
  expect(html).toContain('href="mailto:x@y.z"');
  expect(html).toContain('data-href="https://mangatracker.xyz/z"');
});

test.each([
  ["many < with no >", "<".repeat(200_000)],
  ["many unclosed scripts", "<script".repeat(25_000)],
  ["many </body>", "</body>".repeat(28_000)],
])("broken input costs no more than its length: %s", (_, source) => {
  const started = Date.now();
  const { html } = clean(`<html><body>${source}`);
  expect(Date.now() - started).toBeLessThan(3000);
  expect(html).toContain('<div id="foot">');
});

test("nested deeper than any email: refused at once, never a crash", () => {
  const started = Date.now();
  expect(() => clean(`<html><body>${"<div>".repeat(20_000)}`)).toThrow(
    /nested more than/,
  );
  expect(Date.now() - started).toBeLessThan(3000);
});
