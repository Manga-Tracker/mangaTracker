// The note after a change in the owner area: "Suspended amyreads · Undo".
// One at a time, along the foot of the screen (the site's own toast). Undo
// undoes the log line the change wrote, then the page reloads what it
// shows. Only the owner undoes, and only a change that can be undone
// (server src/owner/ownerLog.ts registerUndo). Made by Reasoned.tsx
import { useState } from "react";
import Toast from "../../components/toast/Toast";
import { toastAction } from "../../components/toast/toastStyles";
import { reaches, undoLogLine } from "../../lib/owner";
import { sayDone, useChangeNote } from "../../store/changeNote";
import { useOwnerMe, useWaiting } from "../../store/ownerWaiting";

export default function ChangeNote() {
  const note = useChangeNote((s) => s.note);
  // a fresh one for each note: nothing carried over from the last
  return note ? <OneNote key={note.key} note={note} /> : null;
}

function OneNote({
  note,
}: {
  note: NonNullable<ReturnType<typeof useChangeNote.getState>["note"]>;
}) {
  const isOwner = reaches(useOwnerMe((s) => s.me)?.role, "owner");
  const [undoing, setUndoing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const gone = () => {
    setProblem(null);
    useChangeNote.setState((s) =>
      s.note?.key === note.key ? { note: null } : s,
    );
  };
  return (
    // time to read it and change your mind (15s; held while hovered or
    // focused, as every note is)
    <Toast onGone={gone} shownMs={note.line ? 15_000 : 7_000}>
      <span className="min-w-0">{problem ?? note.text}</span>
      {note.line && isOwner && !problem && (
        <button
          type="button"
          className={toastAction}
          disabled={undoing}
          onClick={() => {
            setUndoing(true);
            undoLogLine(note.line!, "Undone at once, from the note after it")
              .then(
                () => {
                  note.refresh?.();
                  // the queues' counts too: an undone take-down waits again
                  void useWaiting.getState().load();
                  sayDone({
                    text: `Undone: ${note.text.replace(/\.$/, "")}.`,
                    line: null,
                  });
                },
                (e: Error) =>
                  setProblem(
                    `Couldn't undo: ${e.message} It's in the Log to try again.`,
                  ),
              )
              .finally(() => setUndoing(false));
          }}
        >
          {undoing ? "Undoing…" : "Undo"}
        </button>
      )}
    </Toast>
  );
}
