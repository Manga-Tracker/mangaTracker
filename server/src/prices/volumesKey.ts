// The key a series' saved volume list is stored under (series_volumes). The
// version changes when the rules for which books belong change, so lists built
// by older rules are left behind and each series is looked up afresh once.
// v3: light novels told apart from the manga (see lightNovel.ts)
// v5: self-published books left out; Japanese-titled English editions and
// books holding several volumes ("Vinland Saga, Book 9") found
import { createHash } from "node:crypto";
import { seriesOf } from "./stores/match.js";

// v10: Google Books fills in new and upcoming volumes, and their dates
export const VOLUMES_KEY_VERSION = "v10:";

// The column holds 200 letters, and the longest key is a name plus
// ":editions:store" (199 at most: no longer suffix fits). A light novel's name can run past that ("My Party Tried
// to Kill Me, But Thanks to an Infinite Gacha I Got LVL 9999 Friends and Am
// Out For Revenge…"), and its list could never be saved, so it was looked
// up afresh on every visit. Such a name is cut short and ended with a hash of
// the whole of it, so two long names that start alike still differ
const LONGEST_NAME = 180;
const KEPT = 168;
const fitted = (series: string) =>
  series.length <= LONGEST_NAME
    ? series
    : `${series.slice(0, KEPT)}~${createHash("sha256").update(series).digest("hex").slice(0, 10)}`;

export const volumesKey = (name: string) =>
  VOLUMES_KEY_VERSION + fitted(seriesOf(name));
// a series' saved edition lines (editionSource.ts), beside its other lists:
// here so the singles list (seriesService.ts) can read them without
// importing the editions code
export const editionsKey = (name: string) => volumesKey(name) + ":editions";
