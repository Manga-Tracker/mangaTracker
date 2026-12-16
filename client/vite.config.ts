import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// robots.txt for the site. The sitemap is made by the API (it knows every
// series and volume), so the address depends on where the API lives.
// server.ts swaps the Sitemap line for the site's own copy in production
const robots = (apiUrl?: string): Plugin => ({
  name: "robots-txt",
  generateBundle() {
    const lines = [
      "User-agent: *",
      // signed-in pages: nothing on them for a search engine
      "Disallow: /shelf",
      "Disallow: /add",
      "Disallow: /update/",
      "Disallow: /details/",
      "Disallow: /signin",
      "Disallow: /signup",
      "Disallow: /import",
      "Disallow: /settings",
      "Disallow: /profile",
      "Disallow: /calendar",
      // the site owner's own pages
      "Disallow: /reviews/",
      "Disallow: /after-the-anime/review",
      "Disallow: /sales/",
      "Disallow: /owner",
      // never /api/: search engines fetch the price data from it to draw
      // the pages they index
      "",
      // SEO tools' crawlers: they sell what they collect, bring no readers,
      // and Ahrefs' alone was most of the site's traffic (Dec 2026). Each
      // follows robots.txt. Search engines and link previews aren't touched
      "User-agent: AhrefsBot",
      "User-agent: SemrushBot",
      "User-agent: MJ12bot",
      "Disallow: /",
      "",
      // Apple's AI training only. Applebot itself (Siri, Spotlight, Safari
      // Suggestions) still reads the site: this one never sends readers
      "User-agent: Applebot-Extended",
      "Disallow: /",
      "",
    ];
    if (apiUrl)
      lines.push(`Sitemap: ${apiUrl.replace(/\/+$/, "")}/sitemap.xml`);
    this.emitFile({
      type: "asset",
      fileName: "robots.txt",
      source: `${lines.join("\n")}\n`,
    });
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "./", "VITE_");
  return {
    plugins: [react(), tailwindcss(), robots(env.VITE_API_URL)],
    envDir: "./",
    // every built file, listed: the service worker keeps them all, so the
    // installed app opens any page offline (public/sw.js keepAllAssets)
    build: { manifest: "asset-manifest.json" },
  };
});
