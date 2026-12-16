// Every change made from the owner area says why, in a few words: it goes
// in the log (ownerLog.ts)
import { body } from "express-validator";
import { MAX_REASON, MIN_REASON } from "./ownerLog.js";

export const reasonRule = body("reason")
  .isString()
  .trim()
  .isLength({ min: MIN_REASON, max: MAX_REASON })
  .withMessage("Say why, in a few words. It goes in the log.");
