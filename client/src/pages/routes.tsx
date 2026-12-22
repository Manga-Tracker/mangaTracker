import { createBrowserRouter, Navigate } from "react-router";
import App from "../App";
import ErrorPage from "./Error/Error";
import { probablySignedIn } from "../store/auth";
import SignInPage from "./SignIn/SignIn";
import PricesShown from "../components/pricesHidden/PricesShown";
import SignUp from "./SignUp/SignUp";
import ForgotPassword from "./ForgotPassword/ForgotPassword";
import ResetPassword from "./ResetPassword/ResetPassword";
import EmailLink from "./EmailLink/EmailLink";
import FrontDoor from "./Prices/FrontDoor";
import ToPriceHome from "./Prices/ToPriceHome";
import { AboutPage } from "./About/About";
import { UpdatesPage } from "./Updates/Updates";
import { FaqPage } from "./Faq/Faq";
import { AcknowledgementsPage } from "./Acknowledgements/Acknowledgements";
import { PrivacyPage } from "./Privacy/Privacy";
import SharedShelfPage from "./SharedShelf/SharedShelf";
import SeriesIndex from "./Prices/SeriesIndex";
import EditionsIndex from "./Prices/EditionsIndex";
import Deals from "./Prices/Deals";
import PriceSeries from "./Prices/PriceSeries";
import PriceVolume from "./Prices/PriceVolume";

// The signed-in pages (the shelf, a series, the calendar, Add, Edit, Import,
// Settings) load when first opened: the router fetches the page's code, then
// shows it, so moving around the app has no loading flash. Opened straight
// from the address bar, HydrateFallback holds the page meanwhile. Pages people
// arrive on from outside (search, shared links: prices, series, shared
// shelves, about) are in the first download, so they show at once, and aren't
// made to carry the shelf's code.
const page =
  <T,>(load: () => Promise<T>, pick: (module: T) => React.ComponentType) =>
  async () => ({ Component: pick(await load()) });

const loadShelf = () => import("./Home/Home");
// someone signed in came for their shelf: its code is asked for at once,
// beside the first download, not after it
if (probablySignedIn()) void loadShelf();

const routes = [
  {
    path: "/",
    element: <App />,
    errorElement: <ErrorPage />,
    // while a lazy page loads on a first visit straight to it
    HydrateFallback: () => <div className="min-h-dvh" aria-busy="true" />,
    children: [
      // the price checker is the front door, except that someone signed in
      // arrives on their shelf
      { index: true, element: <FrontDoor /> },
      { path: "/shelf", lazy: page(loadShelf, (m) => m.default) },
      { path: "/signin", element: <SignInPage /> },
      // the address people guess
      { path: "/login", element: <Navigate to="/signin" replace /> },
      {
        path: "/details/:id",
        lazy: page(
          () => import("./Details/Details"),
          (m) => m.default,
        ),
      },
      {
        path: "/update/:id",
        lazy: page(
          () => import("./UpdateManga/UpdateManga"),
          (m) => m.UpdateManga,
        ),
      },
      {
        path: "/add",
        lazy: page(
          () => import("./AddManga/AddManga"),
          (m) => m.AddManga,
        ),
      },
      {
        path: "/import",
        lazy: page(
          () => import("./Import/Import"),
          (m) => m.ImportPage,
        ),
      },
      { path: "/about", element: <AboutPage /> },
      { path: "/updates", element: <UpdatesPage /> },
      { path: "/faq", element: <FaqPage /> },
      { path: "/acknowledgements", element: <AcknowledgementsPage /> },
      { path: "/privacy", element: <PrivacyPage /> },
      {
        path: "/new-releases",
        lazy: page(
          () => import("./NewReleases/NewReleases"),
          (m) => m.default,
        ),
      },
      {
        path: "/calendar",
        lazy: page(
          () => import("./Calendar/Calendar"),
          (m) => m.default,
        ),
      },
      {
        path: "/settings/:tab?",
        lazy: page(
          () => import("./Settings/Settings"),
          (m) => m.default,
        ),
      },
      {
        path: "/profile",
        element: <Navigate to="/settings/profile" replace />,
      },
      { path: "/u/:code", element: <SharedShelfPage /> },
      {
        path: "/u/:code/year/:year?",
        lazy: page(
          () => import("./Year/SharedYear"),
          (m) => m.default,
        ),
      },
      { path: "/signup", element: <SignUp /> },
      { path: "/forgot-password", element: <ForgotPassword /> },
      { path: "/reset-password/:token", element: <ResetPassword /> },
      {
        path: "/email/confirm/:code",
        element: <EmailLink action="confirm" />,
      },
      {
        path: "/email/unsubscribe/:code",
        element: <EmailLink action="unsubscribe" />,
      },
      { path: "/series", element: <SeriesIndex /> },
      { path: "/editions", element: <EditionsIndex /> },
      {
        path: "/to-buy",
        lazy: page(
          () => import("./ToBuy/ToBuy"),
          // prices hidden: said so, not the list (components/pricesHidden)
          (m) => () => (
            <PricesShown>
              <m.default />
            </PricesShown>
          ),
        ),
      },
      {
        path: "/deals",
        element: (
          <PricesShown>
            <Deals />
          </PricesShown>
        ),
      },
      // one page for every budget (lib/content/cheapSeries.ts BUDGETS): on the
      // parent, so changing budget keeps the list it has. Prices hidden:
      // said so, as To buy
      {
        lazy: page(
          () => import("./Prices/CheapSeries"),
          (m) => () => (
            <PricesShown>
              <m.default />
            </PricesShown>
          ),
        ),
        children: [
          { path: "/complete-series-under-60" },
          { path: "/complete-series-under-120" },
          { path: "/complete-series-under-200" },
        ],
      },
      {
        path: "/blocked",
        lazy: page(
          () => import("./Blocked/Blocked"),
          (m) => m.default,
        ),
      },
      {
        path: "/friends",
        lazy: page(
          () => import("./Friends/Friends"),
          (m) => m.default,
        ),
      },
      {
        path: "/year/:year?",
        lazy: page(
          () => import("./Year/Year"),
          (m) => m.default,
        ),
      },
      {
        path: "/after-the-anime",
        lazy: page(
          () => import("./AfterAnime/AfterAnimeIndex"),
          (m) => m.default,
        ),
      },
      // the owner's area; anyone else gets the not-found page
      {
        path: "/owner",
        lazy: page(
          () => import("./Owner/Owner"),
          (m) => m.default,
        ),
        children: [
          {
            index: true,
            lazy: page(
              () => import("./Owner/Today"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/stats",
            lazy: page(
              () => import("./Owner/Stats"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/review/:queue?",
            lazy: page(
              () => import("./Owner/Review"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/sales",
            lazy: page(
              () => import("./Owner/ManageSales"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/tools",
            lazy: page(
              () => import("./Owner/Tools"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/people",
            lazy: page(
              () => import("./Owner/People"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/people/:id",
            lazy: page(
              () => import("./Owner/Reader"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/settings",
            lazy: page(
              () => import("./Owner/Settings"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/reviews",
            lazy: page(
              () => import("./Owner/AllReviews"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/help",
            lazy: page(
              () => import("./Owner/Help"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/privacy",
            lazy: page(
              () => import("./Owner/PrivacyRequests"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/health",
            lazy: page(
              () => import("./Owner/Health"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/to-buy",
            lazy: page(
              () => import("./Owner/ToBuyAll"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/messages",
            lazy: page(
              () => import("./Owner/Messages"),
              (m) => m.default,
            ),
          },
          // the alerts' old page: Messages, with alerts chosen (Owner.tsx)
          { path: "/owner/push", element: null },
          {
            path: "/owner/prices",
            lazy: page(
              () => import("./Owner/Prices"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/catalog",
            lazy: page(
              () => import("./Owner/Catalog"),
              (m) => m.default,
            ),
          },
          {
            path: "/owner/log",
            lazy: page(
              () => import("./Owner/Log"),
              (m) => m.default,
            ),
          },
        ],
      },
      // where the owner's pages were before they had an area
      {
        path: "/reviews/reported",
        element: <Navigate to="/owner/review/reviews" replace />,
      },
      {
        path: "/editions/review",
        element: <Navigate to="/owner/review/books" replace />,
      },
      {
        path: "/sales/manage",
        element: <Navigate to="/owner/sales" replace />,
      },
      {
        path: "/after-the-anime/review",
        element: <Navigate to="/owner/review/fixes" replace />,
      },
      {
        path: "/after-the-anime/:slug",
        lazy: page(
          () => import("./AfterAnime/AfterAnimeShow"),
          (m) => m.default,
        ),
      },
      { path: "/prices", element: <ToPriceHome /> },
      // an edition's own page is the series page named for it
      // (/prices/series/vagabond/vizbig): one route, so switching between
      // them never reloads the page
      { path: "/prices/series/:slug/:edition?", element: <PriceSeries /> },
      // the title part is optional, so ISBN-only links keep working
      { path: "/prices/:isbn/:slug?", element: <PriceVolume /> },
      // an unknown address keeps the header and footer, so there's a way on
      { path: "*", element: <ErrorPage /> },
    ],
  },
];

const router = createBrowserRouter(routes);
export default router;
