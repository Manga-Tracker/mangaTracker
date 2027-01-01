// Entry point: start listening. Everything else is in app.ts.
import { startSettingsReload } from "./owner/siteSettings.js";
import { startOwnerAlerts } from "./owner/pushRouter.js";
import { startOwnerMails } from "./owner/emailRouter.js";
import { loadOwnerPrices, startOwnerPrices } from "./owner/ownerPrices.js";
import { loadCatalog, startCatalog } from "./owner/catalog.js";
import { app } from "./app.js";
import config from "./config/config.js";
import { startFiller } from "./collector/filler.js";
import { startUsedFiller } from "./collector/usedFiller.js";
import { startNewPriceFiller } from "./collector/newPriceFiller.js";
import { startAnimeFiller } from "./collector/animeFiller.js";
import { startEditionFiller } from "./collector/editionFiller.js";
import { startEditionFinder } from "./collector/editionFinder.js";
import { startDigestSender } from "./digest/digestSender.js";
import { startLifeEmails } from "./digest/lifeEmails.js";
import { startAlertSender } from "./push/pushSender.js";
import { startSeriesFiller } from "./prices/seriesFiller.js";
import { startSweep } from "./collector/sweep.js";
import { startScoreFiller } from "./collector/scoreFiller.js";
import { loadSwaps } from "./prices/trustedBooks.js";
import { startReaderBooks } from "./prices/readerBooks.js";
import { startDetailsFill } from "./prices/volumeDetails.js";
import { startDayFill } from "./prices/volumeDays.js";
import { startReleaseFill } from "./prices/releaseFill.js";
import { startGoogleBooksReport } from "./prices/callLog.js";
import { startPageWarmer } from "./prices/pagesService.js";
import { startPurgeDeleted } from "./owner/purgeDeleted.js";
import { startForgetOldSteps } from "./stats/firstSteps.js";
import { loadSettings } from "./owner/siteSettings.js";

// the owner's switches and limits, laid over Railway's before the first
// request is answered or any job starts (owner/siteSettings.ts)
await loadSettings();
// the owner's word on the catalog, before the first page (owner/catalog.ts)
await loadCatalog().catch((e: Error) =>
  console.error("owner catalog:", e.message),
);
startCatalog();
startSettingsReload();
await loadOwnerPrices().catch((e: Error) =>
  console.error("owner prices:", e.message),
);
startOwnerPrices();

const server = app.listen(config.PORT, () => {
  console.log(`API running on http://localhost:${config.PORT}`);
  // ISBNs a trusted book took the place of, so an old address finds its
  // volume from the first request (prices/trustedBooks.ts)
  loadSwaps().catch((e: Error) =>
    console.error("loading ISBN swaps:", e.message),
  );
  // readers agreeing on an ISBN's volume, made trusted books once a day
  startReaderBooks();
  // descriptions, pages and release dates for volume pages, a few Google
  // lookups a day (same switch as the fills)
  startDetailsFill();
  startDayFill();
  startReleaseFill();
  // yesterday's Google Books calls by job, in the log: where its quota went
  startGoogleBooksReport();
  // accounts the owner deleted, erased after 30 days
  startPurgeDeleted();
  startForgetOldSteps();
  // the deals page and the price home's rows, ready before anyone asks
  startPageWarmer();
  // background pricing of shelf volumes (production unless PRICE_FILL=on)
  startFiller();
  startUsedFiller();
  startNewPriceFiller();
  startAnimeFiller();
  startEditionFiller();
  // series with editions we don't know yet, found by the editions' names
  startEditionFinder();
  startDigestSender();
  startLifeEmails();
  startAlertSender();
  // the owner's announcements, as readers wake (owner/pushRouter.ts)
  startOwnerAlerts();
  // the owner's emails, as readers wake (owner/emailRouter.ts)
  startOwnerMails();
  // background volume lists for series nobody has opened yet (same switch)
  startSeriesFiller();
  // MyAnimeList's scores and AniList's means for every known series
  startScoreFiller();
  // the day's unused free calls, spent pricing unexplored series at night
  // (same switch, and PRICE_SWEEP=off)
  startSweep();
});

// a new version is taking over: the answers on their way are finished, then
// this one goes. Without it they were cut off at every deploy
process.once("SIGTERM", () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 8000).unref();
});
