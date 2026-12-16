// /owner/*  The site owner's area: its tabs, with the open page under them.
// The server only answers the owner's account (ADMIN_USERNAME); anyone else
// sees the not-found page. What's in it: ownerArea.ts
import { useEffect } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router";
import clsx from "clsx";
import { reaches } from "../../lib/owner";
import { useOwnerMe, useWaiting } from "../../store/ownerWaiting";
import ErrorPage from "../Error/Error";
import { ownerStyles as styles } from "./ownerStyles";
import { GROUPS, TABS } from "./ownerArea";

export default function Owner() {
  const { waiting, total, problem, load } = useWaiting();
  const me = useOwnerMe();
  const loadMe = me.load;
  const { pathname } = useLocation();
  // the queues' counts: a moderator works them too
  const seesQueues = reaches(me.me?.role, "moderator");
  // who you are here, once a visit to the area
  useEffect(() => {
    void loadMe();
  }, [loadMe]);
  // asked again on each page, so the count is never a visit old
  useEffect(() => {
    if (seesQueues) void load();
  }, [load, pathname, seesQueues]);

  if (me.problem === "refused") return <ErrorPage />;
  if (!me.me)
    return me.problem ? (
      <div className={styles.frame}>
        <p role="alert">
          This didn't load. Check your connection and try again.
        </p>
        <button type="button" className="btn self-start" onClick={loadMe}>
          Try again
        </button>
      </div>
    ) : (
      <div className="skeleton h-56" aria-busy="true" />
    );
  const tabs = TABS.filter((tab) => reaches(me.me!.role, tab.min));
  const isThis = (to: string) =>
    to === "/owner"
      ? pathname === "/owner" || pathname === "/owner/"
      : pathname === to || pathname.startsWith(`${to}/`);
  // a helper's way in is the first tab their role sees
  const here = tabs.find((tab) => isThis(tab.to));
  const mine = Boolean(here);
  if (!mine) return <Navigate to={tabs[0]!.to} replace />;
  if (seesQueues && problem === "refused") return <ErrorPage />;
  if (seesQueues && !waiting)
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
      <nav aria-label="Run the site" className="flex flex-col">
        {/* the three kinds of work; the one open shows its tabs below */}
        <div className={styles.groups}>
          {GROUPS.map((group) => {
            const first = tabs.find((tab) => tab.group === group);
            if (!first) return null;
            const open = here!.group === group;
            return (
              <Link
                key={group}
                to={first.to}
                aria-current={open ? "true" : undefined}
                className={clsx(styles.group, open && styles.groupOn)}
              >
                {group}
                {/* what's waiting shows from anywhere */}
                {group === "Work" && seesQueues && total > 0 && (
                  <span className={styles.badge}>
                    {total}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </Link>
            );
          })}
        </div>
        <div className={styles.tabs}>
          {tabs
            .filter((tab) => tab.group === here!.group)
            .map(({ to, name }) => (
              <NavLink
                key={to}
                to={to}
                // Today is the area's own address, which every other
                // starts with
                end={to === "/owner"}
                className={({ isActive }) =>
                  clsx(styles.tab, isActive && styles.tabOn)
                }
              >
                {name}
                {to === "/owner/review" && total > 0 && (
                  <span className={styles.badge}>
                    {total}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </NavLink>
            ))}
        </div>
      </nav>
      <Outlet />
    </div>
  );
}
