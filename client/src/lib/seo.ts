import { useEffect } from "react";

// Per-page title, description, canonical link, social preview and
// structured data. The site is rendered in the browser, so these are set
// once a page knows what it shows; Google reads them after running the
// page's JavaScript. index.html carries the defaults for the home page.
const SITE_NAME = "Manga Tracker";
const DEFAULT_TITLE = "Manga Tracker: compare US manga prices";
const DEFAULT_DESCRIPTION =
  "Compare US manga prices across stores, track the chapters you've read in every series, and see which ones have new volumes out.";

// finds a <meta>/<link> in <head>, making it when the page has none
// what a page says about itself; null while it's still loading
export type PageMeta = {
  title?: string;
  description?: string;
  path?: string;
  image?: string | null;
  noindex?: boolean;
  jsonLd?: Record<string, unknown>;
  // the title as it is, without " | Manga Tracker" after it (as the site
  // server's Tags.fullTitle)
  fullTitle?: boolean;
  // a short name for the app's top bar (layouts/header/AppBackBar.tsx), when
  // the title is written for search results ("Deals", not "Manga deals
  // today, Dec 6: volumes under their usual price")
  screen?: string;
};

const headTag = (tag: string, key: string, value: string) => {
  let el = document.head.querySelector(`${tag}[${key}="${value}"]`);
  if (!el) {
    el = document.createElement(tag);
    el.setAttribute(key, value);
    document.head.appendChild(el);
  }
  return el;
};

const setMeta = (key: string, value: string, content: string) =>
  headTag("meta", key, value).setAttribute("content", content);

// long descriptions get cut off in search results anyway; end on a word
export const clip = (text: string | null | undefined, max = 155) => {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};

function apply({
  title,
  description,
  path,
  image,
  noindex,
  jsonLd,
  fullTitle: asIs,
  screen,
}: PageMeta) {
  const withSiteName = asIs ? title : `${title} | ${SITE_NAME}`;
  const fullTitle = title ? withSiteName! : DEFAULT_TITLE;
  const desc = description || DEFAULT_DESCRIPTION;
  const url = new URL(path ?? location.pathname, location.origin).href;

  // set before the title: the top bar reads both when the title changes
  if (screen) document.documentElement.dataset.screen = screen;
  else delete document.documentElement.dataset.screen;
  document.title = fullTitle;
  setMeta("name", "description", desc);
  headTag("link", "rel", "canonical").setAttribute("href", url);
  setMeta("property", "og:title", fullTitle);
  setMeta("property", "og:description", desc);
  setMeta("property", "og:url", url);
  setMeta("property", "og:type", "website");
  setMeta("property", "og:site_name", SITE_NAME);
  // none of its own: the site's (as the site server's SHARE_IMAGE)
  setMeta(
    "property",
    "og:image",
    image || new URL("/share.png", location.origin).href,
  );
  setMeta("name", "twitter:card", "summary_large_image");

  if (noindex) setMeta("name", "robots", "noindex");
  else document.head.querySelector('meta[name="robots"]')?.remove();

  const old = document.getElementById("page-jsonld");
  if (jsonLd) {
    const script =
      (old as HTMLScriptElement | null) ?? document.createElement("script");
    script.id = "page-jsonld";
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    if (!old) document.head.appendChild(script);
  } else old?.remove();
}

// `meta` is null while a page is still loading what it shows. The tags are
// left as they are meanwhile: on a first visit they're the ones the site's
// server already wrote for this page (server.js), and they stay right even
// if loading fails
export function usePageMeta(meta: PageMeta | null) {
  const key = JSON.stringify(meta);
  useEffect(() => {
    if (meta) apply(meta);
    // the key stands for meta, which is a fresh object every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

// pages behind a sign-in, or with nothing worth finding in a search
export const usePrivatePage = (title: string) =>
  usePageMeta({ title, noindex: true });

export const breadcrumbs = (items: [name: string, path: string][]) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({
    "@type": "ListItem",
    position: i + 1,
    name,
    item: new URL(path, location.origin).href,
  })),
});
