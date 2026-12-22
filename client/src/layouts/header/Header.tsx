// The masthead: logo, the two halves of the app (My shelf, Prices; a bar along
// the bottom on phones, with New between them so what's out is a thumb away),
// and the settings menu. Sits on a newspaper-style double rule.
import { budgetOf } from "../../lib/content/cheapSeries";
import { useEffect } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import clsx from "clsx";
// same mark as the favicon: a manga volume in an inked panel
import logo from "../../assets/logo.svg";
import {
  BagIcon,
  BellIcon,
  PersonIcon,
  ShelfIcon,
  TagIcon,
  TvIcon,
} from "../../components/icons/Icons";
import SettingsMenu from "../../components/settingsMenu/SettingsMenu";
import { inApp, isTabScreen } from "../../lib/inApp";
import AppBackBar from "./AppBackBar";
import { APP_BAR_SPOT } from "../../components/appBarMenu/AppBarMenu";
import { useFromShelf } from "../../lib/fromShelf";
import { probablySignedIn, useAuth } from "../../store/auth";
import { useShelf } from "../../store/shelf";
import { loadToBuyOnce, useToBuy } from "../../store/toBuy";
import { isDemo } from "../../lib/demo";
import { useReleaseChecksOn, useShelfOnly } from "../../lib/prefs";
import { forgetShelfPlace } from "../../lib/shelfTabKey";
import { newsKeys } from "../../lib/releaseMath";
import { useNewsSeen } from "../../lib/newsSeen";
import { useUnseenNews } from "../../store/unseenNews";
import { showOnIcon } from "../../lib/alerts";
import { offlineLink, useIsOffline } from "../../lib/offline";
import {
  forgetAllSpots,
  forgetSpot,
  leaveTabFor,
  leaveTabForTop,
  notePage,
  readSpot,
  scrollBackIfReturning,
  TAB_HOME,
  tabOf,
  type BarTab,
} from "../../lib/tabMemory";

const linkClass = (active: boolean) =>
  clsx(
    "tap relative py-1 text-[0.95rem] transition-colors duration-150 hover:text-ink",
    active ? "squiggle text-ink" : "text-ink-soft",
  );

// one part of the phones' bottom bar: the whole width is the target
const barClass = (active: boolean) =>
  clsx(
    "group flex min-h-14 flex-1 items-center justify-center gap-1.5 font-brand text-[1.2rem] tracking-[1px] uppercase transition-colors duration-150",
    active ? "bg-accent text-on-accent" : "text-ink-soft",
  );
// New's count in the bar: red on paper, paper on red once it's the one open
const barCount =
  "rounded-[3px] bg-accent px-1.5 font-mono text-[0.78rem] leading-[1.35] tracking-normal text-on-accent tabular-nums group-data-on:bg-on-accent group-data-on:text-accent";

// the To buy list's count, beside its link in the top bar: green, To buy's
// colour, a tally of the list. Red stays New's: something new to look at
const topCount =
  "ml-1.5 rounded-[3px] bg-ok px-1.5 font-mono text-[0.78rem] leading-[1.35] text-paper tabular-nums";

export default function Header() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // opened from a card on the New tab: still part of what they were doing there
  const fromShelf = useFromShelf();
  const { isSignedIn, logOut } = useAuth();
  // prices and New need a connection: greyed out without one
  const offline = useIsOffline();
  const here = pathname + search;
  // the shelf's New view has its own place in the phones' bar
  const onNew =
    pathname === "/shelf" && new URLSearchParams(search).get("tab") === "new";
  // what NavLink called active for /shelf: the shelf and anything under it
  const onShelfPage = pathname === "/shelf" || pathname.startsWith("/shelf/");
  const checksOn = useReleaseChecksOn();
  const manga = useShelf((s) => s.manga);
  const releases = useShelf((s) => s.releases);
  // the badge: the series New lists whose news they haven't opened New to
  // see yet, the same number as the shelf bar's New tab (store/unseenNews.ts)
  const { unseen: counted, newsReleases } = useUnseenNews();
  const markSeen = useNewsSeen((s) => s.markSeen);
  const keepUnseen = useNewsSeen((s) => s.keepUnseen);
  const newCount = counted ?? 0;
  // every series checked: what the badge says is kept for the next visit.
  // Not the practice tour's, and not an offline visit's nothing
  const allChecked =
    Boolean(manga?.length) && manga!.every((m) => m.id in releases);
  useEffect(() => {
    if (allChecked && counted != null && !isDemo()) keepUnseen(counted);
  }, [allChecked, counted, keepUnseen]);
  // on New, its news is seen, and stays so as more checks come in (the
  // practice tour's never is)
  useEffect(() => {
    if (onNew && manga && !isDemo()) markSeen(newsKeys(manga, newsReleases));
  }, [onNew, manga, newsReleases, markSeen]);
  // the installed app's icon says it too (lib/alerts.ts)
  useEffect(() => {
    if (isSignedIn && !isDemo()) showOnIcon(newCount);
  }, [newCount, isSignedIn]);
  // the To buy list's link and count: signed-in readers only (the practice
  // tour has no list)
  // shelf-only mode: no Prices or To buy; After the anime in Prices' place
  const shelfOnly = useShelfOnly();
  const onAnime = pathname.startsWith("/after-the-anime");
  const showToBuy = Boolean(isSignedIn) && !isDemo() && !shelfOnly;
  const toBuyCount = useToBuy((s) => s.list?.items.length ?? 0);
  useEffect(() => {
    if (showToBuy) loadToBuyOnce();
  }, [showToBuy]);
  const onToBuy = pathname === "/to-buy";
  const toBuyLabel = toBuyCount ? `To buy: ${toBuyCount} volumes` : "To buy";
  const currentTab = fromShelf ? "shelf" : tabOf(pathname);
  // no account here: known, or still being asked and not signed in last time
  const signedOut =
    isSignedIn === false || (isSignedIn === null && !probablySignedIn());
  // the home page anyone new sees is both halves of the app, so neither lights up
  const guestHome = pathname === "/" && !search && signedOut;
  // A visitor without an account on someone's shared shelf gets no bottom
  // bar: "My shelf" there means nothing to them, and the page is its
  // owner's. The top bar's menu still has the way in
  const onSomeonesShelf = pathname.startsWith("/u/") && signedOut;
  // the price checker lives at "/", under /prices, at /series and /deals
  const onPrices =
    !fromShelf &&
    !guestHome &&
    (pathname === "/" ||
      pathname.startsWith("/prices") ||
      pathname.startsWith("/series") ||
      pathname.startsWith("/deals") ||
      budgetOf(pathname) !== null);

  // the page each tab is on, as they move around. A guest's shelf pages only
  // lead to signing in, so those aren't worth going back to
  useEffect(() => {
    if (fromShelf) return;
    if (currentTab && (currentTab !== "shelf" || isSignedIn)) {
      notePage(currentTab, here);
    }
  }, [currentTab, fromShelf, here, isSignedIn]);

  // someone else's pages shouldn't be waiting after a sign out
  useEffect(() => {
    if (isSignedIn === false) forgetSpot("shelf");
  }, [isSignedIn]);

  useEffect(() => scrollBackIfReturning(), [here]);

  // the tab you're on goes to its top page; the other goes back to where you were
  const barLink = (tab: BarTab) => ({
    to:
      tab === currentTab
        ? TAB_HOME[tab]
        : (readSpot(tab)?.path ?? TAB_HOME[tab]),
    onClick: () => leaveTabFor(tab, currentTab, here),
  });

  // My shelf in the phones' bar (the app's and a small screen's). Tapped
  // while on the shelf already, a tab, New or a series opened from it: the
  // shelf as it opens at first, on their start tab, at its top, nothing
  // open, as an Android app's bar does. From Prices, back where they were;
  // to a shelf last left on New, the shelf itself (All), at its top
  const remembered = barLink("shelf");
  const toAll = onNew || /[?&]tab=new/.test(remembered.to);
  const shelfLink =
    currentTab === "shelf"
      ? {
          to: "/shelf",
          "data-shelf-reset": true,
          onClick: () => {
            forgetShelfPlace();
            leaveTabForTop("shelf", currentTab, here);
          },
        }
      : toAll
        ? {
            to: "/shelf?tab=all",
            onClick: () => leaveTabForTop("shelf", currentTab, here),
          }
        : remembered;

  const handleLogOut = async () => {
    if (await logOut()) {
      forgetAllSpots();
      navigate("/", { viewTransition: true });
    }
  };

  // above the page and its floating add button, so the menu hanging off it
  // never ends up underneath them
  return (
    <header className="masthead relative z-30 border-b-[3px] border-double border-line bg-paper">
      <div className="px-gutter mx-auto flex h-[62px] max-w-page items-center gap-4">
        {/* in the app, a screen below the tabs: back and its name */}
        {inApp() && !isTabScreen(pathname) ? (
          <AppBackBar />
        ) : (
          // home: their shelf when signed in; signed out, the price search
          // (the same page as "Prices"), which needs no account
          <NavLink
            to={signedOut ? "/" : "/shelf"}
            viewTransition
            // in px, as a logo: a phone with its text set larger would grow
            // it into the bag and menu beside it
            className="tap group mr-auto flex items-center gap-[9px] font-brand text-[26px] leading-none tracking-[1px]"
          >
            <img
              src={logo}
              alt=""
              className="size-[30px] transition-transform duration-250 ease-ink group-hover:-rotate-10"
            />
            {/* one line, whatever the phone's text size */}
            <span className="whitespace-nowrap">Manga Tracker</span>
          </NavLink>
        )}

        {/* phones have it at the bottom, within reach of a thumb */}
        <nav
          className="flex items-center gap-[1.4rem] upto-720:hidden"
          aria-label="Main"
        >
          {/* aria-current from the same test as the look: NavLink's own
              ignores the query and treats every /prices page as off */}
          <Link
            to="/shelf"
            className={linkClass(onShelfPage || fromShelf)}
            aria-current={onShelfPage || fromShelf ? "page" : undefined}
            viewTransition
          >
            My shelf
          </Link>
          {shelfOnly ? (
            <Link
              to="/after-the-anime"
              className={linkClass(onAnime)}
              aria-current={onAnime ? "page" : undefined}
              viewTransition
              {...offlineLink(offline)}
            >
              After the anime
            </Link>
          ) : (
            <Link
              to="/"
              className={linkClass(onPrices)}
              aria-current={onPrices ? "page" : undefined}
              viewTransition
              {...offlineLink(offline)}
            >
              Prices
            </Link>
          )}
          {showToBuy && (
            <Link
              to="/to-buy"
              className={linkClass(onToBuy)}
              aria-current={onToBuy ? "page" : undefined}
              aria-label={toBuyLabel}
              viewTransition
              {...offlineLink(offline)}
            >
              To buy
              {toBuyCount > 0 && <span className={topCount}>{toBuyCount}</span>}
            </Link>
          )}
          {isSignedIn === false && (
            <NavLink
              to="/signin"
              className={({ isActive }) => linkClass(isActive)}
              viewTransition
            >
              Sign in
            </NavLink>
          )}
        </nav>

        {/* on a phone the top bar has no links: To buy sits beside the menu */}
        {showToBuy && (
          <Link
            to="/to-buy"
            className={clsx(
              "tap hidden min-h-11 min-w-11 items-center justify-center upto-720:flex",
              onToBuy ? "text-ink" : "text-ink-soft",
            )}
            aria-current={onToBuy ? "page" : undefined}
            aria-label={toBuyLabel}
            viewTransition
            {...offlineLink(offline)}
          >
            {/* a shopping bag stands for the words here: the bar is short on room */}
            <BagIcon className="size-[22px]" />
            {toBuyCount > 0 && <span className={topCount}>{toBuyCount}</span>}
          </Link>
        )}
        <SettingsMenu isSignedIn={isSignedIn} onLogOut={handleLogOut} />
        {/* a screen's ⋮ menu, at the far right as on Android
            (components/appBarMenu/AppBarMenu.tsx); empty most of the time */}
        <div id={APP_BAR_SPOT} className="contents" />
      </div>

      {/* out of the way while the keyboard is up */}
      {!onSomeonesShelf && (
        <nav
          className="bottom-bar fixed inset-x-0 bottom-0 z-20 hidden border-t-[3px] border-double border-line bg-paper pb-[env(safe-area-inset-bottom)] upto-720:flex [body:has(input:focus,textarea:focus,select:focus)_&]:hidden!"
          aria-label="Main"
          // the tab of the screen already open: back to its top, as an
          // Android app's bar does, rather than the same screen again
          onClickCapture={(e) => {
            const link = (e.target as Element).closest("a");
            if (!link) return;
            // My shelf from the shelf: always the shelf afresh (shelfLink)
            if (link.hasAttribute("data-shelf-reset")) return;
            const to = new URL(link.href);
            if (to.pathname + to.search !== pathname + search) return;
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <Link
            {...shelfLink}
            className={barClass(currentTab === "shelf" && !onNew)}
            aria-current={currentTab === "shelf" && !onNew ? "page" : undefined}
            viewTransition
          >
            <span className="bar-icon hidden">
              <ShelfIcon />
            </span>
            <span className="bar-label">My shelf</span>
          </Link>
          {isSignedIn && checksOn && (
            <Link
              to="/shelf?tab=new"
              onClick={() => leaveTabForTop("shelf", currentTab, here)}
              data-tour="tab-new"
              className={barClass(onNew)}
              aria-current={onNew ? "page" : undefined}
              data-on={onNew || undefined}
              aria-label={newCount ? `New: ${newCount} series` : "New"}
              viewTransition
              {...offlineLink(offline)}
            >
              <span className="bar-icon hidden">
                <BellIcon />
                {newCount > 0 && <span className="bar-badge">{newCount}</span>}
              </span>
              <span className="bar-label">New</span>
              {newCount > 0 && (
                <span className={`${barCount} bar-count`}>{newCount}</span>
              )}
            </Link>
          )}
          {shelfOnly ? (
            <Link
              {...barLink("anime")}
              className={barClass(onAnime)}
              aria-current={onAnime ? "page" : undefined}
              viewTransition
              {...offlineLink(offline)}
            >
              <span className="bar-icon hidden">
                <TvIcon />
              </span>
              <span className="bar-label">Anime</span>
            </Link>
          ) : (
            <Link
              {...barLink("prices")}
              className={barClass(onPrices)}
              aria-current={onPrices ? "page" : undefined}
              viewTransition
              {...offlineLink(offline)}
            >
              <span className="bar-icon hidden">
                <TagIcon />
              </span>
              <span className="bar-label">Prices</span>
            </Link>
          )}
          {isSignedIn === false && (
            <NavLink
              to="/signin"
              className={({ isActive }) => barClass(isActive)}
              viewTransition
            >
              <span className="bar-icon hidden">
                <PersonIcon />
              </span>
              <span className="bar-label">Sign in</span>
            </NavLink>
          )}
        </nav>
      )}
    </header>
  );
}
