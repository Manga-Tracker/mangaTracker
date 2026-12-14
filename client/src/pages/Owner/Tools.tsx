// /owner/tools  The outside dashboards the site runs on, and the scripts to
// run in Railway's console (server/scripts, built to dist/scripts), each
// with its command to copy. The lists are in ownerArea.ts
import { useCopied } from "../../components/useCopied";
import { usePrivatePage } from "../../lib/seo";
import { pricesStyles } from "../Prices/styles";
import { commandOf, DASHBOARDS, SCRIPTS, type Script } from "./ownerArea";
import { ownerStyles as styles } from "./ownerStyles";

function CopyButton({ name, command }: { name: string; command: string }) {
  const { copied, copy } = useCopied();
  return (
    <button type="button" className="btn" onClick={() => void copy(command)}>
      {copied ? "Copied" : name}
    </button>
  );
}

function ScriptRow({ script }: { script: Script }) {
  return (
    <li className={styles.script}>
      <span className={styles.rowName}>{script.what}</span>
      <code className={styles.command}>{commandOf(script, false)}</code>
      <div className={styles.copies}>
        <CopyButton
          name={script.writes ? "Copy dry run" : "Copy"}
          command={commandOf(script, false)}
        />
        {script.writes && (
          <CopyButton
            name="Copy with --apply"
            command={commandOf(script, true)}
          />
        )}
      </div>
    </li>
  );
}

export default function Tools() {
  usePrivatePage("Tools");
  return (
    <div className="fade-in flex flex-col gap-5">
      <h1 className={`${pricesStyles.sectionTitle} self-start`}>Tools</h1>
      <div className="grid grid-cols-3 items-start gap-5 upto-720:grid-cols-1">
        {DASHBOARDS.map(({ group, links }) => (
          <section key={group} className={styles.panel}>
            <h2 className={styles.title}>{group}</h2>
            <ul className={styles.rows}>
              {links.map((one) => (
                <li key={one.href}>
                  <a
                    href={one.href}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.rowLink}
                  >
                    <span>
                      <span className={styles.rowName}>{one.name}</span>
                      <span className={styles.rowWhat}>{one.what}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <header className="mt-3">
        <h2 className={pricesStyles.sectionTitle}>Scripts</h2>
        <p className={styles.sub}>
          Paste into Railway's console, on SERVER. The dry run only says what
          would change; --apply changes it.
        </p>
      </header>
      {SCRIPTS.map(({ group, scripts }) => (
        <section key={group} className={styles.panel}>
          <h3 className={styles.title}>{group}</h3>
          <ul>
            {scripts.map((script) => (
              <ScriptRow key={script.file} script={script} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
