// What readers sent that waits for the owner's decision, counted for the
// owner's area (client pages/Owner): its tabs, its first page and the menu
import { prisma } from "../config/prisma.js";
import { reportsToReview } from "../util/shelf/editionReports.js";

export type Waiting = {
  // reviews other readers reported
  reviews: number;
  // corrections to the "after the anime" pages
  fixes: number;
  // books reported missing from an edition
  books: number;
};

export async function waitingForOwner(): Promise<Waiting> {
  const [reviews, fixes, books] = await Promise.all([
    prisma.volumeReview.count({
      // (one taken down in Reviews waits no more)
      where: {
        flags: { some: { kind: "report" } },
        status: { not: "removed" },
      },
    }),
    prisma.animeFix.count({ where: { status: "pending" } }),
    // which books still wait is worked out from the reports themselves
    reportsToReview(),
  ]);
  return {
    reviews,
    fixes,
    books: books.filter((one) => one.status === "waiting").length,
  };
}
