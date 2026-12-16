// The owner area's note after a change ("Suspended amyreads · Undo"), shown
// by pages/Owner/ChangeNote.tsx and set by pages/Owner/Reasoned.tsx
import { create } from "zustand";

type Note = {
  // what was done, in words
  text: string;
  // the log line it wrote, when it can be undone
  line: string | null;
  // what the page does to show the change undone
  refresh?: () => void;
  key: number;
};
export const useChangeNote = create<{ note: Note | null }>(() => ({
  note: null,
}));
let made = 0;
export const sayDone = (note: Omit<Note, "key">) =>
  useChangeNote.setState({ note: { ...note, key: ++made } });
