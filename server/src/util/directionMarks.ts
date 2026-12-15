// The invisible characters that turn text around (U+202E "right-to-left
// override" and its kin). In a series' name they showed it backwards. Taken
// out when one is saved
const DIRECTION_MARKS = /[‎‏؜‪-‮⁦-⁩]/g;

export const withoutDirectionMarks = (text: string) =>
  text.replace(DIRECTION_MARKS, "");

// as a request field's cleanup: text loses the marks, anything else is left
// for the field's own rules to turn away
export const directionMarksOff = (value: unknown) =>
  typeof value === "string" ? withoutDirectionMarks(value) : value;
