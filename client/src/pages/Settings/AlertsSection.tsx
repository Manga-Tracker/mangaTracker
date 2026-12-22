// Settings, New releases: alerts on this device. One switch, per device: the
// browser asks its own question only after it's tapped. On an iPhone in
// Safari, alerts only work in the installed app, so it says that, with the
// way to install. Nothing at all where alerts aren't set up (lib/alerts.ts).
// While on, which kinds: new volumes, price drops. Those are the account's
// (prefs alertReleases, alertPrices), so they hold on every device.
import { useEffect, useRef, useState } from "react";
import { inApp } from "../../lib/inApp";
import { appCan, askApp, checkAppNotifications } from "../../lib/playApp";
import InstallAppButton from "../../components/installApp/InstallAppButton";
import {
  alertsWay,
  finishTurningOn,
  switchAlertsOff,
  switchAlertsOn,
} from "../../lib/alerts";
import { markChoseAlertsOff } from "../../lib/alertsAsk";
import type { AlertsWay } from "../../lib/alertsWay";
import { settingsStyles as styles } from "./styles";
import { orOffline } from "../../lib/offline";
import { useAlertChoices, savePrefs, useShelfOnly } from "../../lib/prefs";
import { useAuth } from "../../store/auth";

// the phone or browser lets this site notify now
const canNotify = () =>
  "Notification" in window && Notification.permission === "granted";

export function AlertsSection() {
  // shelf-only mode: new volumes only, never a price
  const shelfOnly = useShelfOnly();
  // null while it's being worked out
  const [way, setWay] = useState<AlertsWay | null>(null);
  const [busy, setBusy] = useState(false);
  // what's showing, for the check on coming back
  const shown = useRef<AlertsWay | null>(null);
  useEffect(() => {
    shown.current = way;
  });
  const [note, setNote] = useState<{ text: string; failed?: boolean } | null>(
    null,
  );
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // which kinds they get (on unless chosen off), as last synced
  const kinds = useAlertChoices();
  const choose = (kind: "releases" | "prices", on: boolean) => {
    savePrefs(
      kind === "releases"
        ? { alertReleases: on ? "on" : "off" }
        : { alertPrices: on ? "on" : "off" },
      isSignedIn,
    );
    const what = kind === "releases" ? "New volume" : "Price drop";
    setNote({ text: `${what} alerts ${on ? "on" : "off"}.` });
  };
  useEffect(() => {
    // back from "Turn on notifications", allowed: on, as they meant
    void finishTurningOn().then((done) => {
      if (done !== "on") return void alertsWay().then(setWay);
      setWay("on");
      setNote({ text: "On for this device." });
    });
    // back from the phone's own settings ("Then come back here"): asked
    // again, and allowed there means on here, which is why they went
    const check = async () => {
      if (document.hidden) return;
      const was = shown.current;
      const now = await alertsWay();
      setWay(now);
      if (was !== "blocked" || now !== "off" || !canNotify()) return;
      if ((await switchAlertsOn()) !== "on") return;
      markChoseAlertsOff(false);
      setWay("on");
      setNote({ text: "On for this device." });
    };
    // the app knows if Android's setting changed while away: asked only on
    // coming back into view (Settings only: nowhere else opens anything)
    const askTheApp = () => {
      if (!document.hidden) checkAppNotifications();
    };
    document.addEventListener("visibilitychange", check);
    document.addEventListener("visibilitychange", askTheApp);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      document.removeEventListener("visibilitychange", askTheApp);
      window.removeEventListener("focus", check);
    };
  }, []);

  if (!way || way === "hidden") return null;

  const flip = async (on: boolean) => {
    setBusy(true);
    setNote(null);
    // their own choice here: Kenji never asks again or switches it back on
    markChoseAlertsOff(!on);
    // in the app, on goes through the app: it sees Android's own setting and
    // shows its question or switch, then opens this page again with alerts on
    if (on && appCan("notifications")) {
      askApp("notifications");
      setBusy(false);
      return;
    }
    if (on) {
      const now = await switchAlertsOn();
      if (now === "failed") {
        setNote({
          text: orOffline("That didn't work. Try again."),
          failed: true,
        });
        setWay("off");
      } else {
        setWay(now);
        if (now === "on") setNote({ text: "On for this device." });
      }
    } else {
      await switchAlertsOff();
      setWay("off");
      setNote({ text: "Off for this device." });
    }
    setBusy(false);
  };

  return (
    <section className={styles.section} aria-labelledby="set-alerts">
      <h3 id="set-alerts" className={styles.heading}>
        Alerts on this device
      </h3>
      <p className={styles.body}>
        {shelfOnly
          ? "A volume for your shelf the day it's out or a week before."
          : "A volume for your shelf the day it's out or a week before, price drops on your To buy list and your series' next volumes, and when one hits your price."}
      </p>
      {way === "installFirst" && (
        <>
          <p className={styles.body}>
            On iPhone, alerts work in the app. Install it, open it, and switch
            them on there.
          </p>
          <div className={styles.actions}>
            <InstallAppButton className="btn btn-secondary">
              Install the app
            </InstallAppButton>
          </div>
        </>
      )}
      {way === "unsupported" && (
        <p className={styles.body}>This browser can't show alerts.</p>
      )}
      {way === "blocked" && (
        <>
          <p className={styles.body}>Alerts are blocked for Manga Tracker.</p>
          {appCan("notifications") ? (
            // the app shows Android's question, or its notification switch;
            // back here, it's checked again and switched on
            <div className={styles.actions}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => askApp("notifications")}
              >
                Turn on notifications
              </button>
            </div>
          ) : inApp() ? (
            <ul className={styles.plainList}>
              <li>Android: Settings, Apps, Manga Tracker, Notifications.</li>
              <li>iPhone: Settings, Notifications, Manga Tracker.</li>
            </ul>
          ) : (
            <ul className={styles.plainList}>
              <li>
                Chrome or Edge: the icon left of the address, then
                Notifications, Allow.
              </li>
              <li>Safari on a Mac: Settings, Websites, Notifications.</li>
              <li>
                The app on iPhone: Settings, Notifications, Manga Tracker.
              </li>
            </ul>
          )}
          {!appCan("notifications") && (
            <p className={styles.body}>Then come back here.</p>
          )}
        </>
      )}
      {(way === "on" || way === "off") && (
        <>
          <label className={styles.row}>
            <input
              type="checkbox"
              // an on/off setting: Android's switch in the app (index.css)
              className="app-switch"
              checked={way === "on"}
              disabled={busy}
              onChange={(e) => void flip(e.target.checked)}
            />
            Send alerts to this device
          </label>
          {/* only while on: a greyed-out choice gave no reason */}
          {way === "on" && (
            <>
              <p className={styles.body}>Send alerts for:</p>
              <label className={styles.row}>
                <input
                  type="checkbox"
                  // an on/off setting: Android's switch in the app (index.css)
                  className="app-switch"
                  checked={kinds.releases}
                  onChange={(e) => choose("releases", e.target.checked)}
                />
                New volumes
              </label>
              {!shelfOnly && (
                <label className={styles.row}>
                  <input
                    type="checkbox"
                    // an on/off setting: Android's switch in the app (index.css)
                    className="app-switch"
                    checked={kinds.prices}
                    onChange={(e) => choose("prices", e.target.checked)}
                  />
                  Price drops
                </label>
              )}
              <p className={styles.body}>
                We'll never nag you. Just good news for your shelf, once a day
                at most.
              </p>
            </>
          )}
          <div className={styles.actions}>
            <span
              className={note?.failed ? styles.failed : styles.saved}
              role="status"
            >
              {note?.text}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
