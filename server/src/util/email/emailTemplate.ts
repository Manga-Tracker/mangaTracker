// The email with a link to set a new password. An account's email: no
// picture, no joke, nothing to sell. It says who asked, how long the link
// works, and what to do if it wasn't them
import { RESET_LINK_MINUTES } from "../resetToken.js";
import {
  aside,
  headline,
  inLink,
  lastWords,
  line,
  linkInFull,
  page,
  strong,
  wideButton,
  words,
} from "./emailLook.js";
import { site } from "./site.js";

type Props =
  | { emailType: "resetPassword"; resetToken: string; username: string }
  | { emailType: "unsubscribeNewsletter"; unsubNewsToken: string }
  | { emailType: "unsubscribeTracking"; usubTrackToken: string };

export const RESET_SUBJECT = "Reset your Manga Tracker password";

const SUPPORT = "support@mangatracker.xyz";
const WORKS_FOR = `${RESET_LINK_MINUTES} minutes`;
const NEWEST = "If you asked more than once, use the newest email.";
const NOT_THEM = "Didn't ask for this?";
const STAYS = "You can ignore this email. Your password stays the same.";
const SENT_BY = "Sent by Manga Tracker, mangatracker.xyz.";
// (the whole name, even one we made up: it says which account this is)
const asked = (username: string) =>
  `Hi ${username}, someone asked to reset the password for your Manga Tracker account.`;
const resetLink = (resetToken: string) =>
  `${site()}/reset-password/${resetToken}`;

export const emailTemplate = (props: Props) => {
  if (props.emailType == "resetPassword" && Boolean(props.resetToken)) {
    const url = resetLink(props.resetToken);
    return page(
      RESET_SUBJECT,
      `Choose a new password. The link works for ${WORKS_FOR}.`,
      [
        headline("Reset", "your password", { straight: true }),
        words(
          asked(props.username),
          "If it was you, press the button to choose a new one.",
        ),
        wideButton("Choose a new password", url, 8),
        lastWords(
          `The link works for ${strong(WORKS_FOR)}, and only once. ${NEWEST}`,
        ),
        aside(
          "account",
          `${strong(NOT_THEM)} ${STAYS}<br>Need help? Write to ${inLink(SUPPORT, `mailto:${SUPPORT}`)}`,
        ),
        linkInFull(url),
      ].join("\n"),
      `              ${SENT_BY}`,
      line("account"),
    );
  }
  return ""; // comfigure more types later
};

// the reset email in plain words
export const resetText = (resetToken: string, username: string) =>
  [
    asked(username),
    "",
    "If it was you, open this link to choose a new one:",
    resetLink(resetToken),
    "",
    `The link works for ${WORKS_FOR}, and only once. ${NEWEST}`,
    "",
    `${NOT_THEM} ${STAYS}`,
    `Need help? Write to ${SUPPORT}`,
    "",
    SENT_BY,
  ].join("\n");
