// /owner/catalog?series=  A series' page as the owner has it: its facts, its
// volumes (added, corrected, hidden), its box sets, and where its anime
// ends. The owner's word is laid over what the catalogs find and no
// background job writes it, so an edit stays. Each change asks why, goes
// in the Log and can be undone there (server src/owner/catalog*.ts).
// Moderators edit too; a viewer looks
import { noteRecent, recentOf } from "../../lib/ownerRecent";
import RecentList from "./RecentList";
import { pricesStyles } from "../Prices/styles";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  catalogActions as act,
  getCatalogSeries,
  reaches,
  SERIES_STATUSES,
  type CatalogSeries,
  type OwnerVolume,
} from "../../lib/owner";
import { seriesPath, volumePath } from "../../lib/pricePaths";
import { useOwnerMe } from "../../store/ownerWaiting";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
// "" is "none": back to the catalogs'
const orNull = (text: string) => text.trim() || null;
// a number typed, null for none; something else is left out (undefined)
const numberOrNull = (text: string) => {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
};
const DAY = "2026-03-17, or 2026-03 for a month";

export default function Catalog() {
  usePrivatePage("Catalog");
  const [params, setParams] = useSearchParams();
  const asked = params.get("series") ?? "";
  const [typed, setTyped] = useState(asked);
  const [series, setSeries] = useState<CatalogSeries | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loads, setLoads] = useState(0);
  const me = useOwnerMe((s) => s.me);
  const canEdit = reaches(me?.role, "moderator");

  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    getCatalogSeries(asked, controller.signal).then(
      (got) => {
        setSeries(got);
        setProblem(null);
        noteRecent("catalog", { key: got.name, label: got.name });
      },
      (e: Error) => {
        if (controller.signal.aborted) return;
        setSeries(null);
        setProblem(e.message);
      },
    );
    return () => controller.abort();
  }, [asked, loads]);
  // the editor starts afresh after a change (its key), so it's said here
  const [said, setSaid] = useState<string | null>(null);
  const reload = () => {
    setLoads((n) => n + 1);
    setSaid(
      "Saved. Pages show it within a few minutes, a new cover within the hour.",
    );
  };

  const open = (e: FormEvent) => {
    e.preventDefault();
    setSaid(null);
    if (typed.trim()) setParams({ series: typed.trim() });
  };

  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>Catalog</h1>
      <p className={styles.sub}>
        Change what a series&apos;s page says. Your edits sit over what the
        catalogs find, and no background job changes them. Each one asks why,
        goes in the Log, and can be undone there.
      </p>
      <form className="flex flex-wrap gap-2" onSubmit={open}>
        <input
          className={clsx(form.input, "w-auto! flex-1")}
          value={typed}
          maxLength={200}
          placeholder="A series' name: Frieren"
          aria-label="Series"
          onChange={(e) => setTyped(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          Open
        </button>
      </form>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      <p role="status" className={styles.note}>
        {said ?? ""}
      </p>
      {!asked && (
        <RecentList
          items={recentOf("catalog")}
          to={(item) =>
            `/owner/catalog?${new URLSearchParams({ series: item.key })}`
          }
        />
      )}
      {asked && !series && !problem && (
        <div className="skeleton h-64" aria-busy="true" />
      )}
      {series && (
        <SeriesEditor
          // a fresh editor for each series, and after each change: what
          // the forms show is always what's saved now
          key={`${series.slug}:${loads}`}
          series={series}
          canEdit={canEdit}
          isOwner={reaches(me?.role, "owner")}
          onChanged={reload}
        />
      )}
    </div>
  );
}

function SeriesEditor({
  series,
  canEdit,
  isOwner,
  onChanged,
}: {
  series: CatalogSeries;
  canEdit: boolean;
  isOwner: boolean;
  onChanged: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={styles.title}>{series.name}</h2>
        <Link className={styles.link} to={seriesPath(series.name)}>
          Its page
        </Link>
      </div>
      <Facts series={series} canEdit={canEdit} onChanged={onChanged} />
      <Volumes series={series} canEdit={canEdit} onChanged={onChanged} />
      <BoxSets
        series={series}
        canEdit={canEdit}
        isOwner={isOwner}
        onChanged={onChanged}
      />
      <Anime series={series} canEdit={canEdit} onChanged={onChanged} />
    </>
  );
}

type Part = {
  series: CatalogSeries;
  canEdit: boolean;
  onChanged: () => void;
  // the owner's alone: adding and removing box sets (store links on a
  // public page)
  isOwner?: boolean;
};

function Facts({ series, canEdit, onChanged }: Part) {
  const set = series.facts;
  const [description, setDescription] = useState(set?.description ?? "");
  const [status, setStatus] = useState(set?.status ?? "");
  const [volumes, setVolumes] = useState(set?.volumes?.toString() ?? "");
  const [cover, setCover] = useState(set?.coverUrl ?? "");
  return (
    <section className={styles.panel} aria-labelledby="facts-title">
      <h3 id="facts-title" className={styles.title}>
        Facts
      </h3>
      <p className={styles.note}>
        Leave one empty to use the catalogs&apos; (shown faded). The status and
        volume count also decide where the page&apos;s list of volumes ends.
      </p>
      <label className={form.field}>
        <span className={form.label}>Description</span>
        <textarea
          className={clsx(form.input, "min-h-28")}
          value={description}
          maxLength={3000}
          readOnly={!canEdit}
          placeholder={series.info?.description ?? ""}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3 upto-520:grid-cols-1">
        <label className={form.field}>
          <span className={form.label}>Status</span>
          <select
            className={form.select}
            value={status}
            disabled={!canEdit}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">
              The catalogs&apos; ({statusName(series.info?.status)})
            </option>
            {SERIES_STATUSES.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={form.field}>
          <span className={form.label}>Volumes in Japan</span>
          <input
            className={form.input}
            type="number"
            min={1}
            max={500}
            value={volumes}
            readOnly={!canEdit}
            placeholder={series.info?.volumes?.toString() ?? "unknown"}
            onChange={(e) => setVolumes(e.target.value)}
          />
        </label>
      </div>
      <label className={form.field}>
        <span className={form.label}>
          Cover (an AniList or MangaUpdates image address)
        </span>
        <input
          className={form.input}
          value={cover}
          maxLength={300}
          readOnly={!canEdit}
          placeholder={series.info?.coverUrl ?? ""}
          onChange={(e) => setCover(e.target.value)}
        />
      </label>
      {canEdit && (
        <Reasoned
          label="Save facts"
          run={(reason) =>
            act.facts(
              series,
              {
                description: orNull(description),
                status: orNull(status),
                volumes: numberOrNull(volumes),
                coverUrl: orNull(cover),
              },
              reason,
            )
          }
          onDone={onChanged}
        />
      )}
    </section>
  );
}

const statusName = (status: string | null | undefined) =>
  SERIES_STATUSES.find(([value]) => value === status)?.[1] ?? "unknown";

function Volumes({ series, canEdit, onChanged }: Part) {
  const mine = new Map(series.volumes.map((v) => [v.isbn13, v]));
  const hidden = series.volumes.filter((v) => v.hidden);
  return (
    <section className={styles.panel} aria-labelledby="volumes-title">
      <h3 id="volumes-title" className={styles.title}>
        Volumes
      </h3>
      <p className={styles.note}>
        A volume you add with a number takes the place of the book the page has
        for that number.
      </p>
      <ul className={styles.rows}>
        {series.page.volumes.map((v) => (
          <VolumeRow
            key={v.isbn13}
            series={series}
            volume={v}
            edit={mine.get(v.isbn13) ?? null}
            canEdit={canEdit}
            onChanged={onChanged}
          />
        ))}
      </ul>
      {hidden.length > 0 && (
        <>
          <h4 className="font-semibold">Hidden</h4>
          <ul className={styles.rows}>
            {hidden.map((v) => (
              <li key={v.isbn13} className={styles.row}>
                <span>
                  {v.isbn13}
                  {v.title ? ` · ${v.title}` : ""}
                </span>
                {canEdit && (
                  <Reasoned
                    label="Show again"
                    run={(reason) =>
                      act.volume(series, v.isbn13, { hidden: false }, reason)
                    }
                    onDone={onChanged}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {canEdit && <AddVolume series={series} onChanged={onChanged} />}
    </section>
  );
}

function VolumeRow({
  series,
  volume,
  edit,
  canEdit,
  onChanged,
}: {
  series: CatalogSeries;
  volume: CatalogSeries["page"]["volumes"][number];
  edit: OwnerVolume | null;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const [title, setTitle] = useState(edit?.title ?? "");
  const [published, setPublished] = useState(edit?.published ?? "");
  const [cover, setCover] = useState(edit?.coverUrl ?? "");
  return (
    <li className="flex flex-col gap-2 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          <b>
            {volume.volume !== null ? `Vol. ${volume.volume}` : "No number"}
          </b>{" "}
          <Link
            className={styles.link}
            to={volumePath(volume.isbn13, volume.title)}
          >
            {volume.title}
          </Link>
        </span>
        <span className={styles.note}>
          {volume.published ?? "no date"} · {volume.isbn13}
          {edit && <span className={clsx(styles.chip, "ml-2")}>Edited</span>}
        </span>
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Reasoned
            label="Correct"
            run={(reason) =>
              act.volume(
                series,
                volume.isbn13,
                {
                  title: orNull(title),
                  published: orNull(published),
                  coverUrl: orNull(cover),
                },
                reason,
              )
            }
            onDone={onChanged}
          >
            <label className={form.field}>
              <span className={form.label}>Title</span>
              <input
                className={form.input}
                value={title}
                maxLength={300}
                placeholder={volume.title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className={form.field}>
              <span className={form.label}>Release day</span>
              <input
                className={form.input}
                value={published}
                placeholder={volume.published ?? DAY}
                onChange={(e) => setPublished(e.target.value)}
              />
            </label>
            <label className={form.field}>
              <span className={form.label}>
                Cover (AniList, MangaUpdates, Hardcover, Penguin Random House,
                MangaDex or Google Books image address)
              </span>
              <input
                className={form.input}
                value={cover}
                maxLength={300}
                onChange={(e) => setCover(e.target.value)}
              />
            </label>
          </Reasoned>
          <Reasoned
            label="Hide"
            danger
            run={(reason) =>
              act.volume(series, volume.isbn13, { hidden: true }, reason)
            }
            onDone={onChanged}
          />
          {edit && (
            <Reasoned
              label="Back to the catalogs'"
              run={(reason) => act.forgetVolume(series, volume.isbn13, reason)}
              onDone={onChanged}
            />
          )}
        </div>
      )}
    </li>
  );
}

function AddVolume({
  series,
  onChanged,
}: {
  series: CatalogSeries;
  onChanged: () => void;
}) {
  const [isbn, setIsbn] = useState("");
  const [number, setNumber] = useState("");
  const [title, setTitle] = useState("");
  const [published, setPublished] = useState("");
  return (
    <Reasoned
      label="Add a volume"
      run={(reason) =>
        act.volume(
          series,
          isbn.trim(),
          {
            volume: numberOrNull(number),
            title: orNull(title),
            published: orNull(published),
            hidden: false,
          },
          reason,
        )
      }
      onDone={onChanged}
    >
      <div className="grid grid-cols-2 gap-3 upto-520:grid-cols-1">
        <label className={form.field}>
          <span className={form.label}>ISBN</span>
          <input
            className={form.input}
            value={isbn}
            inputMode="numeric"
            onChange={(e) => setIsbn(e.target.value)}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>Volume number</span>
          <input
            className={form.input}
            type="number"
            min={0.5}
            step={0.5}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
        </label>
      </div>
      <label className={form.field}>
        <span className={form.label}>Title</span>
        <input
          className={form.input}
          value={title}
          maxLength={300}
          placeholder={`${series.name}, Vol. ${number || "1"}`}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className={form.field}>
        <span className={form.label}>Release day</span>
        <input
          className={form.input}
          value={published}
          placeholder={DAY}
          onChange={(e) => setPublished(e.target.value)}
        />
      </label>
    </Reasoned>
  );
}

function BoxSets({ series, canEdit, onChanged, isOwner }: Part) {
  const hidden = series.facts?.hiddenSetUrls ?? [];
  const found = series.page.boxSets.filter((s) => !s.owner && s.url);
  const [title, setTitle] = useState("");
  const [store, setStore] = useState("");
  const [price, setPrice] = useState("");
  const [url, setUrl] = useState("");
  return (
    <section className={styles.panel} aria-labelledby="sets-title">
      <h3 id="sets-title" className={styles.title}>
        Box sets
      </h3>
      {series.sets.length > 0 && (
        <ul className={styles.rows}>
          {series.sets.map((s) => (
            <li key={s.id} className={styles.row}>
              <span>
                <b>{s.title}</b> · {s.store} · {dollars(s.priceCents)}{" "}
                <span className={styles.chip}>Added</span>
              </span>
              {isOwner && (
                <Reasoned
                  label="Remove"
                  danger
                  run={(reason) => act.removeSet(series, s.id, reason)}
                  onDone={onChanged}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {found.length > 0 && (
        <>
          <h4 className="font-semibold">Found by the price checks</h4>
          <ul className={styles.rows}>
            {found.map((s) => (
              <li key={s.url!} className={styles.row}>
                <span>
                  {s.store} · {dollars(s.priceCents)}
                </span>
                {canEdit && (
                  <Reasoned
                    label="Hide"
                    danger
                    run={(reason) => act.hideSet(series, s.url!, true, reason)}
                    onDone={onChanged}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {hidden.length > 0 && (
        <>
          <h4 className="font-semibold">Hidden</h4>
          <ul className={styles.rows}>
            {hidden.map((link) => (
              <li key={link} className={styles.row}>
                <span className="min-w-0 truncate">{link}</span>
                {canEdit && (
                  <Reasoned
                    label="Show again"
                    run={(reason) => act.hideSet(series, link, false, reason)}
                    onDone={onChanged}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {!series.sets.length && !found.length && !hidden.length && (
        <p className={styles.note}>None on the page yet.</p>
      )}
      {isOwner && (
        <Reasoned
          label="Add a box set"
          run={(reason) =>
            act.addSet(
              series,
              {
                title: title.trim(),
                store: store.trim(),
                priceCents: Math.round(Number(price) * 100),
                url: url.trim(),
              },
              reason,
            )
          }
          onDone={onChanged}
        >
          <label className={form.field}>
            <span className={form.label}>What it is</span>
            <input
              className={form.input}
              value={title}
              maxLength={200}
              placeholder="Box Set 1 (Vols. 1-12)"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-3 upto-520:grid-cols-1">
            <label className={form.field}>
              <span className={form.label}>Store</span>
              <input
                className={form.input}
                value={store}
                maxLength={60}
                onChange={(e) => setStore(e.target.value)}
              />
            </label>
            <label className={form.field}>
              <span className={form.label}>Price (US$)</span>
              <input
                className={form.input}
                type="number"
                min={0.01}
                step={0.01}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
          </div>
          <label className={form.field}>
            <span className={form.label}>The store&apos;s page (https://)</span>
            <input
              className={form.input}
              value={url}
              maxLength={500}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
        </Reasoned>
      )}
    </section>
  );
}

function Anime({ series, canEdit, onChanged }: Part) {
  const [label, setLabel] = useState("");
  const [chapter, setChapter] = useState("");
  const [volume, setVolume] = useState("");
  return (
    <section className={styles.panel} aria-labelledby="anime-title">
      <h3 id="anime-title" className={styles.title}>
        After the anime
      </h3>
      {series.anime.length ? (
        <ul className={styles.rows}>
          {series.anime.map((stop) => (
            <li key={stop.label} className={styles.row}>
              <span>
                <b>{stop.label}</b> · ends at chapter {stop.endChapter ?? "?"} ·
                read from vol. {stop.nextVolume ?? "?"}
              </span>
              {stop.corrected && <span className={styles.chip}>Corrected</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.note}>
          No page yet. Add a season below and the page appears.
        </p>
      )}
      {series.fixes.length > 0 && (
        <>
          <h4 className="font-semibold">Corrections on the page</h4>
          <ul className={styles.rows}>
            {series.fixes.map((fix) => (
              <li key={fix.id} className={styles.row}>
                <span>
                  {fix.label}: chapter {fix.chapter ?? "?"}, vol.{" "}
                  {fix.volume ?? "?"}
                  <span className={styles.rowWhat}>{fix.source}</span>
                </span>
                {canEdit && (
                  <Reasoned
                    label="Remove"
                    danger
                    run={(reason) => act.removeAnime(fix.id, reason)}
                    onDone={onChanged}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {canEdit && (
        <Reasoned
          label="Set where a season ends"
          run={(reason) =>
            act.anime(
              series,
              {
                label: label.trim(),
                chapter: numberOrNull(chapter) ?? null,
                volume: numberOrNull(volume) ?? null,
              },
              reason,
            )
          }
          onDone={onChanged}
        >
          <label className={form.field}>
            <span className={form.label}>
              Season, as the page names it (a new name adds one)
            </span>
            <input
              className={form.input}
              value={label}
              maxLength={60}
              list="anime-seasons"
              placeholder="Season 2"
              onChange={(e) => setLabel(e.target.value)}
            />
            <datalist id="anime-seasons">
              {series.anime.map((stop) => (
                <option key={stop.label} value={stop.label} />
              ))}
            </datalist>
          </label>
          <div className="grid grid-cols-2 gap-3 upto-520:grid-cols-1">
            <label className={form.field}>
              <span className={form.label}>Last chapter it adapts</span>
              <input
                className={form.input}
                type="number"
                min={0}
                step={0.1}
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
              />
            </label>
            <label className={form.field}>
              <span className={form.label}>Volume to read from</span>
              <input
                className={form.input}
                type="number"
                min={1}
                value={volume}
                onChange={(e) => setVolume(e.target.value)}
              />
            </label>
          </div>
        </Reasoned>
      )}
    </section>
  );
}
