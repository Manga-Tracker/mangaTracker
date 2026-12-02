// Kitsu's banner for an AniList show (prices/sources/kitsu.ts). Kitsu's
// answer is faked, cut down from a real one (Jujutsu Kaisen, 2026-12-02)
import { jest } from "@jest/globals";
import { firstKitsuBanner, kitsuBanner } from "../../prices/sources/kitsu.js";

const ORIGINAL =
  "https://media.kitsu.app/anime/46231/cover_image/3889183203c74864e499990fce30cadf.jpg";
const answer = (original: string | null) =>
  new Response(
    JSON.stringify({
      data: [{ type: "mappings" }],
      included: [
        { type: "anime", attributes: { coverImage: original && { original } } },
      ],
    }),
    { status: 200 },
  );
const fetchMock = jest.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
});

test("asks by AniList's id, and takes its full-size picture", async () => {
  fetchMock.mockResolvedValueOnce(answer(ORIGINAL));
  expect(await kitsuBanner(113415)).toBe(ORIGINAL);
  const asked = new URL(String(fetchMock.mock.calls[0]![0]));
  expect(asked.searchParams.get("filter[externalSite]")).toBe("anilist/anime");
  expect(asked.searchParams.get("filter[externalId]")).toBe("113415");
});

test("none, a picture elsewhere, a failure or an error: null", async () => {
  fetchMock.mockResolvedValueOnce(answer(null));
  expect(await kitsuBanner(1)).toBeNull();
  fetchMock.mockResolvedValueOnce(answer("https://evil.example/small.jpg"));
  expect(await kitsuBanner(1)).toBeNull();
  fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }));
  expect(await kitsuBanner(1)).toBeNull();
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  expect(await kitsuBanner(1)).toBeNull();
});

test("the first show with one, two asked at most", async () => {
  fetchMock
    .mockResolvedValueOnce(answer(null))
    .mockResolvedValueOnce(answer(ORIGINAL));
  expect(await firstKitsuBanner([3, 2, 1])).toBe(ORIGINAL);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(answer(null));
  expect(await firstKitsuBanner([3, 2, 1])).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(await firstKitsuBanner([])).toBeNull();
});
