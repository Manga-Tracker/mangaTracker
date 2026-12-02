// Kitsu, for an anime's banner (anilist.ts withBestBanner): its full-size
// picture, about 3.3 to 4.1:1, shows more of the show's art than AniList's
// banners, which are all cut to the same thin 1900x400 strip. Asked by
// AniList's own id for the show (Kitsu keeps a list of them), so it's always
// the same show, never a guess by name. Its free API needs no key; asked
// one at a time, a second apart (util/politeFetch.ts)
import { politeFetch } from "../../util/politeFetch.js";
import { isKitsuBanner } from "../coverHosts.js";

const KITSU = "https://kitsu.io/api/edge";
const ASK_MS = 4000;

type Mapping = {
  included?: {
    type: string;
    attributes?: { coverImage?: { original?: string | null } | null };
  }[];
};

// The wide picture Kitsu has for that AniList show, at its full size (its
// "small" and "large" sizes are cut to 4.2:1; we resize it ourselves), or
// null when it has none, doesn't know the show, or can't be asked. Never
// throws: a banner is a nice-to-have
export async function kitsuBanner(aniListAnimeId: number) {
  const asked = new URLSearchParams({
    "filter[externalSite]": "anilist/anime",
    "filter[externalId]": String(aniListAnimeId),
    include: "item",
    "fields[anime]": "coverImage",
  });
  try {
    const res = await politeFetch(`${KITSU}/mappings?${asked}`, {
      headers: { Accept: "application/vnd.api+json" },
      timeoutMs: ASK_MS,
    });
    if (!res.ok) return null;
    const answer = (await res.json()) as Mapping;
    const anime = answer.included?.find((item) => item.type === "anime");
    const url = anime?.attributes?.coverImage?.original ?? null;
    return isKitsuBanner(url) ? url : null;
  } catch {
    return null;
  }
}

// The first of these shows (best-known first, anilist.ts bannerShowIds)
// that Kitsu has a banner for, at most `tries` asked
export async function firstKitsuBanner(aniListAnimeIds: number[], tries = 2) {
  for (const id of aniListAnimeIds.slice(0, tries)) {
    const url = await kitsuBanner(id);
    if (url) return url;
  }
  return null;
}
