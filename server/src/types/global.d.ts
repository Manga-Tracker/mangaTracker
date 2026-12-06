import "express-session";
import type { Manga } from "../../generated/prisma/client.js";

declare module "express-session" {
  interface SessionData {
    userId: number;
    // when this device last signed in (ms): some changes need a recent one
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
