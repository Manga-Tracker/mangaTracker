// The popup's rows for an In Japan card (ReleaseModal.tsx): every volume out
// in Japan past theirs, as the English list has its volumes. A row opens the
// stores in Japan selling that volume, each a link to it there
// (lib/japanStores.ts); one open at a time, their next one to start with.
// A volume's ISBN is asked for when its row opens (the library is asked
// once a second, so never for all of them at once); until it comes, one
// line says so, then each store opens the book, or searches for it when the
// catalogue has no ISBN yet (the newest volumes)
import { useEffect, useState } from "react";
import { ChevronDownIcon } from "../../components/icons/Icons";
import { japanStores } from "../../lib/japanStores";
import { getJapanVolume, type JapanVolumeFacts } from "../../lib/japanVolume";
import { homeStyles as styles } from "./styles";

function Stores({ name, volume }: { name: string; volume: number }) {
  const [facts, setFacts] = useState<JapanVolumeFacts | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void getJapanVolume(name, volume, controller.signal).then((found) => {
      if (!controller.signal.aborted) setFacts(found);
    });
    return () => controller.abort();
  }, [name, volume]);

  if (!facts)
    return (
      <p className={styles.modalStoresWait} role="status">
        Finding vol. {volume}…
      </p>
    );
  return (
    <ul className={styles.modalStores}>
      {japanStores({ name, volume, ...facts }).map((s) => (
        <li key={s.store} className={styles.modalStore}>
          <a
            href={s.url}
            target="_blank"
            rel={
              s.affiliate
                ? "sponsored noopener noreferrer"
                : "noopener noreferrer"
            }
            className={styles.modalRowLink}
          >
            {s.store}
            <span className={styles.modalRowGo}>
              {s.exact ? "Go to store" : "Search store"}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

type Props = { name: string; volumes: number[] };

export default function JapanStoreRows({ name, volumes }: Props) {
  // the row they opened; null: they closed it. Nothing picked yet, or one
  // no longer listed (a check came back while it was open): their next
  const [picked, setPicked] = useState<number | null | undefined>();
  const open =
    picked === null
      ? null
      : picked !== undefined && volumes.includes(picked)
        ? picked
        : (volumes[0] ?? null);
  return volumes.map((v) => {
    const shown = open === v;
    return (
      <li key={v} className={styles.modalJapanRow}>
        <button
          type="button"
          className={styles.modalRowLink}
          aria-expanded={shown}
          aria-controls={`japan-stores-${v}`}
          onClick={() => setPicked(shown ? null : v)}
        >
          Vol. {v}
          <span className={styles.modalRowGo}>
            {shown ? "Hide stores" : "See stores"}
            <ChevronDownIcon
              aria-hidden
              className={`ml-1 inline size-3.5 transition-transform motion-reduce:transition-none ${shown ? "rotate-180" : ""}`}
            />
          </span>
        </button>
        <div id={`japan-stores-${v}`}>
          {/* keyed: another series' answer never shows under this one */}
          {shown && <Stores key={name} name={name} volume={v} />}
        </div>
      </li>
    );
  });
}
