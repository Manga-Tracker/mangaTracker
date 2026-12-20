import config from "../../config/config.js";

// where the site lives: the live one, or CLIENT_URL on your own machine
export const site = () =>
  (config.CLIENT_URL ?? "https://mangatracker.xyz").replace(/\/+$/, "");
