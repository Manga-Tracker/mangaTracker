// How a Japanese volume's ISBN is looked up (prices/japan/japaneseIsbn.ts):
// kept answers first, a manga and its novel kept apart, one lookup for the
// same volume at a time, at most 3 waiting, the catalogue asked one request
// at a time, a rest after the catalogue
// fails (and not after a database slip). No site is called: the catalogue
// is a fake whose answers the tests hold back and let go, and the database
// a map. The order matters: the last test leaves the catalogue resting
import { jest } from "@jest/globals";

type Row = {
  nativeName: string;
  volume: number;
  novel: boolean;
  isbn13: string | null;
  askedAt: Date;
};
type Key = { nativeName: string; volume: number; novel: boolean };
const rows = new Map<string, Row>();
const idOf = (k: Key) => `${k.nativeName}|${k.volume}|${k.novel}`;
let saveFails = false;

// each catalogue request waits until the test answers it
type Pending = { url: string; answer: (xml: string | Error) => void };
const pending: Pending[] = [];
jest.unstable_mockModule("../../util/politeFetch.js", () => ({
  politeFetch: (url: string) =>
    new Promise((resolve, reject) => {
      pending.push({
        url,
        answer: (xml) =>
          xml instanceof Error
            ? reject(xml)
            : resolve(new Response(xml, { status: 200 })),
      });
    }),
}));
jest.unstable_mockModule("../../config/prisma.js", () => ({
  prisma: {
    japaneseVolume: {
      findUnique: async ({
        where,
      }: {
        where: { nativeName_volume_novel: Key };
      }) => rows.get(idOf(where.nativeName_volume_novel)) ?? null,
      upsert: async ({
        where,
        create,
      }: {
        where: { nativeName_volume_novel: Key };
        create: Key & { isbn13: string | null };
      }) => {
        if (saveFails) throw new Error("pool timeout");
        const row = { ...create, askedAt: new Date() };
        rows.set(idOf(where.nativeName_volume_novel), row);
        return row;
      },
    },
  },
}));
const { japaneseIsbn } = await import("../../prices/japan/japaneseIsbn.js");

// the catalogue's answer: one book, a manga or a novel
const catalogue = (isbn: string, volume: number, ndc = "726.1") => `<rss>
<item><dc:title>薬屋のひとりごと</dc:title><dcndl:volume>${volume}</dcndl:volume>
<dc:identifier xsi:type="dcndl:ISBN">${isbn}</dc:identifier>
<dc:subject xsi:type="dcndl:NDC10">${ndc}</dc:subject>
<dcndl:publicationPlace>JP</dcndl:publicationPlace></item></rss>`;
// lets the queued requests start
const settle = () => new Promise((r) => setTimeout(r, 0));
// the next request the catalogue gets, once the one before has ended
async function nextRequest() {
  for (let i = 0; i < 20 && !pending.length; i++) await settle();
  return pending.shift()!;
}

beforeEach(() => {
  rows.clear();
  pending.length = 0;
  saveFails = false;
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("an answer is kept: the catalogue isn't asked twice", async () => {
  const first = japaneseIsbn("薬屋のひとりごと", 1);
  await settle();
  pending.shift()!.answer(catalogue("9780000000011", 1));
  expect(await first).toBe("9780000000011");
  expect(await japaneseIsbn("薬屋のひとりごと", 1)).toBe("9780000000011");
  expect(pending).toHaveLength(0);
});

test("a manga and its novel with one name keep their own ISBNs", async () => {
  const novel = japaneseIsbn("薬屋のひとりごと", 2, true);
  await settle();
  pending.shift()!.answer(catalogue("9780000000028", 2, "913.6"));
  expect(await novel).toBe("9780000000028");
  // the manga isn't given the novel's: it asks for its own
  const manga = japaneseIsbn("薬屋のひとりごと", 2);
  await settle();
  expect(pending).toHaveLength(1);
  pending.shift()!.answer(catalogue("9780000000035", 2));
  expect(await manga).toBe("9780000000035");
});

test("the same volume asked twice at once: one lookup, one answer", async () => {
  const a = japaneseIsbn("薬屋のひとりごと", 3);
  const b = japaneseIsbn("薬屋のひとりごと", 3);
  await settle();
  expect(pending).toHaveLength(1);
  pending.shift()!.answer(catalogue("9780000000042", 3));
  expect(await a).toBe("9780000000042");
  expect(await b).toBe("9780000000042");
});

test("one request at a time; past 3 lookups the rest answer at once", async () => {
  const asked = [4, 5, 6].map((v) => japaneseIsbn("薬屋のひとりごと", v));
  await settle();
  // a fourth: no wait in line, no ISBN (the stores are searched instead)
  expect(await japaneseIsbn("薬屋のひとりごと", 7)).toBeNull();
  // the catalogue gets one at a time: the next goes once this one's answered
  for (const [i, volume] of [4, 5, 6].entries()) {
    expect(pending).toHaveLength(1);
    (await nextRequest()).answer(catalogue(`978000000010${i}`, volume));
    await settle();
  }
  expect(await Promise.all(asked)).toEqual([
    "9780000000100",
    "9780000000101",
    "9780000000102",
  ]);
  // the slots are free again
  const next = japaneseIsbn("薬屋のひとりごと", 7);
  (await nextRequest()).answer(catalogue("9780000000059", 7));
  expect(await next).toBe("9780000000059");
});

test("a database slip still gives the answer, and doesn't rest the catalogue", async () => {
  saveFails = true;
  const answer = japaneseIsbn("薬屋のひとりごと", 8);
  await settle();
  pending.shift()!.answer(catalogue("9780000000066", 8));
  expect(await answer).toBe("9780000000066");
  // not kept, so asked again; and the catalogue is asked at once
  saveFails = false;
  const again = japaneseIsbn("薬屋のひとりごと", 8);
  await settle();
  expect(pending).toHaveLength(1);
  pending.shift()!.answer(catalogue("9780000000066", 8));
  expect(await again).toBe("9780000000066");
});

// last: it leaves the catalogue resting for the rest of this file
test("the catalogue failing rests it: the next ones aren't asked", async () => {
  const failed = japaneseIsbn("薬屋のひとりごと", 9);
  await settle();
  pending.shift()!.answer(new Error("NDL Search: 503"));
  expect(await failed).toBeNull();
  expect(await japaneseIsbn("薬屋のひとりごと", 10)).toBeNull();
  expect(pending).toHaveLength(0);
});
