// The one genre a series shows, from what AniList says of it: its genres
// and tags, matched to ours (client lib/content/genres.ts). The only copy:
// the Add page, scans, imports and the series pages all take it from here
// (AniList's answers carry it: prices/sources/anilist.ts)

// AniList tags that name one of our genres outright. AniList tags almost
// everything with something, so most need a high rank (0-100) to count;
// the ones that define a series whenever they show up get a lower bar
export type Tag = { name: string; rank: number; isMediaSpoiler: boolean };

const TAG_GENRES: Record<string, { genre: string; minRank: number }> = {
  Isekai: { genre: "Isekai", minRank: 65 },
  Food: { genre: "Gourmet", minRank: 75 },
  Cooking: { genre: "Gourmet", minRank: 75 },
  Superhero: { genre: "Superhero", minRank: 80 },
  Cyberpunk: { genre: "Cyberpunk", minRank: 90 },
  Steampunk: { genre: "Steampunk", minRank: 90 },
  "Post-Apocalyptic": { genre: "Post-Apocalyptic", minRank: 90 },
  Dystopian: { genre: "Dystopian", minRank: 90 },
  Military: { genre: "Military", minRank: 90 },
  Historical: { genre: "Historical", minRank: 90 },
  "Female Harem": { genre: "Harem", minRank: 90 },
  "Male Harem": { genre: "Harem", minRank: 90 },
};

// AniList genres in the order we'd rather show them, the broad ones last
const GENRE_PRIORITY: [anilist: string, ours: string][] = [
  ["Mahou Shoujo", "Magical Girl"],
  ["Mecha", "Mecha"],
  ["Sports", "Sports"],
  ["Horror", "Horror"],
  ["Mystery", "Mystery"],
  ["Sci-Fi", "Sci-Fi"],
  ["Thriller", "Thriller"],
  ["Supernatural", "Supernatural"],
  // under those: a mystery or a sci-fi with a love story in it is still a
  // mystery (Detective Conan) or sci-fi (Dandadan). Above Slice of Life, so
  // a romance led by its love story stays Romance (Kaguya-sama)
  ["Romance", "Romance"],
  ["Slice of Life", "Slice of Life"],
  ["Adventure", "Adventure"],
  ["Action", "Action"],
  ["Comedy", "Comedy"],
  ["Fantasy", "Fantasy"],
  ["Drama", "Drama"],
  ["Ecchi", "Ecchi"],
];

// picks the one genre from lib/content/genres.ts that best describes an AniList entry
export function pickGenre(genres: string[] = [], tags: Tag[] = []) {
  const has = (g: string) => genres.includes(g);
  if (has("Mahou Shoujo")) return "Magical Girl";

  const isekai = tags.find((t) => t.name === "Isekai");
  if (isekai && isekai.rank >= TAG_GENRES.Isekai!.minRank) return "Isekai";

  if (has("Fantasy") && has("Horror")) return "Dark Fantasy";
  if (has("Psychological") && has("Thriller")) return "Psychological Thriller";

  // otherwise the strongest qualifying tag wins
  const tagHit = tags
    .filter(
      (t) =>
        !t.isMediaSpoiler &&
        TAG_GENRES[t.name] !== undefined &&
        t.rank >= TAG_GENRES[t.name]!.minRank,
    )
    .sort((x, y) => y.rank - x.rank)[0];
  if (tagHit) return TAG_GENRES[tagHit.name]!.genre;

  const genreHit = GENRE_PRIORITY.find(([g]) => has(g));
  return genreHit ? genreHit[1] : "";
}

// a saved answer's genre: the one picked with its tags, or, for a row saved
// before that, picked from its genres alone
export const genreOf = (info: { genres?: string[]; genre?: string }) =>
  info.genre ?? pickGenre(info.genres ?? []);
