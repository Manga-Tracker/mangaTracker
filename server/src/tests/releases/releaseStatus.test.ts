import {
  chapterToSave,
  getReleaseStatus,
  placeFor,
  readReleaseSettings,
  validReleaseSettings,
  type ReleaseSettings,
} from "../../util/releases/releaseStatus.js";
import type { FormatedDates } from "../../util/releases/volumeDataFormatter.js";

const english = (...volumes: (number | null)[]) =>
  volumes.map((volume) => ({ volume }));

const chapter = (chapterNumber: string | null) =>
  ({
    chapter: { latestReleased: { chapterNumber, releaseDate: "Today" } },
  }) as FormatedDates;

const owns = (volumesOwned: number | null) => ({
  volumesOwned,
  bookmark: null,
});
const readTo = (bookmark: number | null) => ({ volumesOwned: null, bookmark });

const volumesOnly = (englishVolumes: { volume: number | null }[]) => ({
  dates: null,
  englishVolumes,
});
const chaptersOnly = (dates: FormatedDates | null) => ({
  dates,
  englishVolumes: [],
});

// a reader who asked for every next volume, however far behind
const EVERY_NEXT: ReleaseSettings = {
  volumes: { mode: "next", within: 3 },
  chapters: { mode: "within", within: 3 },
};

// a reader who asked to hear of a volume only once they're nearly caught up
const WITHIN_3: ReleaseSettings = {
  volumes: { mode: "within", within: 3 },
  chapters: { mode: "within", within: 3 },
};

test("asked for, a volume is listed only once they're within a few of the newest", () => {
  const out = volumesOnly(english(13, 14, 15, 16, 17, 18, 19, 20));
  // seven behind: not listed
  expect(getReleaseStatus(owns(13), out, WITHIN_3).hasNewVolume).toBe(false);
  // the next one is still known, for the series' own page
  expect(getReleaseStatus(owns(13), out, WITHIN_3).nextVolume).toBe(14);
  // three behind or fewer: listed
  expect(getReleaseStatus(owns(17), out, WITHIN_3).hasNewVolume).toBe(true);
  expect(getReleaseStatus(owns(19), out, WITHIN_3).hasNewVolume).toBe(true);
  expect(getReleaseStatus(owns(20), out, WITHIN_3).hasNewVolume).toBe(false);
});

test("by default the next volume is listed, however far behind", () => {
  const out = volumesOnly(english(13, 14, 15, 16, 17, 18, 19, 20));
  expect(getReleaseStatus(owns(13), out).hasNewVolume).toBe(true);
  expect(getReleaseStatus(owns(13), out).nextVolume).toBe(14);
});

test("asked for, the new volume is the next one they can buy, however far behind", () => {
  const out = volumesOnly(english(13, 14, 15, 20));
  const on13 = getReleaseStatus(owns(13), out, EVERY_NEXT);
  expect(on13.hasNewVolume).toBe(true);
  expect(on13.nextVolume).toBe(14);
  // the catalog can have gaps
  expect(getReleaseStatus(owns(15), out).nextVolume).toBe(20);
  expect(getReleaseStatus(owns(20), out).hasNewVolume).toBe(false);
  expect(getReleaseStatus(owns(20), out).nextVolume).toBeNull();
});

test("a blank on the shelf can't say they've caught up", () => {
  expect(
    getReleaseStatus(owns(null), volumesOnly(english(25))).hasNewVolume,
  ).toBe(false);
  expect(
    getReleaseStatus(readTo(null), chaptersOnly(chapter("250"))).hasNewChapter,
  ).toBe(false);
});

test("no English volumes means no new volume", () => {
  expect(getReleaseStatus(owns(3), volumesOnly([])).hasNewVolume).toBe(false);
});

test("the highest numbered English volume counts, in any order", () => {
  const status = getReleaseStatus(owns(9), volumesOnly(english(10, null, 2)));
  expect(status.latestVolume).toBe(10);
});

test("the next chapter shows once they're within 3 of the latest", () => {
  const out = chaptersOnly(chapter("250"));
  const near = getReleaseStatus(readTo(247), out);
  expect(near.hasNewChapter).toBe(true);
  expect(near.nextChapter).toBe(248);
  expect(getReleaseStatus(readTo(249), out).nextChapter).toBe(250);
  expect(getReleaseStatus(readTo(246), out).hasNewChapter).toBe(false);
  expect(getReleaseStatus(readTo(203), out).hasNewChapter).toBe(false);
  expect(getReleaseStatus(readTo(250), out).hasNewChapter).toBe(false);
  expect(getReleaseStatus(readTo(251), out).hasNewChapter).toBe(false);
  expect(
    getReleaseStatus(readTo(203), chaptersOnly(chapter(null))).hasNewChapter,
  ).toBe(false);
});

test("half chapters count, and the next one never passes the latest", () => {
  const status = getReleaseStatus(readTo(250), chaptersOnly(chapter("250.5")));
  expect(status.hasNewChapter).toBe(true);
  expect(status.nextChapter).toBe(250.5);
});

test("a finished series still shows the next chapter to a reader behind", () => {
  const dates = { ...chapter("201"), seriesFinished: true } as FormatedDates;
  // (set to every series, as "Every series" saves it: the default only
  // lists those within 3)
  const everySeries: ReleaseSettings = {
    volumes: { mode: "next", within: 1 },
    chapters: { mode: "next", within: 3 },
  };
  const behind = getReleaseStatus(readTo(38), chaptersOnly(dates), everySeries);
  expect([behind.chapterListed, behind.nextChapter]).toEqual([true, 39]);
  // caught up with a finished series: nothing to show
  expect(getReleaseStatus(readTo(201), chaptersOnly(dates)).chapterListed).toBe(
    false,
  );
});

test("a Japanese volume counts only once they've caught up with English", () => {
  const dates = {
    volume: [
      { volume: "26", releaseDate: "Today" },
      { volume: null, releaseDate: null },
    ],
  } as FormatedDates;
  const ahead = (
    owned: number | null,
    englishVolumes: { volume: number | null }[],
  ) =>
    getReleaseStatus(owns(owned), { dates, englishVolumes })
      .hasNewJapaneseVolume;
  expect(ahead(25, english(25))).toBe(true);
  expect(ahead(3, [])).toBe(true);
  expect(ahead(null, [])).toBe(false);
  expect(ahead(26, english(25))).toBe(false);
  expect(ahead(20, english(25))).toBe(false);
  expect(ahead(20, english(26))).toBe(false);
});

test("no answer from the catalog means we can't call a volume ahead of English", () => {
  const dates = {
    volume: [{ volume: "26", releaseDate: null }],
  } as FormatedDates;
  const status = getReleaseStatus(owns(3), { dates, englishVolumes: null });
  expect(status.hasNewJapaneseVolume).toBe(false);
  expect(status.hasNewVolume).toBe(false);
});

test("volumes still work when MangaDex couldn't answer", () => {
  const status = getReleaseStatus(
    { volumesOwned: 24, bookmark: 203 },
    { dates: null, englishVolumes: english(25) },
  );
  expect(status.hasNewVolume).toBe(true);
  expect(status.hasNewChapter).toBe(false);
});

describe("the panel's next volume", () => {
  const starts = [
    { volume: 1, firstChapter: 1 },
    { volume: 2, firstChapter: 10 },
    { volume: 3, firstChapter: 19 },
  ];
  const status = (
    volumesOwned: number | null,
    bookmark: number | null,
    latest: number,
  ) =>
    getReleaseStatus(
      { volumesOwned, bookmark },
      {
        dates: { volumeStarts: starts } as FormatedDates,
        englishVolumes: english(latest),
      },
    );

  test("shows only when they're on the volume before the newest", () => {
    expect(status(13, null, 14).isNextVolumeOut).toBe(true);
    expect(status(14, null, 14).isNextVolumeOut).toBe(false);
    expect(status(12, null, 14).isNextVolumeOut).toBe(false);
    // the New tab lists the next volume whatever the newest is
    expect(status(12, null, 14).hasNewVolume).toBe(true);
    expect(status(12, null, 14).nextVolume).toBe(14);
  });

  test("the volume their next chapter is in, for a reader who owns none", () => {
    // on chapter 9, the last of vol. 1: chapter 10 starts vol. 2
    expect(status(null, 9, 3).nextChapterVolume).toBe(2);
    // on chapter 12: chapter 13 is still in vol. 2
    expect(status(null, 12, 3).nextChapterVolume).toBe(2);
    // no chapter saved: nothing to go by
    expect(status(null, null, 3).nextChapterVolume).toBeNull();
  });

  test("works out where they are from their chapter", () => {
    // on chapter 12, in vol. 2 (10 to 18): vol. 2 is the book they need, so
    // vol. 1 is done
    const fromChapter = status(null, 12, 3);
    expect(fromChapter.currentVolume).toBe(1);
    expect(fromChapter.nextChapterVolume).toBe(2);
    expect(status(null, 12, 2).isNextVolumeOut).toBe(true);
    // on the last chapter of vol. 1: the next one is vol. 2's first
    expect(status(null, 9, 3).currentVolume).toBe(1);
    // the chapters in the volume they need, beside their chapter: the
    // newest known volume has no end yet
    expect(status(null, 20, 3).nextVolumeChapters).toEqual({
      from: 19,
      to: null,
    });
  });

  test("the chapters in the volume they need", () => {
    const withAll = getReleaseStatus(
      { volumesOwned: null, bookmark: 12 },
      {
        dates: { volumeStarts: starts } as FormatedDates,
        englishVolumes: english(1, 2, 3),
      },
    );
    expect(withAll.nextVolume).toBe(2);
    expect(withAll.nextVolumeChapters).toEqual({ from: 10, to: 18 });
    // someone with books: their next book, no range
    expect(status(1, 12, 3).nextVolumeChapters).toBeNull();
  });

  test("a chapter the list can't place gives no volume, no range", () => {
    // far past vol. 3's start, with nothing known after it
    const unplaced = status(null, 60, 5);
    expect(unplaced.currentVolume).toBeNull();
    expect(unplaced.nextVolume).toBeNull();
    expect(unplaced.nextVolumeChapters).toBeNull();
  });

  test("what they own wins over their chapter", () => {
    // own 2, read past vol. 3 online: vol. 3 is still the next one for them
    expect(status(2, 500, 3).currentVolume).toBe(2);
    expect(status(2, 500, 3).isNextVolumeOut).toBe(true);
  });

  test("with nothing to go on it stays hidden", () => {
    expect(status(null, null, 3).isNextVolumeOut).toBe(false);
    expect(status(null, 0, 3).currentVolume).toBeNull();
  });
});

test("seen it hides that volume, until they've moved past it", () => {
  const out = volumesOnly(english(13, 14, 15));
  expect(
    getReleaseStatus({ ...owns(13), seenVolume: 14 }, out).hasNewVolume,
  ).toBe(false);
  const moved = getReleaseStatus({ ...owns(14), seenVolume: 14 }, out);
  expect(moved.hasNewVolume).toBe(true);
  expect(moved.nextVolume).toBe(15);
});

test("what's been hidden with seen it can still be found, until it moves on", () => {
  const out = volumesOnly(english(13, 14, 15));
  const hidden = getReleaseStatus({ ...owns(13), seenVolume: 14 }, out);
  expect(hidden.volumeListed).toBe(true);
  expect(hidden.hasNewVolume).toBe(false);
  expect(getReleaseStatus(owns(15), out).volumeListed).toBe(false);

  const chapters = chaptersOnly(chapter("250"));
  const near = getReleaseStatus({ ...readTo(249), seenChapter: 250 }, chapters);
  expect(near.chapterListed).toBe(true);
  expect(near.hasNewChapter).toBe(false);
  // too far behind to be listed at all, so there's nothing to find
  expect(
    getReleaseStatus({ ...readTo(200), seenChapter: 250 }, chapters)
      .chapterListed,
  ).toBe(false);

  const dates = {
    volume: [{ volume: "26", releaseDate: null }],
  } as FormatedDates;
  const japan = getReleaseStatus(
    { ...owns(25), seenJapanVolume: 26 },
    { dates, englishVolumes: english(25) },
  );
  expect(japan.japanListed).toBe(true);
  expect(japan.hasNewJapaneseVolume).toBe(false);
});

test("seen it on a chapter leaves volumes alone, and the other way round", () => {
  const out = { dates: chapter("100"), englishVolumes: english(25) };
  const seenChapter = getReleaseStatus(
    { volumesOwned: 24, bookmark: 99, seenChapter: 100 },
    out,
  );
  expect(seenChapter.hasNewChapter).toBe(false);
  expect(seenChapter.hasNewVolume).toBe(true);
  const seenVolume = getReleaseStatus(
    { volumesOwned: 24, bookmark: 99, seenVolume: 25 },
    out,
  );
  expect(seenVolume.hasNewChapter).toBe(true);
  expect(seenVolume.hasNewVolume).toBe(false);
});

test("seen it doesn't stop the details panel saying the next volume is out", () => {
  const status = getReleaseStatus(
    { volumesOwned: 24, bookmark: null, seenVolume: 25 },
    volumesOnly(english(24, 25)),
  );
  expect(status.hasNewVolume).toBe(false);
  expect(status.isNextVolumeOut).toBe(true);
});

test("the next volume comes with what its price page needs", () => {
  const status = getReleaseStatus(owns(13), {
    dates: null,
    englishVolumes: [
      { volume: 14, isbn13: "9780000000014", title: "Series, Vol. 14" },
      { volume: 15, isbn13: "9780000000015", title: "Series, Vol. 15" },
    ],
  });
  expect(status.nextVolumeBook).toEqual({
    isbn13: "9780000000014",
    title: "Series, Vol. 14",
  });
  expect(
    getReleaseStatus(owns(13), volumesOnly(english(14))).nextVolumeBook,
  ).toBeNull();
});

describe("each reader chooses what the New tab lists", () => {
  const settings = (
    volumes: ReleaseSettings["volumes"],
    chapters: ReleaseSettings["chapters"] = { mode: "within", within: 3 },
  ): ReleaseSettings => ({ volumes, chapters });
  const japan26 = {
    volume: [{ volume: "26", releaseDate: null }],
  } as FormatedDates;
  const out = { dates: japan26, englishVolumes: english(21, 22, 23, 24, 25) };

  test.each([
    [20, false, false],
    [22, true, false],
    // Japan's isn't next until they've caught up with English, however
    // near they are
    [23, true, false],
    [25, false, true],
  ])(
    "within 3, owning vol. %i: English %s, Japan %s",
    (owned, inEnglish, inJapan) => {
      const status = getReleaseStatus(
        owns(owned),
        out,
        settings({ mode: "within", within: 3 }),
      );
      expect(status.hasNewVolume).toBe(inEnglish);
      expect(status.hasNewJapaneseVolume).toBe(inJapan);
    },
  );

  test("just the next one: however far behind, and Japan once past English", () => {
    const status = getReleaseStatus(
      owns(20),
      out,
      settings({ mode: "next", within: 3 }),
    );
    expect(status.hasNewVolume).toBe(true);
    expect(status.nextVolume).toBe(21);
    expect(status.hasNewJapaneseVolume).toBe(false);
    expect(
      getReleaseStatus(owns(25), out, settings({ mode: "next", within: 3 }))
        .hasNewJapaneseVolume,
    ).toBe(true);
  });

  // In Japan isn't on the Volumes setting: it starts once they've caught up
  // with English, whatever the setting (a stricter one used to list more)
  test.each([
    { mode: "next", within: 1 },
    { mode: "within", within: 1 },
    { mode: "within", within: 10 },
  ] as const)("In Japan is the same with volumes set to %o", (volumes) => {
    const japanFor = (owned: number) =>
      getReleaseStatus(owns(owned), out, settings(volumes))
        .hasNewJapaneseVolume;
    expect(japanFor(20)).toBe(false);
    expect(japanFor(24)).toBe(false);
    expect(japanFor(25)).toBe(true);
  });

  test("every volume past theirs is known, for the list a card opens", () => {
    const status = getReleaseStatus(owns(20), out);
    expect(status.outVolumes.map((v) => v.volume)).toEqual([
      21, 22, 23, 24, 25,
    ]);
    // Japan's isn't next until they've caught up with English
    expect(status.hasNewJapaneseVolume).toBe(false);
    expect(getReleaseStatus(owns(25), out).outJapanVolumes).toEqual([26]);
  });

  test("a hidden next volume takes the series off the list", () => {
    const next = settings({ mode: "next", within: 3 });
    const hidden = getReleaseStatus(
      { ...owns(20), hiddenVolumes: [21] },
      out,
      next,
    );
    expect(hidden.hasNewVolume).toBe(false);
    expect(hidden.volumeListed).toBe(true);
    expect(
      getReleaseStatus({ ...owns(20), seenVolume: 21 }, out, next).hasNewVolume,
    ).toBe(false);
  });

  test("chapters have their own setting", () => {
    const far = chaptersOnly(chapter("142"));
    const withChapters = (mode: "next" | "within") =>
      settings({ mode: "next", within: 3 }, { mode, within: 5 });
    expect(
      getReleaseStatus(readTo(33), far, withChapters("within")).hasNewChapter,
    ).toBe(false);
    expect(
      getReleaseStatus(readTo(138), far, withChapters("within")).hasNewChapter,
    ).toBe(true);
    const next = getReleaseStatus(readTo(33), far, withChapters("next"));
    expect(next.hasNewChapter).toBe(true);
    expect(next.nextChapter).toBe(34);
    // hidden up to the next one, it's off the list
    expect(
      getReleaseStatus(
        { ...readTo(33), seenChapter: 34 },
        far,
        withChapters("next"),
      ).hasNewChapter,
    ).toBe(false);
  });

  test("anyone who hasn't chosen keeps the defaults", () => {
    const defaults = readReleaseSettings(undefined);
    expect(defaults.volumes).toEqual({ mode: "next", within: 1 });
    expect(defaults.chapters).toEqual({ mode: "within", within: 3 });
    expect(
      readReleaseSettings({ volumes: { mode: "nope", within: 2 } }).volumes
        .mode,
    ).toBe("next");
  });

  test("only sensible settings can be saved", () => {
    const good = {
      volumes: { mode: "within", within: 10 },
      chapters: { mode: "next", within: 50 },
    };
    expect(validReleaseSettings(good)).toEqual(good);
    // "everything as one card" isn't offered any more: saved or sent, it
    // reads as every series' next one
    expect(
      readReleaseSettings({
        volumes: { mode: "all", within: 3 },
        chapters: { mode: "all", within: 3 },
      }),
    ).toEqual({
      volumes: { mode: "next", within: 3 },
      chapters: { mode: "next", within: 3 },
    });
    expect(
      validReleaseSettings({
        ...good,
        volumes: { mode: "within", within: 11 },
      }),
    ).toBeNull();
    expect(
      validReleaseSettings({
        ...good,
        chapters: { mode: "within", within: 0 },
      }),
    ).toBeNull();
    expect(
      validReleaseSettings({ ...good, chapters: { mode: "x", within: 3 } }),
    ).toBeNull();
    expect(validReleaseSettings(null)).toBeNull();
  });
});

test("a lookup updates the saved latest chapter only when it found a different one", () => {
  expect(chapterToSave(142, null)).toBe(142);
  expect(chapterToSave(143, 142)).toBe(143);
  // a count that went down is still what the sources now say
  expect(chapterToSave(140, 142)).toBe(140);
  expect(chapterToSave(142, 142)).toBeNull();
  // found nothing: keep what we know
  expect(chapterToSave(null, 142)).toBeNull();
});

test("read by the volume: no chapter news, and the volume read stands in for a blank shelf", () => {
  const series = { volumesOwned: null, bookmark: 10, readVolume: 2 };
  const fifty = chaptersOnly(chapter("50"));
  const out = volumesOnly(english(1, 2, 3, 4));
  // by the chapter: news at 11, and the volume read says nothing
  const byChapter = placeFor({ ...series, byVolume: false }, undefined);
  expect(getReleaseStatus(byChapter, fifty).nextChapter).toBe(11);
  expect(getReleaseStatus(byChapter, out).nextVolume).toBeNull();
  const byVolume = placeFor({ ...series, byVolume: true }, "series");
  expect(getReleaseStatus(byVolume, fifty).nextChapter).toBeNull();
  expect(getReleaseStatus(byVolume, fifty).hasNewChapter).toBe(false);
  expect(getReleaseStatus(byVolume, out).nextVolume).toBe(3);
  // what they own still comes first: New is about what to buy
  expect(
    getReleaseStatus({ ...byVolume, volumesOwned: 3 }, out).nextVolume,
  ).toBe(4);
  // the account's choice beats the series' own
  expect(placeFor({ ...series, byVolume: true }, "chapters").bookmark).toBe(10);
  expect(
    placeFor({ ...series, byVolume: false }, "volumes").bookmark,
  ).toBeNull();
  const both = placeFor({ ...series, byVolume: false }, "both");
  expect(getReleaseStatus(both, fifty).nextChapter).toBe(11);
  expect(getReleaseStatus(both, out).nextVolume).toBe(3);
});

test("a next volume sold only in a book of two is named by its book", () => {
  // Vinland Saga in English: Book 7 holds 13–14, Book 8 holds 15–16
  const inBooks = [13, 14, 15, 16].map((volume) => ({
    volume,
    inBook: {
      book: volume <= 14 ? 7 : 8,
      from: volume <= 14 ? 13 : 15,
      to: volume <= 14 ? 14 : 16,
    },
  }));
  const status = getReleaseStatus(owns(14), volumesOnly(inBooks), EVERY_NEXT);
  expect(status.nextVolume).toBe(15);
  expect(status.nextVolumeInBook).toEqual({ book: 8, from: 15, to: 16 });
  // sold on its own: no book
  expect(
    getReleaseStatus(owns(14), volumesOnly(english(15)), EVERY_NEXT)
      .nextVolumeInBook,
  ).toBeNull();
});

test("the English volumes they skipped below their furthest are listed as gaps", () => {
  // Chainsaw Man: owns 1–11 and 13–17 of 22
  const status = getReleaseStatus(
    {
      volumesOwned: 17,
      bookmark: null,
      ownedList: [...Array(11).keys()]
        .map((i) => i + 1)
        .concat([13, 14, 15, 16, 17]),
    },
    volumesOnly(english(...Array.from({ length: 22 }, (_, i) => i + 1))),
    EVERY_NEXT,
  );
  expect(status.gapVolumes.map((v) => v.volume)).toEqual([12]);
  // a run from 1 has none
  expect(
    getReleaseStatus(owns(17), volumesOnly(english(1, 2, 18)), EVERY_NEXT)
      .gapVolumes,
  ).toEqual([]);
});

test("a gap the catalog has no book for is still a gap", () => {
  // Detective Conan: owns 1–59 and 70–92 of 98, and the catalog lists only
  // 60, 63, 65 and 69 of the ten between
  const run = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const status = getReleaseStatus(
    {
      volumesOwned: 92,
      bookmark: null,
      ownedList: [...run(1, 59), ...run(70, 92)],
    },
    volumesOnly(
      [...run(1, 59), 60, 63, 65, 69, ...run(70, 98)].map((volume) => ({
        volume,
        isbn13: `97800000${volume}`,
      })),
    ),
    EVERY_NEXT,
  );
  expect(status.gapVolumes.map((v) => v.volume)).toEqual(run(60, 69));
  // the listed ones keep their book, the rest are just a number
  expect(status.gapVolumes.find((v) => v.volume === 60)?.isbn13).toBeTruthy();
  expect(
    status.gapVolumes.find((v) => v.volume === 61)?.isbn13,
  ).toBeUndefined();
});

// ten chapters a volume: vol. 1 is ch. 1–10, vol. 30 starts at 291
const tenAVolume = Array.from({ length: 30 }, (_, i) => ({
  volume: i + 1,
  firstChapter: i * 10 + 1,
}));
const withChapters = (latest: string, englishTo: number) => ({
  dates: {
    ...chapter(latest),
    volumeStarts: tenAVolume,
  } as FormatedDates,
  englishVolumes: Array.from({ length: englishTo }, (_, i) => ({
    volume: i + 1,
    isbn13: `97810000000${String(i + 1).padStart(2, "0")}`,
  })),
});

test("a chapter reader's list: the English books from their next chapter on", () => {
  // on ch. 143 of 305; English has 28 volumes (to ch. 280)
  const status = getReleaseStatus(
    readTo(143),
    withChapters("305", 28),
    EVERY_NEXT,
  );
  expect(status.readingVolume).toBe(15);
  expect(status.chapterBooks[0]).toMatchObject({
    volume: 15,
    label: "Vol. 15",
    chapters: { from: 141, to: 150 },
  });
  expect(status.chapterBooks.at(-1)?.volume).toBe(28);
  // and what's out past the newest English volume
  expect(status.chaptersPastEnglish).toEqual({
    volume: 28,
    endsAt: 280,
    from: 281,
    to: 305,
  });
});

test("a chapter past every English volume is said to be in none yet", () => {
  // on ch. 303 of 305: nothing in English holds ch. 304
  const status = getReleaseStatus(
    readTo(303),
    withChapters("305", 28),
    EVERY_NEXT,
  );
  expect(status.chapterBooks).toEqual([]);
  expect(status.chaptersPastEnglish).toEqual({
    volume: 28,
    endsAt: 280,
    from: 281,
    to: 305,
  });
  // vol. 30 is still being collected (no start known after it): no volume
  // is said for ch. 303
  expect(status.readingVolume).toBeNull();
});

// a MangaDex cover's address, in the one shape our cover route fetches
const SERIES = "1044287a-73df-48d0-b0b2-5327f32dd651";
const md = (n: number) =>
  `https://uploads.mangadex.org/covers/${SERIES}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg.256.jpg`;

// MangaDex files some extras as "10.1": no store sells one as a volume, so
// In Japan counts whole volumes only, and its card's cover is that volume's
// Japanese one. Its list is of covers: a volume with none (12) is still out
test("In Japan counts whole volumes, with the shown one's Japanese cover", () => {
  const dates = {
    volume: [
      { volume: "10.1", releaseDate: "Today", cover: md(1), locale: "ja" },
      { volume: "11", releaseDate: "Today", cover: md(2), locale: "en" },
      { volume: "11", releaseDate: "Today", cover: md(3), locale: "ja" },
      { volume: "24.1", releaseDate: "Today", cover: md(4), locale: "ja" },
      { volume: "13", releaseDate: "Today" },
    ],
  } as FormatedDates;
  const status = getReleaseStatus(owns(10), {
    dates,
    englishVolumes: english(10),
  });
  expect(status.outJapanVolumes).toEqual([11, 12, 13]);
  expect(status.latestJapaneseVolume).toBe(13);
  expect(status.japanCover).toBe(md(3));
});
