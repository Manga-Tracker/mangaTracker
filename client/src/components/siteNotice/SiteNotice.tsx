// The line under the header the owner sets in the owner area's Settings
// ("Prices are slow today"), and a word when the site is read-only for
// maintenance. Asked once a visit; nothing at all when there's neither
import { useEffect, useState } from "react";
import { getJson } from "../../lib/api";
import { isDemo } from "../../lib/demo";

type Notice = {
  notice: { text: string; tone: "info" | "warning" } | null;
  readOnly: boolean;
};

const band =
  "border-b-[1.5px] border-line px-gutter py-1.5 text-center text-[0.85rem] leading-[1.4] text-balance";

export default function SiteNotice() {
  const [got, setGot] = useState<Notice | null>(null);
  useEffect(() => {
    if (isDemo()) return;
    const controller = new AbortController();
    getJson<Notice>("/api/site/notice", controller.signal)
      .then(setGot)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  if (!got) return null;
  const lines = [
    got.readOnly &&
      "Manga Tracker is read-only for a few minutes while it's being looked after. You can look around; changes will work again soon.",
    got.notice?.text,
  ].filter(Boolean);
  if (!lines.length) return null;
  const warning = got.readOnly || got.notice?.tone === "warning";
  return (
    <div
      role="status"
      className={`${band} ${warning ? "bg-accent text-on-accent" : "bg-accent-wash text-ink"}`}
    >
      {lines.join(" ")}
    </div>
  );
}
