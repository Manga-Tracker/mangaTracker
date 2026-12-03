// "Install the app": opens the "Get the app" sheet, with the App Store, the
// Google Play beta and, where the browser can, installing the site. Shown
// everywhere but inside the Google Play app (lib/playApp.ts), which is the
// app already. The account menu has its own row for it.
import { useState, type ReactNode } from "react";
import { useInstallWay } from "../../lib/install";
import { inPlayApp } from "../../lib/playApp";
import GetAppSheet from "./GetAppSheet";

type Props = { className: string; children: ReactNode };

export default function InstallAppButton({ className, children }: Props) {
  const way = useInstallWay();
  const [open, setOpen] = useState(false);
  if (inPlayApp()) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && <GetAppSheet way={way} onClose={() => setOpen(false)} />}
    </>
  );
}
