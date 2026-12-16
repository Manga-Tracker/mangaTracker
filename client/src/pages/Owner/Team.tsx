// Who helps run the site, beside the log: moderators look after reviews,
// reports and the catalog; viewers see the owner area and change nothing.
// Only the owner gives or takes a role (server src/owner/roles.ts)
import { useEffect, useState } from "react";
import { getTeam, reaches, setRole, type TeamMember } from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { useOwnerMe } from "../../store/ownerWaiting";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

type Given = "moderator" | "viewer";

export default function Team({ onChanged }: { onChanged: () => void }) {
  const me = useOwnerMe((s) => s.me);
  const isOwner = reaches(me?.role, "owner");
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [username, setUsername] = useState("");
  const [role, setRoleChoice] = useState<Given>("moderator");
  const [problem, setProblem] = useState<string | null>(null);

  const load = () =>
    getTeam().then(
      (got) => setTeam(got.team),
      (e: Error) => setProblem(e.message),
    );
  useEffect(() => {
    void load();
  }, []);
  const changed = () => {
    void load();
    onChanged();
  };

  return (
    <section className={styles.panel} aria-labelledby="team-title">
      <h2 id="team-title" className={styles.title}>
        Team
      </h2>
      <p className={styles.note}>
        Moderators work the review queues and every review, edit the catalog,
        and can rename a reader, suspend them for up to 30 days and turn off a
        shared shelf. Viewers only look. Help has the whole list.
      </p>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      <ul className={styles.rows}>
        {isOwner && (
          <li className={styles.row}>
            <span className={styles.rowName}>{me?.name}</span>
            <span className={styles.chipTeam}>Owner</span>
          </li>
        )}
        {team?.map((member) => (
          <li key={member.id} className="flex flex-col gap-1 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className={styles.rowName}>{member.name}</span>
              <span className={styles.chip}>{member.role}</span>
            </div>
            {isOwner && (
              <Reasoned
                label="Take away role"
                doing="Taking away…"
                danger
                run={(reason) => setRole(member.name, null, reason)}
                onDone={changed}
              />
            )}
          </li>
        ))}
      </ul>
      {isOwner && (
        <Reasoned
          label="Add to the team"
          doing="Adding…"
          run={(reason) => setRole(username.trim(), role, reason)}
          onDone={() => {
            setUsername("");
            changed();
          }}
        >
          <label className={form.field}>
            <span className={form.label}>Their username</span>
            <input
              className={form.input}
              value={username}
              maxLength={40}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className={form.field}>
            <span className={form.label}>Role</span>
            <select
              className={form.select}
              value={role}
              onChange={(e) => setRoleChoice(e.target.value as Given)}
            >
              <option value="moderator">Moderator</option>
              <option value="viewer">Viewer</option>
            </select>
          </label>
        </Reasoned>
      )}
    </section>
  );
}
