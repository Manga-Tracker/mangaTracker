// The owner's own HTML for an email (digestEmail.ts ownerHtmlMail), read
// the way a browser reads it (parse5) and never with patterns, so nothing in
// it can be slipped past, and a long or broken page costs no more than its
// length:
//   - whatever runs or acts is taken out: scripts, frames, objects, forms,
//     <base>, a <meta> refresh, every on... attribute, javascript:/vbscript:
//     links (and data: ones, but a picture's), and comments, Outlook's own
//     included
//   - links to this site carry the owner's email as their source (?via=)
//   - the foot (why it came, unsubscribe, the address) goes last in <body>,
//     after the tree is whole: an unclosed comment, a hidden block left
//     open, a stray </body> can't hide it
//   - its words, for the plain-text version, as a reader would read them
import { parse, parseFragment, serialize } from "parse5";

type Attr = { name: string; value: string };
type Node = {
  nodeName: string;
  tagName?: string;
  attrs?: Attr[];
  value?: string;
  childNodes?: Node[];
  parentNode?: Node | null;
  content?: Node;
};

// what never goes in an email of ours
const DROPPED = new Set([
  "script",
  "noscript",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "base",
  "portal",
]);
// attributes that hold a link
const LINKED = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "background",
  "poster",
  "xlink:href",
]);
// a link that runs something. Spaces and control characters inside the
// scheme are ignored, as browsers do ("java\tscript:")
const RUNS = (url: string) =>
  /^(javascript|vbscript|data):/i.test(
    // eslint-disable-next-line no-control-regex
    url.replace(/[\u0000-\u0020]/g, ""),
  );
const PICTURE = /^data:image\/(png|gif|jpe?g|webp);/i;

function clean(node: Node, ourHost: string, via: (url: string) => string) {
  const kids = node.childNodes ?? [];
  for (let i = kids.length - 1; i >= 0; i--) {
    const kid = kids[i]!;
    const tag = kid.tagName?.toLowerCase();
    const refresh =
      tag === "meta" &&
      (kid.attrs ?? []).some(
        (a) =>
          a.name.toLowerCase() === "http-equiv" &&
          a.value.toLowerCase() === "refresh",
      );
    if (
      kid.nodeName === "#comment" ||
      (tag !== undefined && DROPPED.has(tag)) ||
      // a name no real tag has ("scr<script", from a broken one)
      (tag !== undefined && !/^[a-z][a-z0-9:-]*$/.test(tag)) ||
      refresh
    ) {
      kids.splice(i, 1);
      continue;
    }
    if (kid.attrs) {
      kid.attrs = kid.attrs.filter((a) => {
        const name = a.name.toLowerCase();
        if (name.startsWith("on")) return false;
        if (name === "srcdoc") return false;
        if (LINKED.has(name) && RUNS(a.value))
          return name === "src" && PICTURE.test(a.value.trim());
        return true;
      });
      for (const a of kid.attrs)
        if (a.name.toLowerCase() === "href") a.value = via(a.value);
    }
    clean(kid, ourHost, via);
    // a <template>'s own content
    if (kid.content) clean(kid.content, ourHost, via);
  }
}

// the first element of this name, depth first
function find(node: Node, tag: string): Node | null {
  for (const kid of node.childNodes ?? []) {
    if (kid.tagName === tag) return kid;
    const deeper = find(kid, tag);
    if (deeper) return deeper;
  }
  return null;
}

const BLOCKS = new Set([
  "p",
  "div",
  "br",
  "tr",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "table",
  "blockquote",
  "section",
  "article",
  "hr",
]);
const SILENT = new Set(["head", "style", "title", "template"]);
function wordsOf(node: Node, out: string[]) {
  for (const kid of node.childNodes ?? []) {
    if (kid.nodeName === "#text") out.push(kid.value ?? "");
    const tag = kid.tagName;
    if (!tag || SILENT.has(tag)) continue;
    wordsOf(kid, out);
    if (tag === "a") {
      // a link's address beside its words, as plain-text mail does
      const href = kid.attrs?.find((a) => a.name === "href")?.value;
      if (href && /^https?:/i.test(href)) out.push(` (${href})`);
    }
    if (BLOCKS.has(tag)) out.push("\n");
  }
}
const tidy = (text: string) =>
  text
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// nested deeper than any real email: refused, before anything walks it
export const DEEPEST = 500;
export class TooDeep extends Error {}
function depthOk(root: Node) {
  const stack: [Node, number][] = [[root, 0]];
  while (stack.length) {
    const [node, depth] = stack.pop()!;
    if (depth > DEEPEST) return false;
    for (const kid of node.childNodes ?? []) stack.push([kid, depth + 1]);
    if (node.content) stack.push([node.content, depth + 1]);
  }
  return true;
}

export type OwnerHtml = {
  // a whole page of theirs (<html> or <body>), or a piece of one
  whole: boolean;
  // theirs, cleaned: a whole page with the foot in it, or the piece alone
  html: string;
  // its words, for the plain-text version and the inbox preview
  words: string;
};

// `foot`: the HTML to end a whole page with. `via`: a link given its source
// when it's to this site
export function ownerHtml(
  source: string,
  {
    foot,
    ourHost,
    via,
  }: { foot: string; ourHost: string; via: (url: string) => string },
): OwnerHtml {
  const whole = /<html[\s>]|<body[\s>]|<!doctype/i.test(source);
  const tree = (whole ? parse(source) : parseFragment(source)) as Node;
  if (!depthOk(tree))
    throw new TooDeep(
      `Its HTML is nested more than ${DEEPEST} deep: no email needs that. Check for tags left open.`,
    );
  clean(tree, ourHost, via);
  const out: string[] = [];
  wordsOf(whole ? (find(tree, "body") ?? tree) : tree, out);
  const words = tidy(out.join(""));
  if (!whole) return { whole, html: serialize(tree as never), words };
  // the foot, last in <body> (the parser always makes one)
  const body = find(tree, "body")!;
  for (const node of (parseFragment(foot) as Node).childNodes ?? []) {
    node.parentNode = body;
    body.childNodes!.push(node);
  }
  return { whole, html: serialize(tree as never), words };
}
