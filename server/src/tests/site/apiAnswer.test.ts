// What an API answer means for a page the site server sends
// (client/apiAnswer.ts). Only "no such thing" may say a page is gone; an
// answer the API couldn't give now is "busy", sent as 503 so search engines
// come back later rather than taking a blank or noindexed page as the real one
import { answerOf } from "../../../../client/apiAnswer.js";

test("only a real no-such-page is missing", () => {
  expect(answerOf(404)).toBe("missing");
  expect(answerOf(400)).toBe("missing");
});

test("an answer the API couldn't give now is busy, never missing", () => {
  for (const status of [429, 500, 502, 503, 504])
    expect(answerOf(status)).toBe("busy");
});

test("an answer is found, or empty when nothing is stored yet", () => {
  expect(answerOf(200)).toBe("found");
  expect(answerOf(204)).toBe("empty");
});
