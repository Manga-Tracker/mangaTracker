// The app's pages (src/pages/routes.tsx), for the site server: any other
// address gets the app's not-found page with a real 404. The price pages have
// their own routes in server.ts. Case doesn't matter, as in React Router.
// server/src/tests/site/pagePaths.test.ts fails if a route is missing here
const PAGES = [
  /^\/(shelf|signin|login|signup|forgot-password|add|import|about|updates|faq|acknowledgements|privacy|friends|blocked|new-releases|calendar|profile|series|editions|prices|deals|complete-series-under-(60|120|200)|to-buy)?\/?$/i,
  /^\/(details|update|u|reset-password)\/[^/]+\/?$/i,
  /^\/settings(\/[^/]+)?\/?$/i,
  // a year in manga, this year's or one asked for
  /^\/year(\/[^/]+)?\/?$/i,
  // someone's year in manga, on their shared shelf's link
  /^\/u\/[^/]+\/year(\/[^/]+)?\/?$/i,
  // the confirm and unsubscribe links in our emails
  /^\/email\/(confirm|unsubscribe)\/[^/]+\/?$/i,
  // the list of shows, and the owner's review page (a show's own page has
  // its route in server.ts)
  /^\/after-the-anime(\/review)?\/?$/i,
  // the owner's list of reported reviews
  /^\/reviews\/reported\/?$/i,
  // the owner's list of books readers reported missing from an edition
  /^\/editions\/review\/?$/i,
  // the owner's stores' sales
  /^\/sales\/manage\/?$/i,
  // the owner's area
  /^\/owner(\/(stats|sales|tools|settings|catalog|prices|push|messages|to-buy|health|privacy|reviews|log|help|people(\/[^/]+)?|review(\/[^/]+)?))?\/?$/i,
];

export const isAppPage = (path: string) =>
  PAGES.some((page) => page.test(path));
