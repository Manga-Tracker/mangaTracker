// A reader's own clock, for when alerts and the weekly email may reach them
import {
  clockIn,
  isAwake,
  secondsUntilEvening,
  isTimeZone,
  readerClock,
} from "../../push/readerTime.js";

// the first Saturday of a month this year, from the real clock (never a
// fixed date): in December, Pacific is UTC-8 and Eastern UTC-5; in July,
// summer time, UTC-7 and UTC-4
const year = new Date().getUTCFullYear();
function firstSaturday(month: number) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  first.setUTCDate(1 + ((6 - first.getUTCDay() + 7) % 7));
  return first.toISOString().slice(0, 10);
}
const WINTER = firstSaturday(12);
const SUMMER = firstSaturday(7);
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const at = (utc: string, day = WINTER) => new Date(`${day}T${utc}:00Z`);

test("a real time zone, and nothing else", () => {
  expect(isTimeZone("America/Toronto")).toBe(true);
  expect(isTimeZone("Mars/Base")).toBe(false);
  expect(isTimeZone("")).toBe(false);
  expect(isTimeZone(42)).toBe(false);
});

test("the day, hour and weekday on their clock", () => {
  // 03:00 UTC Saturday is still Friday evening in Los Angeles
  expect(clockIn("America/Los_Angeles", at("03:00"))).toEqual({
    day: dayBefore(WINTER),
    hour: 19,
    minute: 0,
    weekday: 5,
  });
  expect(clockIn("America/New_York", at("15:00"))).toMatchObject({
    day: WINTER,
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
  // late evening in New York, though it's still the afternoon out west
  expect(isAwake(null, at("03:00"))).toBe(false);
  expect(isAwake(null, at("06:00"))).toBe(false);
  // their day is California's, never ahead of them
  expect(readerClock(undefined, at("03:00")).day).toBe(dayBefore(WINTER));
});

test("an alert waits for a phone that's off until 8pm their time", () => {
  // 2:30pm in New York: five and a half hours
  expect(secondsUntilEvening("America/New_York", at("19:30"))).toBe(
    5.5 * 60 * 60,
  );
  // unknown: New York's evening, the earliest
  expect(secondsUntilEvening(null, at("19:30"))).toBe(5.5 * 60 * 60);
  // past 8pm already: a minute, never a day
  expect(secondsUntilEvening("America/New_York", at("02:00"))).toBe(60);
});

test("in summer time too: the same hours on their clock", () => {
  // 9am in California is 16:00 UTC in summer (17:00 in winter)
  expect(isAwake("America/Los_Angeles", at("15:30", SUMMER))).toBe(false);
  expect(isAwake("America/Los_Angeles", at("16:00", SUMMER))).toBe(true);
  expect(isAwake("America/Los_Angeles", at("16:00"))).toBe(false);
  // 8pm in New York is midnight UTC in summer
  expect(isAwake("America/New_York", at("23:30", SUMMER))).toBe(true);
  expect(isAwake("America/New_York", at("00:00", SUMMER))).toBe(false);
  // unknown: 9am in California to 8pm in New York, summer's hours
  expect(isAwake(null, at("15:30", SUMMER))).toBe(false);
  expect(isAwake(null, at("16:00", SUMMER))).toBe(true);
  expect(isAwake(null, at("00:30", SUMMER))).toBe(false);
  // 3:30pm in New York: four and a half hours to 8pm
  expect(secondsUntilEvening("America/New_York", at("19:30", SUMMER))).toBe(
    4.5 * 60 * 60,
  );
});
