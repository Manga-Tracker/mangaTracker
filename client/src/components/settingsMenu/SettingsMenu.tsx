import { swallowClosingTap } from "../../lib/inApp";
import { useEffect, useRef, useState } from "react";
import { useCloseOnBack } from "../../lib/closeOnBack";
import { NavLink, useLocation } from "react-router";
import { inApp } from "../../lib/inApp";
import {
  CheckIcon,
  ChevronRightIcon,
  CoffeeIcon,
  ImportIcon,
  InstallIcon,
  EyeIcon,
  EyeOffIcon,
  GearIcon,
  InfoIcon,
  QuestionIcon,
  MoonIcon,
  SettingsIcon,
  ShareIcon,
  SignOutIcon,
  BookStackIcon,
  SparkleIcon,
  LinkIcon,
  SunIcon,
  TagIcon,
} from "../icons/Icons";
import { SUPPORT_URL, stopAsking } from "../../lib/support";
import { inPlayApp } from "../../lib/playApp";
import {
  BACKGROUNDS,
  currentBackground,
  currentTheme,
  savePrefs,
  useCountry,
  useShelfOnly,
} from "../../lib/prefs";
import type { Background } from "../../lib/types";
import clsx from "clsx";
import Avatar from "../avatar/Avatar";
import { useAccount } from "../../store/account";
import { useWaiting } from "../../store/ownerWaiting";
import { useInstallWay } from "../../lib/install";
import GetAppSheet from "../installApp/GetAppSheet";
import { offlineLink, useIsOffline } from "../../lib/offline";
import { useHasYear } from "../../lib/year";

// one row of the menu: a button or link
const item =
  "flex min-h-11 w-full items-center gap-[0.65rem] rounded-[3px] px-[0.6rem] py-[0.35rem] text-left text-[0.95rem] text-ink-soft transition-[background-color,color] duration-120 ease-[ease] hover:bg-accent-wash hover:text-ink focus-visible:bg-accent-wash focus-visible:text-ink aria-pressed:font-semibold aria-pressed:text-ink [&>svg]:size-[17px] [&>svg]:shrink-0";

// each background in miniature
const thumb =
  "relative grid h-6 w-[34px] shrink-0 place-items-center overflow-hidden rounded-[2px] border-[1.5px] border-line bg-paper";
const THUMBS: Record<Background, string> = {
  // the giant sound effect, outlined
  sfx: "font-['Dela_Gothic_One','Hiragino_Sans',sans-serif] text-[15px] leading-none text-transparent [-webkit-text-stroke:1px_var(--ink-soft)]",
  // a dry-brush ensō, half out of frame
  ink: "before:absolute before:-top-1.5 before:-left-3 before:size-[30px] before:-rotate-20 before:rounded-full before:border-5 before:border-ink before:border-r-transparent before:opacity-55",
  // two sheets of paper, one askew
  pages:
    "bg-paper-2 before:absolute before:inset-x-1.5 before:inset-y-1 before:-rotate-8 before:border before:border-line-soft before:bg-card after:absolute after:inset-x-1.5 after:inset-y-1 after:border after:border-line-soft after:bg-card",
  // slanted panel gutters over a tone
  panels:
    "bg-[linear-gradient(100deg,var(--paper-2)_44%,var(--card)_44%_52%,transparent_52%),repeating-linear-gradient(-45deg,var(--line-soft)_0_1px,var(--paper)_1px_4px)]",
};

const THEME_BUTTON = "menu-theme-button";

// a dashed rule between groups of the menu
const divider = (
  <li
    className="mx-[0.6rem] my-[0.35rem] h-0 border-t-[1.5px] border-dashed border-line-soft"
    aria-hidden
  />
);

// the signed-in head of the menu: their picture, name and settings
const profileRow =
  "flex w-full items-center gap-3 rounded-[3px] px-[0.6rem] py-[0.5rem] transition-colors duration-120 hover:bg-accent-wash focus-visible:bg-accent-wash";

const styles_guestMenu =
  "tap flex items-center gap-1.5 text-[0.95rem] text-ink-soft transition-colors duration-150 hover:text-ink [&_svg]:size-5";

// one drop-down for the less-used bits of the header: light/dark, About and, signed
// in, profile, settings and logging out. Guests have no settings page, so they
// pick their background here
type Props = {
  isSignedIn: boolean | null;
  onLogOut: () => void;
};

export default function SettingsMenu({ isSignedIn, onLogOut }: Props) {
  const hasYear = useHasYear(Boolean(isSignedIn));
  const offline = useIsOffline();
  const avatar = useAccount((s) => s.account?.avatar);
  const name = useAccount((s) => s.account?.username);
  const isSiteOwner = useAccount((s) => Boolean(s.account?.isSiteOwner));
  // a helper the owner added: the way in, without the owner's counts
  const helpsRun = useAccount((s) => Boolean(s.account?.ownerRole));
  const waiting = useWaiting((s) => s.total);
  const loadAccount = useAccount((s) => s.load);
  const clearAccount = useAccount((s) => s.clear);
  // the button is their picture, so it needs the account from the start
  useEffect(() => {
    if (isSignedIn) loadAccount();
    else if (isSignedIn === false) clearAccount();
  }, [isSignedIn, loadAccount, clearAccount]);
  // remembers which page it was opened on, so changing page closes it
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [background, setBackground] = useState(currentBackground);
  const [theme, setTheme] = useState(currentTheme);
  const country = useCountry();
  const shelfOnly = useShelfOnly();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  // gone once the page changes, so coming back doesn't find it still open
  if (openOn && openOn !== pathname) setOpenOn(null);
  const open = openOn === pathname;
  const close = () => setOpenOn(null);
  // "Get the app": the stores, and installing the site where the browser
  // can, in a sheet kept outside the menu (which closes as the row is tapped)
  const installWay = useInstallWay();
  const [showGetApp, setShowGetApp] = useState(false);

  // the account's preferences can arrive after sign in, so re-read on open
  const toggle = () => {
    if (!open) {
      setBackground(currentBackground());
      setTheme(currentTheme());
      if (isSiteOwner) void useWaiting.getState().load();
    }
    setOpenOn(open ? null : pathname);
  };

  // close on a click outside (and on Android's back or Escape, below)
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      // the tour opens it to point inside, and closes it when the step ends. A
      // tap on Kenji closing it first moves him out from under their finger
      const onTour = (e.target as Element | null)?.closest?.(
        ".tour-bubble, .tour-dock",
      );
      if (!onTour && !wrapRef.current?.contains(e.target as Node)) {
        swallowClosingTap(e.target);
        close();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);
  useCloseOnBack(open, () => {
    close();
    buttonRef.current?.focus();
  });

  const pickBackground = (id: Background) => {
    setBackground(id);
    savePrefs({ background: id }, isSignedIn);
  };

  const flipTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    savePrefs({ theme: next }, isSignedIn);
  };

  return (
    <div className="relative" ref={wrapRef}>
      <button
        ref={buttonRef}
        className={isSignedIn ? "tap rounded-full" : styles_guestMenu}
        aria-expanded={open}
        aria-controls="settings-menu"
        aria-label="Menu"
        data-tour="menu"
        title="Menu"
        onClick={toggle}
      >
        {isSignedIn ? (
          <Avatar id={avatar} className="w-9" />
        ) : (
          <>
            <SettingsIcon />
            Menu
          </>
        )}
      </button>

      {open && (
        // an inked panel hanging off the header rule
        <ul
          id="settings-menu"
          // choosing anything closes it, except light/dark: there the change
          // shows right away, and people may want to flip it back
          onClick={(e) => {
            const choice = (e.target as HTMLElement).closest("a, button");
            if (
              choice &&
              choice.id !== THEME_BUTTON &&
              !choice.closest("[data-keep-open]")
            ) {
              close();
            }
          }}
          // in rem, so a phone with larger text widens it rather than wrapping
          // its rows; never taller than the screen above the bottom bar, the
          // rest scrolling inside it
          className="app-sheet absolute top-[calc(100%+12px)] right-0 z-30 max-h-[calc(100dvh-8rem)] w-[14.75rem] max-w-[calc(100vw-1.5rem)] origin-top-right overflow-y-auto overscroll-contain upto-720:max-h-[calc(100dvh-8rem-4.25rem-env(safe-area-inset-bottom))] rounded-ink border-[2.5px] border-line bg-card p-[0.4rem] shadow-[0_14px_30px_-14px_rgba(20,14,8,0.45)] animate-drop motion-reduce:animate-none"
        >
          {/* signed in, this lives on the settings page with everything else */}
          {!isSignedIn && (
            <>
              <li className="pb-[0.15rem]">
                <p
                  className="px-[0.6rem] pt-[0.4rem] pb-[0.3rem] font-brand text-[1.05rem] leading-none tracking-[0.04em]"
                  id="bg-label"
                >
                  Background
                </p>
                <ul aria-labelledby="bg-label">
                  {BACKGROUNDS.map((b) => (
                    <li key={b.id}>
                      <button
                        className={item}
                        aria-pressed={background === b.id}
                        onClick={() => pickBackground(b.id)}
                      >
                        <span className={clsx(thumb, THUMBS[b.id])} aria-hidden>
                          {b.id === "sfx" && "ド"}
                        </span>
                        {b.label}
                        {background === b.id && (
                          <CheckIcon className="ml-auto text-accent" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>

              {divider}
            </>
          )}

          {/* who's signed in, and the way to everything about them */}
          {isSignedIn && (
            <>
              <li>
                <NavLink to="/settings" className={profileRow} viewTransition>
                  <Avatar id={avatar} className="w-10 shrink-0" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold text-ink">
                      {name ?? "Your profile"}
                    </span>
                    <span className="text-[0.82rem] text-ink-soft">
                      Profile and settings
                    </span>
                  </span>
                  <ChevronRightIcon className="ml-auto size-4 shrink-0 text-ink-soft" />
                </NavLink>
              </li>
              {divider}
              {(isSiteOwner || helpsRun) && (
                <li>
                  <NavLink to="/owner" className={item} viewTransition>
                    <GearIcon />
                    Run the site
                    {waiting > 0 && (
                      <span className="ml-auto bg-accent px-1.5 font-mono text-[0.78rem] text-on-accent">
                        {waiting}
                      </span>
                    )}
                  </NavLink>
                </li>
              )}
              <li>
                <NavLink
                  to="/settings/profile#share"
                  className={item}
                  viewTransition
                >
                  <ShareIcon />
                  Share my list
                </NavLink>
              </li>
              {/* only with something in it (lib/year.ts useHasYear) */}
              {hasYear && (
                <li>
                  <NavLink to="/year" className={item} viewTransition>
                    <BookStackIcon />
                    Your year in manga
                  </NavLink>
                </li>
              )}
              <li>
                <NavLink to="/friends" className={item} viewTransition>
                  <LinkIcon />
                  Following
                </NavLink>
              </li>
              {/* laptops have this one on the shelf */}
              <li className="hidden upto-720:block">
                <NavLink
                  to="/import"
                  className={item}
                  // the tour opens this menu on phones and points here
                  data-tour="import-link"
                  viewTransition
                  {...offlineLink(offline)}
                >
                  <ImportIcon />
                  Import your list
                </NavLink>
              </li>
              {divider}
            </>
          )}

          <li>
            <button id={THEME_BUTTON} className={item} onClick={flipTheme}>
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
          </li>
          {/* the shelf-only switch, beside light/dark; stays open */}
          <li>
            <button
              type="button"
              role="switch"
              aria-checked={shelfOnly}
              className={item}
              data-keep-open
              onClick={() =>
                savePrefs(
                  {
                    shelfOnly: shelfOnly ? "off" : "on",
                    shelfOnlyAsked: "yes",
                  },
                  isSignedIn,
                )
              }
            >
              <EyeOffIcon />
              Hide prices
              <span
                aria-hidden
                className={clsx(
                  "relative ml-auto h-5 w-9 shrink-0 rounded-full transition-colors",
                  shelfOnly ? "bg-accent" : "bg-muted/45",
                )}
              >
                <span
                  className={clsx(
                    "absolute top-0.5 size-4 rounded-full bg-paper transition-[left]",
                    shelfOnly ? "left-[18px]" : "left-0.5",
                  )}
                />
              </span>
            </button>
          </li>
          {/* whose prices: one tap from here (Settings, Prices) */}
          {!shelfOnly && (
            <li>
              <NavLink to="/settings/prices" className={item} viewTransition>
                <TagIcon />
                Where you shop
                <span className="ml-auto text-[0.85rem] whitespace-nowrap text-muted">
                  {country === "ca" ? "Canada" : "US"}
                </span>
              </NavLink>
            </li>
          )}
          {/* in the app there's no website footer: its pages are here */}
          {inApp() && (
            <>
              {divider}
              <li>
                <NavLink to="/updates" className={item} viewTransition>
                  <SparkleIcon />
                  What's new
                </NavLink>
              </li>
              <li>
                <NavLink to="/faq" className={item} viewTransition>
                  <QuestionIcon />
                  FAQ
                </NavLink>
              </li>
              <li>
                <NavLink to="/about" className={item} viewTransition>
                  <InfoIcon />
                  About
                </NavLink>
              </li>
              <li>
                <NavLink to="/privacy" className={item} viewTransition>
                  <EyeIcon />
                  Privacy
                </NavLink>
              </li>
            </>
          )}
          {/* not inside the Google Play app (lib/playApp.ts), which is the
              app already */}
          {!inPlayApp() && divider}
          {!inPlayApp() && (
            <li>
              <button
                type="button"
                className={item}
                onClick={() => {
                  close();
                  setShowGetApp(true);
                }}
              >
                <InstallIcon />
                Install the app
              </button>
            </li>
          )}
          {!inPlayApp() && (
            <li>
              <a
                href={SUPPORT_URL}
                target="_blank"
                rel="noreferrer"
                className={item}
                onClick={stopAsking}
              >
                <CoffeeIcon />
                Support me
              </a>
            </li>
          )}
          {isSignedIn && (
            <>
              {divider}
              <li>
                <button className={item} onClick={onLogOut}>
                  <SignOutIcon />
                  Sign out
                </button>
              </li>
            </>
          )}
        </ul>
      )}
      {showGetApp && (
        <GetAppSheet way={installWay} onClose={() => setShowGetApp(false)} />
      )}
    </div>
  );
}
