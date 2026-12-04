// A picture host that stops answering is passed over for a while
import {
  answered,
  failed,
  forgetHosts,
  isSkipped,
} from "../../prices/sources/hostBreaker.js";

const OL = "https://covers.openlibrary.org/b/id/1-L.jpg";
const OTHER_OL = "https://covers.openlibrary.org/b/id/2-L.jpg";
const ANILIST =
  "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/a.jpg";

beforeEach(forgetHosts);

test("three failures in a row skip the host, for any of its pictures", () => {
  failed(OL, 0);
  failed(OL, 0);
  expect(isSkipped(OL, 0)).toBe(false);
  failed(OL, 0);
  expect(isSkipped(OTHER_OL, 1)).toBe(true);
  // another host isn't touched
  expect(isSkipped(ANILIST, 1)).toBe(false);
});

test("a skipped host is tried again after ten minutes", () => {
  for (let i = 0; i < 3; i++) failed(OL, 0);
  expect(isSkipped(OL, 9 * 60 * 1000)).toBe(true);
  expect(isSkipped(OL, 10 * 60 * 1000 + 1)).toBe(false);
});

test("an answer in between starts the count again", () => {
  failed(OL, 0);
  failed(OL, 0);
  answered(OL);
  failed(OL, 0);
  expect(isSkipped(OL, 1)).toBe(false);
});
