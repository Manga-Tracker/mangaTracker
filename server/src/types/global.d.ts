import "express-session";
import type { Manga } from "../../generated/prisma/client.js";
import type { OwnerRole } from "../owner/roles.js";

declare module "express-session" {
  interface SessionData {
    userId: number;
    // the last day they opened the site or the app ("2026-12-13")
    seenOn?: string;
    // when they signed in (ms): the riskiest changes want a recent one
    // (owner/ownerAccess.ts freshSignIn, middlewares/recentSignIn.ts)
    signedInAt?: number;
  }
}

declare global {
  namespace Express {
    interface Locals {
      // set by requireOwner
      manga: Manga;
      // set by ownerArea (owner/ownerAccess.ts)
      owner: { id: number; name: string; role: OwnerRole };
    }
  }
}
