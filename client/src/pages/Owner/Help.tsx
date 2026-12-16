// /owner/help  For someone new to running the site with the owner: what each
// role may do, how a change is made and taken back, and the keys that speed
// up the queues. Plain reading, no actions
import { Link } from "react-router";
import { usePrivatePage } from "../../lib/seo";
import { pricesStyles } from "../Prices/styles";
import { ownerStyles as styles } from "./ownerStyles";

const ROLES: [string, string[]][] = [
  [
    "Viewer",
    [
      "Sees readers (not their email or notes), the catalog, prices and the Log.",
      "Changes nothing.",
    ],
  ],
  [
    "Moderator",
    [
      "Everything a viewer sees, plus the review queues and every review.",
      "Keeps or takes down reported reviews, and takes down any review.",
      "Renames a reader, suspends them for up to 30 days, lifts a short suspension, and turns off a shared shelf.",
      "Edits the catalog: facts, volumes, covers, After the anime.",
      "Never acts on someone on the team, nor on the team's reviews.",
    ],
  ],
  [
    "Owner",
    [
      "Everything, including Premium, deleting accounts, prices, push alerts, settings, privacy requests and the team.",
      "The only one who undoes from the Log.",
    ],
  ],
];

export default function Help() {
  usePrivatePage("Help");
  return (
    <div className={`${styles.page} fade-in`}>
      <h1 className={pricesStyles.sectionTitle}>Help</h1>
      <p className={styles.sub}>
        How running the site works here, for anyone the owner has added to the
        team.
      </p>

      <section className={styles.panel} aria-labelledby="help-roles">
        <h2 id="help-roles" className={styles.title}>
          Who may do what
        </h2>
        <dl className="flex flex-col gap-3">
          {ROLES.map(([role, can]) => (
            <div key={role} className="flex flex-col gap-1">
              <dt className="font-semibold">{role}</dt>
              <dd>
                <ul className="flex list-disc flex-col gap-0.5 pl-5 text-[0.95rem]">
                  {can.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={styles.panel} aria-labelledby="help-changes">
        <h2 id="help-changes" className={styles.title}>
          Making a change
        </h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[0.95rem]">
          <li>
            Every change asks why. The reason goes in the{" "}
            <Link className={styles.link} to="/owner/log">
              Log
            </Link>{" "}
            with who made it and what it was before and after.
          </li>
          <li>
            Risky changes say plainly what they will do before you confirm, and
            the riskiest ask you to type a name or a number.
          </li>
          <li>
            Some ask you to have signed in within the last 30 minutes. If so,
            there&apos;s a Sign in again button right there, and you come back
            to the same page.
          </li>
          <li>
            After a change, a note along the foot of the screen says what was
            done. For the owner it has Undo.
          </li>
        </ul>
      </section>

      <section className={styles.panel} aria-labelledby="help-undo">
        <h2 id="help-undo" className={styles.title}>
          Taking a change back
        </h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[0.95rem]">
          <li>
            A review taken down can be put back from{" "}
            <Link className={styles.link} to="/owner/reviews">
              Reviews
            </Link>
            .
          </li>
          <li>
            The owner undoes most changes from the Log, with a reason of its
            own. An undo refuses if someone changed the same thing since, so it
            never overwrites newer work.
          </li>
          <li>
            A deleted account can be brought back for 30 days, then it&apos;s
            erased for good.
          </li>
        </ul>
      </section>

      <section className={styles.panel} aria-labelledby="help-keys">
        <h2 id="help-keys" className={styles.title}>
          Keys
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[0.95rem]">
          {(
            [
              ["/", "Search the owner area"],
              ["Esc", "Close a form, or clear the search"],
              ["J  K", "In To review: next and previous review"],
              ["X", "Tick the review"],
              ["Y", "Keep it"],
              ["T", "Take it down"],
            ] as const
          ).map(([keys, what]) => (
            <div key={keys} className="contents">
              <dt className="flex gap-1">
                {keys.split("  ").map((k) => (
                  <kbd key={k} className={styles.key}>
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
