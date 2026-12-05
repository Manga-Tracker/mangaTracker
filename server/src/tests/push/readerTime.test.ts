// A reader's own clock, for when alerts and the weekly email may reach them
import {
  clockIn,
  isAwake,
  isTimeZone,
  readerClock,
} from "../../push/readerTime.js";

// a winter day: Pacific is UTC-8, Eastern UTC-5
const at = (utc: string) => new Date(`2026-12-05T${utc}:00Z`);

test("a real time zone, and nothing else", () => {
  expect(isTimeZone("America/Toronto")).toBe(true);
  expect(isTimeZone("Mars/Base")).toBe(false);
  expect(isTimeZone("")).toBe(false);
  expect(isTimeZone(42)).toBe(false);
});

test("the day, hour and weekday on their clock", () => {
  // 03:00 UTC Saturday is still Friday evening in Los Angeles
  expect(clockIn("America/Los_Angeles", at("03:00"))).toEqual({
    day: "2026-12-04",
    hour: 19,
    weekday: 5,
  });
  expect(clockIn("America/New_York", at("15:00"))).toMatchObject({
    day: "2026-12-05",
    hour: 10,
    weekday: 6,
  });
});

test("awake from 9am to 8pm their time", () => {
  // 6am in California: asleep (the old 14:00 UTC start)
  expect(isAwake("America/Los_Angeles", at("14:00"))).toBe(false);
  expect(isAwake("America/Los_Angeles", at("17:00"))).toBe(true);
  expect(isAwake("America/New_York", at("14:00"))).toBe(true);
  // 8pm in New York: done for the day
  expect(isAwake("America/New_York", at("01:00"))).toBe(false);
});

test("an unknown zone: 9am in California to 8pm in New York", () => {
  expect(isAwake(null, at("14:00"))).toBe(false);
  expect(isAwake(null, at("17:00"))).toBe(true);
  expect(isAwake(null, at("00:30"))).toBe(true);
  expect(isAwake(null, at("01:00"))).toBe(false);
  // their day is California's, never ahead of them
  expect(readerClock(undefined, at("03:00")).day).toBe("2026-12-04");
});
