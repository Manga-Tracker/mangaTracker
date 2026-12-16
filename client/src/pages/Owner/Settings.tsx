// /owner/settings  The site's switches and limits without a deploy, the
// notice at the top of every page, read-only mode, every background job
// (run now, pause), old addresses sent to new ones, and restarting the
// server. Each change asks why and goes in the Log. Keys and passwords stay
// in Railway, never here (server src/owner/siteSettings.ts)
import Team from "./Team";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  getJobs,
  getRedirects,
  getSettings,
  pauseJob,
  removeRedirect,
  restartServer,
  runJob,
  saveSetting,
  setRedirect,
  type Job,
  type Setting,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { pricesStyles } from "../Prices/styles";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const ago = (iso: string | null) => {
  if (!iso) return "not yet";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
};

function SettingRow({
  setting,
  onSaved,
}: {
  setting: Setting;
  onSaved: (applies: "now" | "restart") => void;
}) {
  const [value, setValue] = useState(setting.value);
  const changed = value !== setting.value;
  const field =
    setting.type === "switch" || setting.type === "choice" ? (
      <select
        className={clsx(form.select, "w-auto!")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={setting.name}
      >
        {setting.type === "switch" && value === "" && (
          <option value="">
            {setting.key === "READ_ONLY" ? "off" : "Default (on in production)"}
          </option>
        )}
        {(setting.type === "switch"
          ? // read-only's empty value already says "off": not twice
            setting.key === "READ_ONLY" && value === ""
            ? ["on"]
            : ["on", "off"]
          : setting.choices!
        ).map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
    ) : (
      <input
        className={clsx(form.input, setting.type === "number" && "w-32!")}
        type={setting.type === "number" ? "number" : "text"}
        min={setting.min}
        max={setting.max}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={setting.name}
      />
    );
  return (
    <li className="flex flex-col gap-2 border-t border-line-soft py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={styles.rowName}>{setting.name}</span>
        <span className={styles.note}>
          {setting.applies === "restart" ? "After a restart" : "At once"}
          {setting.fromOwner
            ? ` · set here (Railway: ${setting.railway || "unset"})`
            : setting.railway
              ? " · from Railway"
              : " · not set"}
        </span>
      </div>
      {setting.help && <p className={styles.note}>{setting.help}</p>}
      <div className="flex flex-wrap items-start gap-2">
        {field}
        {changed && (
          <p className={clsx(styles.note, "basis-full font-medium text-ink")}>
            Not saved yet: still {setting.value || "the default"}.{" "}
            <button
              type="button"
              className={styles.link}
              onClick={() => setValue(setting.value)}
            >
              Put it back
            </button>
          </p>
        )}
        {changed && (
          <Reasoned
            label="Save"
            done={`Saved ${setting.name}.`}
            run={(reason) =>
              saveSetting(setting.key, value, reason).then((r) =>
                onSaved(r.applies),
              )
            }
          />
        )}
        {setting.fromOwner && !changed && (
          <Reasoned
            label="Back to Railway's"
            run={(reason) =>
              saveSetting(setting.key, null, reason).then((r) =>
                onSaved(r.applies),
              )
            }
          />
        )}
      </div>
    </li>
  );
}

function JobRow({ job, onChanged }: { job: Job; onChanged: () => void }) {
  return (
    <li className="flex flex-col gap-2 border-t border-line-soft py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={styles.rowName}>{job.name}</span>
        <span className={styles.note}>
          {job.running ? "Running now" : `Last ran ${ago(job.lastEnd)}`} · every{" "}
          {job.everyMinutes >= 60
            ? `${Math.round(job.everyMinutes / 60)} h`
            : `${job.everyMinutes} min`}{" "}
          · {job.runs} runs since the server started
        </span>
      </div>
      {job.paused && (
        <span className={clsx(styles.chipHot, "self-start")}>Paused</span>
      )}
      {job.lastError && (
        <p className={styles.problem}>Last run failed: {job.lastError}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {!job.running && (
          <Reasoned
            label="Run now"
            run={(reason) => runJob(job.name, reason)}
            onDone={onChanged}
          />
        )}
        <Reasoned
          label={job.paused ? "Resume" : "Pause"}
          danger={!job.paused}
          run={(reason) => pauseJob(job.name, !job.paused, reason)}
          onDone={onChanged}
        />
      </div>
    </li>
  );
}

// a section's address on the page: "Phone apps" -> settings-phone-apps
const anchorOf = (name: string) =>
  `settings-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

export default function Settings() {
  usePrivatePage("Settings");
  const [settings, setSettings] = useState<Setting[] | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [redirects, setRedirects] = useState<
    { fromPath: string; toPath: string }[] | null
  >(null);
  const [loads, setLoads] = useState(0);
  const [needsRestart, setNeedsRestart] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [restarted, setRestarted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const fail = (e: Error) => {
      if (!controller.signal.aborted) setProblem(e.message);
    };
    getSettings(controller.signal).then((r) => {
      setSettings(r.settings);
      setProblem(null);
    }, fail);
    getJobs(controller.signal).then((r) => setJobs(r.jobs), fail);
    getRedirects(controller.signal).then(
      (r) => setRedirects(r.redirects),
      fail,
    );
    return () => controller.abort();
  }, [loads]);
  const reload = () => setLoads((n) => n + 1);
  const saved = (applies: "now" | "restart") => {
    if (applies === "restart") setNeedsRestart(true);
    reload();
  };

  const groups = settings
    ? [...new Set(settings.map((s) => s.group))].map((group) => ({
        group,
        settings: settings.filter((s) => s.group === group),
      }))
    : [];

  return (
    <div className="fade-in flex flex-col gap-5">
      <h1 className={`${pricesStyles.sectionTitle} self-start`}>Settings</h1>
      <p className={styles.sub}>
        Switches and limits for the site, without a deploy. API keys, passwords
        and affiliate IDs stay in Railway.
      </p>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {/* who helps run the site: roles given and taken here */}
      <Team onChanged={() => {}} />
      {(needsRestart || restarted) && (
        <section className={clsx(styles.panel, "border-accent")}>
          {restarted ? (
            <p>Restarting. The site is back in about a minute.</p>
          ) : (
            <>
              <p>Some of what you changed takes effect after a restart.</p>
              <Reasoned
                label="Restart the server"
                doing="Restarting…"
                danger
                run={(reason) => restartServer(reason)}
                onDone={() => setRestarted(true)}
              >
                <p className={styles.note}>
                  The site is unavailable for about a minute while Railway
                  starts it again.
                </p>
              </Reasoned>
            </>
          )}
        </section>
      )}
      {!settings && !problem && (
        <div className="skeleton h-72" aria-busy="true" />
      )}
      {/* every group folded, with a way straight to each: the page is long */}
      {groups.length > 0 && (
        <nav aria-label="Jump to" className="flex flex-wrap gap-2">
          {[
            ...groups.map(({ group }) => group),
            "Run or pause a job",
            "Redirects",
          ].map((name) => (
            <a
              key={name}
              href={`#${anchorOf(name)}`}
              className={styles.chipLink}
              onClick={() => {
                const target = document.getElementById(anchorOf(name));
                if (target instanceof HTMLDetailsElement) target.open = true;
              }}
            >
              {name}
            </a>
          ))}
        </nav>
      )}
      <div className="flex flex-col gap-3">
        {groups.map(({ group, settings: list }) => (
          <details
            key={group}
            id={anchorOf(group)}
            className={clsx(
              styles.panel,
              "scroll-mt-4 [&_summary]:cursor-pointer",
            )}
          >
            <summary className="flex flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2">
                {/* turns down when the group is open */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="size-4 shrink-0 fill-none stroke-current stroke-[2.4] transition-transform duration-150 [details[open]>summary_&]:rotate-90 motion-reduce:transition-none"
                >
                  <path
                    d="m9 6 6 6-6 6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <h2 className={clsx(styles.title, "inline")}>{group}</h2>
              </span>
              <span className={styles.note}>
                {list.length} {list.length === 1 ? "setting" : "settings"}
                {list.some((one) => one.fromOwner) &&
                  ` · ${list.filter((one) => one.fromOwner).length} set by you`}
              </span>
            </summary>
            <ul className="flex flex-col">
              {list.map((setting) => (
                <SettingRow
                  key={`${setting.key}:${setting.value}`}
                  setting={setting}
                  onSaved={saved}
                />
              ))}
            </ul>
          </details>
        ))}
      </div>

      <section
        id={anchorOf("Run or pause a job")}
        className={clsx(styles.panel, "scroll-mt-4")}
      >
        <h2 className={styles.title}>Run or pause a job</h2>
        <p className={styles.note}>
          What runs on its own. Pausing skips its turns until resumed, restarts
          included.
        </p>
        {jobs ? (
          <ul className="flex flex-col">
            {jobs.map((job) => (
              <JobRow key={job.name} job={job} onChanged={reload} />
            ))}
          </ul>
        ) : (
          <div className="skeleton h-24" aria-busy="true" />
        )}
      </section>

      <section
        id={anchorOf("Redirects")}
        className={clsx(styles.panel, "scroll-mt-4")}
      >
        <h2 className={styles.title}>Redirects</h2>
        <p className={styles.note}>
          Old or guessed addresses sent to a real page, like /terms to /privacy.
        </p>
        <ul className={styles.rows}>
          {redirects?.map((r) => (
            <li
              key={r.fromPath}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <span>
                <code>{r.fromPath}</code> → <code>{r.toPath}</code>
              </span>
              <Reasoned
                label="Remove"
                danger
                run={(reason) => removeRedirect(r.fromPath, reason)}
                onDone={reload}
              />
            </li>
          ))}
        </ul>
        <Reasoned
          label="Add a redirect"
          run={(reason) => setRedirect(from.trim(), to.trim(), reason)}
          onDone={() => {
            setFrom("");
            setTo("");
            reload();
          }}
        >
          <label className={form.field}>
            <span className={form.label}>From</span>
            <input
              className={form.input}
              value={from}
              placeholder="/terms"
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className={form.field}>
            <span className={form.label}>To</span>
            <input
              className={form.input}
              value={to}
              placeholder="/privacy"
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </Reasoned>
      </section>
    </div>
  );
}
