// A volume out in Japan as the API knows it (server /prices/japan-volume):
// the series' Japanese name and the volume's ISBN, either null. For the
// stores an In Japan card offers (lib/japanStores.ts). Never fails: with no
// answer, the stores are searched by the English name
import { getJson } from "./api";

export type JapanVolumeFacts = {
  nativeName: string | null;
  isbn13: string | null;
};

export const getJapanVolume = (
  name: string,
  volume: number,
  signal?: AbortSignal,
): Promise<JapanVolumeFacts> =>
  getJson<JapanVolumeFacts>(
    `/api/prices/japan-volume?${new URLSearchParams({ name, volume: String(volume) })}`,
    signal,
  ).catch(() => ({ nativeName: null, isbn13: null }));
