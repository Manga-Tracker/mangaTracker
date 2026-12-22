// "/" is the price search, but someone signed in who has just opened the site
// came for their shelf. Only on arrival: the Prices link (and, signed out, the
// logo) also lead here, and those still have to reach the search. A refresh,
// or coming back to it with the browser's back button, is no arrival: they
// were on the price search and stay there. With prices hidden there's no
// price search: signed in, the shelf, every time; signed out, said so
import { Navigate, useLocation, useSearchParams } from "react-router";
import PricesShown from "../../components/pricesHidden/PricesShown";
import SlowLoadQuote from "../../components/slowLoadQuote/SlowLoadQuote";
import { useShelfOnly } from "../../lib/prefs";
import { probablySignedIn, useAuth } from "../../store/auth";
import PriceSearch from "./PriceSearch";

// how the browser opened this page: "navigate" for a new visit, "reload"
// for a refresh, "back_forward" for the back or forward button
function howOpened() {
  if (typeof performance === "undefined") return "navigate";
  const [page] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];
  return page?.type ?? "navigate";
}
// a refresh or the back button: they were already here. index.html's early
// move to the shelf asks the same before the app loads
const backOnThisPage = () => howOpened() !== "navigate";

export default function FrontDoor() {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const shelfOnly = useShelfOnly();
  const { key } = useLocation();
  const [params] = useSearchParams();
  // the router calls the entry a visit starts on "default"; a shared search
  // link still gets its search
  const justArrived =
    (key === "default" && !params.has("q") && !backOnThisPage()) || shelfOnly;

  if (justArrived && isSignedIn) return <Navigate to="/shelf" replace />;
  if (justArrived && isSignedIn === null && probablySignedIn()) {
    return (
      <div aria-busy="true" aria-label="Loading">
        <SlowLoadQuote />
      </div>
    );
  }
  return (
    <PricesShown>
      <PriceSearch />
    </PricesShown>
  );
}
