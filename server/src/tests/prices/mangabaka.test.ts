// MangaBaka's answers read as our SeriesInfo (prices/sources/mangabaka.ts),
// and picked the way AniList's are (anilist.ts pickNamed). Shapes are cut
// down from real answers (Frieren, Vagabond, 2026-12-01)
import {
  asPickable,
  englishName,
  hitFacts,
  toInfo,
  type BakaSeries,
} from "../../prices/sources/mangabaka.js";
import { pickNamed } from "../../prices/sources/anilist.js";
import type { SeriesInfo } from "../../prices/types.js";

const frieren: BakaSeries = {
  id: 1995,
  type: "manga",
  state: "active",
  titles: [
    { language: "ko", traits: ["official"], title: "장송의 프리렌" },
    { language: "en", traits: [], title: "Frieren at the Funeral" },
    {
      language: "en",
      traits: ["official"],
      title: "Frieren: Beyond Journey's End",
    },
    { language: "ja-Latn", traits: ["native"], title: "Sousou no Frieren" },
    { language: "ja", traits: ["native"], title: "葬送のフリーレン" },
    { language: "ru", traits: [], title: "Фрирен" },
  ],
  popularity: { global: { current: 62 } },
  status: "releasing",
  rating: 87.0612,
  final_volume: 15,
  original_language: "ja",
  authors: ["Kanehito Yamada"],
  artists: ["Tsukasa Abe", "阿部司"],
  canonical_url: "https://mangabaka.org/manga/1995",
  anime: { exists: true },
  tags: [
    { name: "Fantasy", is_genre: true, is_spoiler: false, weight: "defining" },
    {
      name: "Adventure",
      is_genre: true,
      is_spoiler: false,
      weight: "defining",
    },
    { name: "Sci-Fi", is_genre: true, is_spoiler: false, weight: "unweighted" },
    { name: "Travel", is_genre: false, is_spoiler: false, weight: "core" },
  ],
  source: { anilist: { id: 118586 } },
};

test("reads as a SeriesInfo, in the words the site already uses", () => {
  const info = toInfo(frieren);
  expect(info).toMatchObject({
    source: "mangabaka",
    mangabakaId: 1995,
    anilistId: 118586,
    name: "Frieren: Beyond Journey's End",
    nativeName: "葬送のフリーレン",
    score: 87,
    // never MangaBaka's own rank: another scale than AniList's
    popularityRank: null,
    // only the genres it gives weight: Sci-Fi is a passing mention
    genres: ["Fantasy", "Adventure"],
    genre: "Adventure",
    status: "RELEASING",
    origin: "JP",
    // in English letters only
    authors: ["Kanehito Yamada", "Tsukasa Abe"],
    anime: { state: "ended", episodes: null },
  });
  expect(info.altNames).toEqual(
    expect.arrayContaining(["Frieren at the Funeral", "Sousou no Frieren"]),
  );
  expect(info.altNames).not.toContain("Frieren: Beyond Journey's End");
});

test("a running series has no volume count; a finished one does", () => {
  expect(toInfo(frieren).volumes).toBeNull();
  expect(toInfo({ ...frieren, status: "completed" }).volumes).toBe(15);
});

test("its own cover and blurb are never taken (its licence)", () => {
  const withPictures = {
    ...frieren,
    cover: { raw: "https://images.mangabaka.dev/x" },
    description: "MangaBaka's copy of someone's blurb",
  } as BakaSeries;
  expect(toInfo(withPictures)).toMatchObject({
    coverUrl: null,
    description: "",
  });
});

test("its anime: what was saved knows better, when it's the same entry", () => {
  const saved = {
    anilistId: 118586,
    anime: { state: "airing", episodes: 12 },
  } as SeriesInfo;
  // it only says there's an anime: the saved answer knows it's airing
  expect(toInfo(frieren, saved).anime).toEqual({
    state: "airing",
    episodes: 12,
  });
  // saved for another entry: not this one's
  expect(toInfo(frieren, { ...saved, anilistId: 1 }).anime).toEqual({
    state: "ended",
    episodes: null,
  });
  // no anime at all, whatever was saved
  expect(toInfo({ ...frieren, anime: { exists: false } }, saved).anime).toEqual(
    { state: "none", episodes: null },
  );
});

test("carries its MangaUpdates code, for the cover lookup", () => {
  expect(
    toInfo({
      ...frieren,
      source: { ...frieren.source, manga_updates: { id: "su6blie" } },
    }).mangaUpdatesId,
  ).toBe("su6blie");
  expect(toInfo(frieren).mangaUpdatesId).toBeNull();
});

test("statuses and countries in the site's words", () => {
  const as = (status: string, original_language: string) =>
    toInfo({ ...frieren, status, original_language });
  expect(as("completed", "ko")).toMatchObject({
    status: "FINISHED",
    origin: "KR",
  });
  expect(as("hiatus", "zh")).toMatchObject({ status: "HIATUS", origin: "CN" });
  expect(as("cancelled", "zh-TW")).toMatchObject({
    status: "CANCELLED",
    origin: "TW",
  });
  expect(as("upcoming", "en")).toMatchObject({
    status: "NOT_YET_RELEASED",
    origin: null,
  });
  expect(as("unknown", "ja").status).toBeNull();
});

test("a search hit's facts: only an official English name is listed", () => {
  const facts = hitFacts({
    ...frieren,
    status: "completed",
    published: { start_date: "2020-04-28" },
  });
  expect(facts).toEqual({
    name: "Frieren: Beyond Journey's End",
    novel: false,
    comic: true,
    anilistId: 118586,
    year: 2020,
    score: 87,
    volumes: 15,
    status: "FINISHED",
  });
  const unofficial = hitFacts({
    ...frieren,
    titles: frieren.titles.filter((t) => !t.traits.includes("official")),
  });
  expect(unofficial.name).toBeNull();
  expect(hitFacts({ ...frieren, type: "novel" })).toMatchObject({
    novel: true,
    comic: false,
  });
});

test("no English name: its name in English letters", () => {
  expect(englishName(frieren.titles.filter((t) => t.language !== "en"))).toBe(
    "Sousou no Frieren",
  );
});

test("picked like AniList's: the exact name beats the first hit", () => {
  const anthology = {
    ...frieren,
    id: 64805,
    titles: [
      { language: "en", traits: [], title: "Funeral Frieren Anthology" },
    ],
    popularity: { global: { current: 23189 } },
  };
  const hits = [anthology, frieren].map(asPickable);
  expect(pickNamed("Frieren: Beyond Journey's End", hits)?.hit.id).toBe(1995);
  // by another of its names
  expect(pickNamed("Sousou no Frieren", hits)?.hit.id).toBe(1995);
});

test("HUNTER×HUNTER is Hunter x Hunter, not its spin-off", () => {
  const main = {
    ...frieren,
    id: 677,
    titles: [
      { language: "en", traits: ["official"], title: "HUNTER×HUNTER" },
      { language: "ja-Latn", traits: ["native"], title: "HUNTER×HUNTER" },
    ],
    popularity: { global: { current: 24 } },
  };
  const spinOff = {
    ...frieren,
    id: 101245,
    titles: [
      {
        language: "en",
        traits: ["official"],
        title: "Hunter x Hunter: Kurapika's Memories",
      },
    ],
    popularity: { global: { current: 3091 } },
  };
  const hits = [main, spinOff].map(asPickable);
  expect(pickNamed("Hunter x Hunter", hits)?.hit.id).toBe(677);
  expect(toInfo(main, null, "Hunter x Hunter").name).toBe("Hunter x Hunter");
});

test("a name in capitals reads in normal capitals", () => {
  const caps = (title: string) => [
    { language: "en", traits: ["official"], title },
  ];
  expect(englishName(caps("FAIRY TAIL"))).toBe("Fairy Tail");
  expect(englishName(caps("ONE-PUNCH MAN"))).toBe("One-Punch Man");
  // another of its names already written that way
  expect(
    englishName([
      ...caps("DRAGON BALL SUPER"),
      { language: "en", traits: [], title: "Dragon Ball Super" },
    ]),
  ).toBe("Dragon Ball Super");
});

test("the name it was searched by stays its name", () => {
  const titles = [
    { language: "en", traits: ["official"], title: "Blue Box Briefing" },
    { language: "en", traits: [], title: "The First Train at Dawn" },
  ];
  expect(englishName(titles, "The First Train at Dawn")).toBe(
    "The First Train at Dawn",
  );
  expect(englishName(titles, "Something Else")).toBe("Blue Box Briefing");
});
