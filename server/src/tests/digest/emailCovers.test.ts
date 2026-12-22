// The covers in our emails (src/digest/emailCovers.ts)
import { applySetting } from "../../owner/siteSettings.js";
import { drawnCover } from "../../digest/drawnCover.js";
import { backMail, digestMail } from "../../digest/digestEmail.js";
import {
  emailCover,
  seriesCoversOf,
  withWorkingCovers,
} from "../../digest/emailCovers.js";
import { backlogOf } from "../../digest/lifeRules.js";
import {
  releaseNews,
  type DigestSeries,
  type ReleaseItem,
} from "../../digest/digestRules.js";
import { site } from "../../util/email/site.js";

const OWN = "/api/prices/cover/9798888779453";
const SERIES = "https://example.com/myther.jpg";
const reader = { username: "collector", code: "abcdefghijklmnopqrstuvwxyz" };
const myther: ReleaseItem = {
  key: "soon:1:2",
  kind: "soon",
  mangaId: 1,
  series: "Myther",
  book: "Vol. 2",
  day: "2027-03-23",
};
const yes = async () => true;
const no = async () => false;

test("our own cover is written out in full, others are left as they are", () => {
  expect(emailCover(OWN)).toBe(`${site()}${OWN}`);
  expect(emailCover(SERIES)).toBe(SERIES);
  for (const bad of [null, undefined, "", "http://a.com/b.jpg", "/api/auth/me"])
    expect(emailCover(bad)).toBeNull();
});

test("both emails show a volume's own cover", () => {
  const src = `<img src="${site()}${OWN}"`;
  const weekly = digestMail(reader, {
    out: [],
    soon: [{ ...myther, coverUrl: OWN }],
    drops: [],
  });
  expect(weekly.html).toContain(src);
  const back = backMail(reader, [
    { mangaId: 1, series: "Myther", from: 2, to: 2, coverUrl: OWN },
  ]);
  expect(back.html).toContain(src);
});

const ENGLISH = "/api/prices/cover/series?name=Myther&w=220";
const viaUs = (url: string) =>
  `/api/prices/cover/series?u=${encodeURIComponent(url)}&w=220`;
const ANILIST =
  "https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx1.jpg";

test("the book's own cover, by its ISBN, then each of the series', then none", async () => {
  const item: ReleaseItem = {
    ...myther,
    isbn13: "9798888779453",
    seriesCovers: [ENGLISH, SERIES],
  };
  const covers = async (loads: (path: string) => Promise<boolean>) => {
    const [got] = await withWorkingCovers([item], loads);
    return [got!.coverUrl, got!.seriesCoverUrl];
  };
  expect(await covers(yes)).toEqual([OWN, null]);
  expect(await covers(async (path) => path === ENGLISH)).toEqual([
    null,
    ENGLISH,
  ]);
  expect(await covers(no)).toEqual([null, SERIES]);
  const [bare] = await withWorkingCovers([myther], no);
  expect(bare).toMatchObject({ coverUrl: null, seriesCoverUrl: null });
});

test("a series' covers: English by either name, then theirs, then the saved one", () => {
  expect(
    seriesCoversOf({
      names: ["Myther", "Myther (Official)"],
      theirs: "https://example.com/mine.jpg",
      catalog: ANILIST,
    }),
  ).toEqual([
    ENGLISH,
    "/api/prices/cover/series?name=Myther%20(Official)&w=220",
    "https://example.com/mine.jpg",
    viaUs(ANILIST),
  ]);
  // the same name and cover twice are asked once; what can't be shown isn't
  expect(
    seriesCoversOf({
      names: ["Myther", "Myther"],
      theirs: ANILIST,
      catalog: ANILIST,
    }),
  ).toEqual([ENGLISH, viaUs(ANILIST)]);
  expect(
    seriesCoversOf({ names: ["Myther", null], theirs: "http://a.com/b.jpg" }),
  ).toEqual([ENGLISH]);
});

test("the series' cover carries the volume's number", () => {
  const { html } = digestMail(reader, {
    out: [],
    soon: [{ ...myther, seriesCoverUrl: ENGLISH }],
    drops: [],
  });
  expect(html).toContain(
    `background="${site()}${ENGLISH.replace("&", "&amp;")}"`,
  );
  expect(html).toContain(">Vol.</span> 2</span>");
});

test("the covers wear the site's stamps: the volume's tab, and Out! once it's out", () => {
  const html = (over: Partial<ReleaseItem>) =>
    digestMail(reader, {
      out: over.kind === "out" ? [{ ...myther, ...over }] : [],
      soon: over.kind === "out" ? [] : [{ ...myther, ...over }],
      drops: [],
    }).html;
  expect(html({ coverUrl: OWN })).not.toContain(">Out!</span>");
  expect(html({ kind: "out", coverUrl: OWN })).toContain(">Out!</span>");
  expect(html({ book: "VIZBIG 12" })).toContain(">VIZBIG</span> 12</span>");
  // a long name leaves the tab its number, and is still said beside it
  const long = html({ book: "Collector's Edition 3" });
  expect(long).not.toContain("Edition</span> 3</span>");
  expect(long).toContain("Collector's Edition 3</span>");
});

test("a dead cover on a catalog's server gives way to the next one", async () => {
  const kitsu = "https://media.kitsu.app/manga/poster_images/1/small.jpg";
  const item = { seriesCovers: [kitsu, ENGLISH] };
  const [got] = await withWorkingCovers([item], async (url) => url !== kitsu);
  expect(got).toMatchObject({ seriesCoverUrl: ENGLISH });
});

test("a book of theirs picked as the series' cover stays their pick", () => {
  expect(seriesCoversOf({ names: ["Myther"], theirs: OWN })).toEqual([
    OWN,
    ENGLISH,
  ]);
});

test("Outlook, which shows no background picture, gets the drawn cover", () => {
  const { html } = digestMail(reader, {
    out: [],
    soon: [{ ...myther, seriesCoverUrl: ENGLISH }],
    drops: [],
  });
  // (the first of them is the page's own width)
  const [, cover] = html.matchAll(/<!--\[if mso\]>(.*?)<!\[endif\]-->/gs);
  const outlook = cover![1]!;
  expect(outlook).toContain(">Myther</td>");
  expect(outlook).not.toContain("background=");
});

test("a name too long for the room left is cut shorter, at a word", () => {
  const name = "That Time I Got Reincarnated as a Slime";
  const roomy = drawnCover(name).title;
  const tight = drawnCover(name, { stamped: true, novel: true }).title;
  expect(tight.length).toBeLessThan(roomy.length);
  expect(tight).toMatch(/\w…$/);
  expect(name.startsWith(tight.slice(0, -1))).toBe(true);
});

test("only our own cover routes are ever asked", async () => {
  const asked: string[] = [];
  await withWorkingCovers(
    [
      { seriesCovers: ["/api/owner/stats", "https://10.0.0.1/y.jpg"] },
      { isbn13: "9798888779453", seriesCovers: [ENGLISH] },
    ],
    async (path) => {
      asked.push(path);
      return false;
    },
  );
  expect(asked.sort()).toEqual([OWN, ENGLISH].sort());
});

test("a release and a backlog line carry their series' covers", () => {
  const series: DigestSeries = {
    mangaId: 1,
    name: "Myther",
    seriesCovers: [ENGLISH],
    readVolume: null,
    owned: [1],
    volumes: [
      {
        volume: 2,
        title: "Myther 2",
        isbn13: "9798888779453",
        published: "2027-03-23",
        coverUrl: OWN,
      },
    ],
    line: null,
    seenVolume: null,
    hiddenVolumes: [],
  };
  const carried = { isbn13: "9798888779453", seriesCovers: [ENGLISH] };
  expect(releaseNews([series], "2027-03-01").soon[0]).toMatchObject(carried);
  expect(backlogOf([series], "2027-04-01")[0]).toMatchObject(carried);
});

test("with no cover at all, the site's drawn one, lettered with the series", () => {
  const { html } = digestMail(reader, {
    out: [],
    soon: [{ ...myther, series: "Tom & <Jerry>" }],
    drops: [],
  });
  const drawn = drawnCover("Tom & <Jerry>");
  expect(html).toContain(`bgcolor="${drawn.tint}"`);
  expect(html).toContain(">Tom &amp; &lt;Jerry&gt;</span>");
  // the same series always looks the same, its light novel with it
  expect(drawnCover("Overlord Light Novel")).toEqual({
    ...drawnCover("overlord"),
    title: "Overlord",
  });
  // a long word is lettered smaller, to stay on one line
  expect(drawnCover("Reincarnated").size).toBeLessThan(
    drawnCover("Moon Diner").size,
  );
  // a long name is cut at a word
  const long = drawnCover(
    "Reincarnated as the Daughter of the Legendary Hero",
  ).title;
  expect(long).toBe("Reincarnated as the Daughter of the…");
});

test("a light novel says so on its cover's foot, in the subject and in the text", () => {
  const manga = { ...myther, series: "Overlord", kind: "out" as const };
  const novel = { ...manga, novel: true };
  const mail = digestMail(reader, { out: [novel, manga], soon: [], drops: [] });
  // the novel's line alone
  expect(mail.html.match(/>Novel<\/td>/g)).toHaveLength(1);
  expect(mail.html.match(/>Light Novel<\/span>/g)).toHaveLength(1);
  expect(mail.subject).toBe("Overlord (novel) Vol. 2 is out, and 1 more");
  expect(mail.text).toContain("Overlord (novel) Vol. 2. Out");
  expect(mail.text).toContain("\nOverlord Vol. 2. Out");
  // a name that says it already isn't told twice
  const named = { ...novel, series: "Overlord Light Novel" };
  expect(
    digestMail(reader, { out: [named], soon: [], drops: [] }).subject,
  ).toBe("Overlord Light Novel Vol. 2 is out");
  // however they typed it
  expect(
    digestMail(reader, {
      out: [{ ...novel, series: "Overlord (Light Novel)" }],
      soon: [],
      drops: [],
    }).subject,
  ).toBe("Overlord (Light Novel) Vol. 2 is out");
  // Outlook's plain picture has it under the cover
  const own = digestMail(reader, {
    out: [{ ...novel, coverUrl: OWN }],
    soon: [],
    drops: [],
  });
  expect(own.html.match(/>Novel<\/td>/g)).toHaveLength(2);
});

test("the fullest email is whole in Gmail, which cuts one short at 102 KB", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const many = Array.from({ length: 12 }, (_, i) => ({
    ...myther,
    key: `${i}`,
    isbn13: "9798888779453",
    novel: true,
    series: "That Time I Got Reincarnated as a Slime",
    seriesCoverUrl: ENGLISH,
  }));
  const price = {
    isbn13: "9798888779453",
    title: "That Time I Got Reincarnated as a Slime, Vol. 12",
    cents: 999,
    store: "Better World Books",
    // each price is pictured too (the longest kind of cover: its own)
    coverUrl: OWN,
  };
  const { html } = digestMail(reader, {
    out: many.map((m) => ({ ...m, kind: "out" as const })),
    soon: many,
    drops: many.map((m) => ({
      ...price,
      key: m.key,
      kind: "drop" as const,
      usualCents: 1499,
    })),
    targets: many.map((m) => ({
      ...price,
      key: m.key,
      targetCents: 1000,
      used: true,
    })),
  });
  applySetting("MAILING_ADDRESS", null);
  // with room to spare: a real reader's names and links run longer
  expect(Buffer.byteLength(html)).toBeLessThan(99 * 1024);
});
