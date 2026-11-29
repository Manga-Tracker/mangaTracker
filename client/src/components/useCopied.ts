// Copying a link and saying "Copied" for a moment: one rule for every copy
// button. A second copy restarts the moment (an earlier one's timer never
// cuts it short), and leaving the page clears it. `copy` says whether the
// clipboard took it
import { useCallback, useEffect, useRef, useState } from "react";

export function useCopied(forMs = 2000) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        return false;
      }
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), forMs);
      return true;
    },
    [forMs],
  );
  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    setCopied(false);
  }, []);
  return { copied, copy, reset };
}
