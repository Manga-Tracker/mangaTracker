// /owner/*  The site owner's area: its tabs, with the open page under them.
// The server only answers the owner's account (ADMIN_USERNAME); anyone else
// sees the not-found page. What's in it: ownerArea.ts
import { useEffect } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import clsx from "clsx";
import { useWaiting } from "../../store/ownerWaiting";
import ErrorPage from "../Error/Error";
import { ownerStyles as styles } from "./ownerStyles";
import { TABS } from "./ownerArea";

export default function Owner() {
  const { waiting, total, problem, load } = useWaiting();
  const { pathname } = useLocation();
  // asked again on each page, so the count is never a visit old
  useEffect(() => {
    void load();
  }, [load, pathname]);

  if (problem === "refused") return <ErrorPage />;
  if (!waiting)
    return problem ? (
      <div className={styles.frame}>
        <p role="alert">
          This didn't load. Check your connection and try again.
        </p>
        <button type="button" className="btn self-start" onClick={load}>
          Try again
        </button>
      </div>
    ) : (
      <div className="skeleton h-56" aria-busy="true" />
    );

  return (
    <div className={styles.frame}>
      <nav className={styles.tabs} aria-label="Run the site">
        {TABS.map(({ to, name }) => (
          <NavLink
            key={to}
            to={to}
            // Today is the area's own address, which every other starts with
            end={to === "/owner"}
            className={({ isActive }) =>
              clsx(styles.tab, isActive && styles.tabOn)
            }
          >
            {name}
            {to === "/owner/review" && total > 0 && (
              <span className={styles.badge}>{total}</span>
            )}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
