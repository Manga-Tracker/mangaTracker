import "express-session";
import type { Manga } from "../../generated/prisma/client.js";

declare module "express-session" {
  interface SessionData {
    userId: number;
    // the last day they opened the site or the app ("2026-12-13")
    seenOn?: string;
    // when they signed in (ms): changes that could hand the account to
    // someone else want a recent one (middlewares/recentSignIn.ts)
    signedInAt?: number;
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
