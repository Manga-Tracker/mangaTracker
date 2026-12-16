// An expected hitch (a site asking us to slow down, a day's lookups used
// up): logged as a warning, so the log's errors are the ones worth reading.
// Railway marks anything on stderr as an error, so in production it's a
// JSON line on stdout that names its own level
export function warn(...parts: unknown[]) {
  const message = parts.map(String).join(" ");
  if (process.env.NODE_ENV === "production")
    console.log(JSON.stringify({ level: "warn", message }));
  else console.warn(message);
}
