// What a series page says about the run, for the page and the crawler text
// alike (client/src/lib/seriesFacts.ts). Dates come from the real clock
import {
  nextInEnglish,
  originalRun,
} from "../../../../client/src/lib/seriesFacts.js";

const now = new Date();
// a release day this many days from now, as series lists write it
const dayFromNow = (days: number) => {
  const at = new Date(now);
  at.setDate(at.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
};

describe("originalRun", () => {
  test("a finished manga says its country's count and that it's finished", () => {
    expect(
      originalRun({
        name: "Jujutsu Kaisen",
        volumes: 30,
        status: "FINISHED",
        origin: "JP",
      }),
    ).toEqual({ count: 30, words: "volumes in Japan, finished" });
  });

  test("a Korean comic says Korea; a country not given is taken as Japan", () => {
    expect(
      originalRun({
        name: "Solo Leveling",
        volumes: 14,
        status: "FINISHED",
        origin: "KR",
      })?.words,
    ).toBe("volumes in Korea, finished");
    expect(
      originalRun({ name: "Frieren", volumes: 14, status: "RELEASING" })?.words,
    ).toBe("volumes in Japan");
  });

  test("a light novel names no place, and no count says nothing", () => {
    expect(
      originalRun({
        name: "Overlord Light Novel",
        volumes: 16,
        status: "RELEASING",
        origin: "JP",
      })?.words,
    ).toBe("volumes");
    expect(originalRun({ name: "Berserk", volumes: null })).toBeNull();
  });
});

describe("nextInEnglish", () => {
  test("names the lowest-numbered volume still to come, with its card's date", () => {
    const soon = dayFromNow(40);
    const line = nextInEnglish(
      [
        { volume: 21, published: dayFromNow(-30) },
        { volume: 23, published: dayFromNow(90) },
        { volume: 22, published: soon },
      ],
      now,
    );
    const [y, m, d] = soon.split("-").map(Number);
    const shown = new Date(y!, m! - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    expect(line).toBe(`Next in English: Vol. 22, out ${shown}.`);
  });

  test("nothing when every volume is out, or the one to come has no number", () => {
    expect(
      nextInEnglish([{ volume: 5, published: dayFromNow(-3) }], now),
    ).toBeNull();
    expect(
      nextInEnglish(
        [
          { volume: null, published: dayFromNow(20) },
          { volume: 2.5, published: dayFromNow(20) },
          { volume: 6, published: null },
        ],
        now,
      ),
    ).toBeNull();
  });
});
