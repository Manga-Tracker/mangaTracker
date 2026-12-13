import "express-session";
import type { Manga } from "../../generated/prisma/client.js";

declare module "express-session" {
  interface SessionData {
    userId: number;
    // the last day they opened the site or the app ("2026-12-13")
    seenOn?: string;
  }
}

declare global {
  namespace Express {
    interface Locals {
      // set by requireOwner
      manga: Manga;
    }
  }
}
