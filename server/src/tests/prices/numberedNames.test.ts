// Numbers that belong to a name, halves that belong to a volume, and names
// that are another series' (stores/match.ts, util/shelf/canonicalTitle.ts)
import { halfVolume, numberedSeriesName } from "../../prices/stores/match.js";
import { canonicalTitle } from "../../util/shelf/canonicalTitle.js";

test("a number that is the name's own stays in it", () => {
  for (const [title, name] of [
    ["Mob Psycho 100, Vol. 2", "Mob Psycho 100"],
    ["Mob Psycho 100 Volume 5", "Mob Psycho 100"],
    ["Persona 4, Vol. 2", "Persona 4"],
    ["Kaiju No. 8, Vol. 3 (Shonen Jump)", "Kaiju No. 8"],
    [
      "Ascendance of a Bookworm Part 4 Volume 1",
      "Ascendance of a Bookworm Part 4",
    ],
    ["20th Century Boys, Vol. 3", "20th Century Boys"],
    // the volume's own number, or the book's, is not
    ["Blue Lock 4", "Blue Lock"],
    ["Blue Lock Omnibus 6 (Vol. 16-18)", "Blue Lock Omnibus"],
    ["Bleach #1: (3-In-1 Edition) Vol. 1-3", "Bleach"],
    ["Naruto, Vol. 25", "Naruto"],
  ])
    expect(numberedSeriesName(title!)).toBe(name);
});

test("a special between two volumes keeps its half", () => {
  expect(halfVolume("Psyren, Vol. 10.5")).toBe(10.5);
  expect(halfVolume("The Ghost in the Shell Volume 1.5")).toBe(1.5);
  expect(halfVolume("Naruto, Vol. 10")).toBeNull();
  expect(halfVolume("Naruto, Vol. 10.0")).toBeNull();
});

// fix: a scanned Dragon Ball Z 3 was marked as Dragon Ball 3
test("a sequel sold as a series of its own isn't the first one", () => {
  const listing = {
    name: "Dragon Ball",
    altNames: ["Dragon Ball Z", "Dragonball", "DB"],
  };
  expect(canonicalTitle("Dragon Ball Z", listing)).toBe("Dragon Ball Z");
  expect(canonicalTitle("dragonball", listing)).toBe("Dragon Ball");
  expect(
    canonicalTitle("Mob Psycho", {
      name: "Mob Psycho 100",
      altNames: ["Mob Psycho"],
    }),
  ).toBe("Mob Psycho 100");
});
