// Settings, Your shelf: covers or rows, how reading is tracked (by chapter,
// by volume, or both), and the tab and order the shelf opens on.
import { SortMenu } from "../Home/ShelfBar";
import { useState } from "react";
import { SHELF_TABS, SORT_OPTIONS } from "../../lib/account";
import type { ShelfSort } from "../../lib/shelf";
import {
  readLocal,
  shelfViewNow,
  savePrefs,
  useNextFor,
  useTrackBy,
  offerAddNow,
  useShelfOnly,
} from "../../lib/prefs";
import type { ShelfTab } from "../../lib/types";
import { useAuth } from "../../store/auth";
import { settingsStyles as styles } from "./styles";

export function ShelfSettingsTab() {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const shelfOnly = useShelfOnly();
  const [shelfTab, setShelfTab] = useState(
    () => readLocal("shelfTab") ?? "all",
  );
  const [shelfSort, setShelfSort] = useState(
    () => readLocal("shelfSort") ?? "",
  );
  const [shelfView, setShelfView] = useState(() => shelfViewNow());
  const trackBy = useTrackBy();
  const nextFor = useNextFor();
  const [offerAdd, setOfferAdd] = useState(offerAddNow);
  return (
    <div className={styles.choicesBody}>
      <h2 className={styles.tabTitle}>Your shelf</h2>
      <fieldset className={styles.group}>
        <legend className={styles.legend}>Show manga as</legend>
        {(
          [
            ["covers", "Big covers"],
            ["rows", "Compact rows, so more fit on a screen"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={styles.row}>
            <input
              type="radio"
              name="shelf-view"
              checked={shelfView === value}
              onChange={() => {
                setShelfView(value);
                savePrefs({ shelfView: value }, isSignedIn);
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.group}>
        <legend className={styles.legend}>Track your reading by</legend>
        {(
          [
            ["series", "Let me choose for each series"],
            ["chapters", "Chapters only"],
            ["volumes", "Volumes only"],
            ["both", "Chapters and volumes together"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={styles.row}>
            <input
              type="radio"
              name="track-by"
              checked={trackBy === value}
              onChange={() => savePrefs({ trackBy: value }, isSignedIn)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {/* To buy's "Add it to your shelf?" (said "Don't ask again" to it);
          none while prices are hidden: no To buy then */}
      {!shelfOnly && (
        <fieldset className={styles.group}>
          <legend className={styles.legend}>To buy</legend>
          <label className={styles.row}>
            <input
              type="checkbox"
              // an on/off setting: Android's switch in the app (index.css)
              className="app-switch"
              checked={offerAdd}
              onChange={(e) => {
                setOfferAdd(e.target.checked);
                savePrefs(
                  { offerAdd: e.target.checked ? "on" : "off" },
                  isSignedIn,
                );
              }}
            />
            Offer to add a series when I mark a book On my shelf or Ordered
          </label>
        </fieldset>
      )}
      {/* the next volume to collect, on New and a series' Buy next, when
          there are gaps */}
      <fieldset className={styles.group}>
        <legend className={styles.legend}>
          Next volume to collect, when a series has gaps
        </legend>
        {(
          [
            ["after", "The one after my highest volume"],
            ["gap", "The first volume I'm missing"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={styles.row}>
            <input
              type="radio"
              name="next-for"
              checked={nextFor === value}
              onChange={() => savePrefs({ nextFor: value }, isSignedIn)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className={styles.field}>
        <label htmlFor="shelf-tab">First tab to open</label>
        <div className={styles.pick}>
          <SortMenu
            box
            id="shelf-tab"
            menuLabel="First tab to open"
            options={SHELF_TABS}
            sortBy={shelfTab as ShelfTab}
            onSort={(tab) => {
              setShelfTab(tab);
              savePrefs({ shelfTab: tab }, isSignedIn);
            }}
          />
        </div>
      </div>
      <div className={styles.field}>
        <label htmlFor="shelf-sort">Sorted by</label>
        <div className={styles.pick}>
          <SortMenu
            box
            id="shelf-sort"
            menuLabel="Sorted by"
            options={SORT_OPTIONS}
            sortBy={shelfSort as ShelfSort}
            onSort={(sort) => {
              setShelfSort(sort);
              savePrefs({ shelfSort: sort }, isSignedIn);
            }}
          />
        </div>
      </div>
    </div>
  );
}
