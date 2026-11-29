// The genre of a series the Add page matched on AniList: asked of the
// server, which keeps the one rule (lib/anilist.ts stays free of the API, so
// the import's tests can load it)
import { apiFetch } from "./api";
import type { CoverHit } from "./anilist";

// A match's genre, picked by the server's one rule (server
// util/shelf/pickGenre.ts) from what AniList says of it. "" when none fits
// or the server can't be reached: the genre stays theirs to pick
export async function genreOfHit(hit: Pick<CoverHit, "genres" | "tags">) {
  if (!hit.genres.length && !hit.tags.length) return "";
  try {
    const res = await apiFetch("/api/manga/genre", {
      method: "POST",
      body: { genres: hit.genres, tags: hit.tags },
    });
    if (!res.ok) return "";
    return ((await res.json()) as { genre?: string }).genre ?? "";
  } catch {
    return "";
  }
}
