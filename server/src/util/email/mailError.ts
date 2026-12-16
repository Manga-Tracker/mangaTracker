// what went wrong sending, without anything personal: the error's code and
// the mail server's reply code, if any
export function mailErrorCode(e: unknown) {
  const err = e as { code?: unknown; responseCode?: unknown } | null;
  const parts = [err?.code, err?.responseCode].filter(
    (p) => typeof p === "string" || typeof p === "number",
  );
  return parts.length ? parts.join(" ") : "unknown error";
}
