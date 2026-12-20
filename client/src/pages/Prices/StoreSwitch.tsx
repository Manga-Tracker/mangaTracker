// A pick-one switch over a series' stores: new or used
// (useWhereToBuy.tsx)
import { pricesStyles as styles } from "./styles";

export default function StoreSwitch<T extends string>({
  label,
  choices,
  chosen,
  onChoose,
}: {
  label: string;
  choices: [T, string][];
  chosen: T;
  onChoose: (value: T) => void;
}) {
  return (
    <div
      className={`${styles.segmented} self-start`}
      role="group"
      aria-label={label}
    >
      {choices.map(([value, words]) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === chosen}
          onClick={() => onChoose(value)}
        >
          {words}
        </button>
      ))}
    </div>
  );
}
