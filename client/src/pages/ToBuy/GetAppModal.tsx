// Price alerts arrive in the app, so on the website, asking for one ("Tell
// me when it's cheaper", "+ Price alert") is a pointer to the app: a small
// dialog with its two stores, this phone's own first. Inside the app (the
// Android app runs this site) the price form opens instead
// (PriceAlertDialog.tsx). The same native dialog as the others: its own
// focus trap, Escape and backdrop
import { useEffect, useId, useRef } from "react";
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  isAndroid,
} from "../../lib/installWay";
import { formatCents } from "../../lib/prices";
import { homeStyles as styles } from "../Home/styles";

// the two stores, this phone's own first
const stores = () => {
  const iphone = { name: "Get the iPhone app", url: APP_STORE_URL };
  const android = { name: "Get the Android app", url: GOOGLE_PLAY_URL };
  return isAndroid(navigator.userAgent) ? [android, iphone] : [iphone, android];
};

export default function GetAppModal({
  name,
  alertCents,
  onClose,
}: {
  // "Vagabond, Vol. 12"
  name: string;
  // a price alert already set (in the app), if any
  alertCents: number | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={`${styles.confirm} app-dialog`}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close();
      }}
    >
      <div className={styles.confirmBox}>
        <h2 id={`${id}-title`} className={styles.confirmTitle}>
          Get price alerts in the app
        </h2>
        <p id={`${id}-body`} className={styles.confirmBody}>
          {alertCents != null
            ? `Your alert for ${name} is set at ${formatCents(alertCents)}. Change it in the Manga Tracker app.`
            : `Name your price on ${name} in the Manga Tracker app, and we'll alert you when a store gets there.`}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {stores().map((store) => (
            <a
              key={store.name}
              href={store.url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-primary"
            >
              {store.name}
            </a>
          ))}
        </div>
        <div className={styles.confirmActions}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => dialog.current?.close()}
          >
            Not now
          </button>
        </div>
      </div>
    </dialog>
  );
}
