// What other people see, if they share their list: a name and a picture. The
// username stays out of it, since it's half of how they sign in.
import { useCopied } from "../../components/useCopied";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink, useLocation } from "react-router";
import Avatar from "../../components/avatar/Avatar";
import { shareUrl, type Account } from "../../lib/account";
import {
  AVATARS,
  AVATARS_SHOWN_FIRST,
  DEFAULT_AVATAR,
} from "../../lib/content/avatars";
import { hasBottomBar } from "../../lib/bottomBar";
import { useAccount } from "../../store/account";
import { settingsStyles as styles } from "./styles";

// beside the control it's about, so nobody has to scroll to learn if it worked
type Note = {
  where: "name" | "picture" | "share";
  text: string;
  failed?: boolean;
};

export default function ProfileTab({ account }: { account: Account }) {
  const saveAccount = useAccount((s) => s.save);
  const [name, setName] = useState(account.displayName ?? "");
  const [note, setNote] = useState<Note | null>(null);
  const { copied, copy: copyText, reset: resetCopied } = useCopied();
  const [allPictures, setAllPictures] = useState(false);
  const shareSection = useRef<HTMLElement>(null);
  const { hash } = useLocation();

  // from "Share" on the shelf or in the menu
  useEffect(() => {
    if (hash === "#share")
      shareSection.current?.scrollIntoView({ block: "start" });
  }, [hash]);

  const save = async (
    where: Note["where"],
    patch: Parameters<typeof saveAccount>[0],
    saved = "Saved.",
  ) => {
    setNote(null);
    try {
      await saveAccount(patch);
      setNote({ where, text: saved });
    } catch (e) {
      setNote({ where, text: (e as Error).message, failed: true });
    }
  };
  const noteFor = (where: Note["where"]) => (
    <p
      className={
        note?.where === where && note.failed ? styles.failed : styles.saved
      }
      role="status"
    >
      {note?.where === where && note.text}
    </p>
  );

  const unsavedName = name.trim() !== (account.displayName ?? "");

  const saveName = (e: FormEvent) => {
    e.preventDefault();
    save("name", { displayName: name.trim() || null });
  };

  // fills the box so they can still change it; a different one each time
  // a name idea with a number of its own ("Chapter Goblin #48213"): names
  // are one each, so a bare idea would soon be taken
  const surpriseMe = () => {
    const others = account.nameIdeas.filter((idea) => !name.startsWith(idea));
    const idea = others[Math.floor(Math.random() * others.length)];
    if (!idea) return;
    // five digits: a stand-in name has four, and those are each some
    // account's own (the server refuses them)
    const number = String(Math.floor(Math.random() * 100_000)).padStart(5, "0");
    setName(`${idea.replace(/\s*#\d+$/, "")} #${number}`);
    setNote(null);
  };

  // folded away, what they've picked still shows, in the last spot
  const chosen = account.avatar ?? DEFAULT_AVATAR;
  const firstPictures = AVATARS.slice(0, AVATARS_SHOWN_FIRST);
  const pictures = allPictures
    ? AVATARS
    : firstPictures.some((a) => a.id === chosen)
      ? firstPictures
      : [
          ...firstPictures.slice(0, -1),
          ...AVATARS.filter((a) => a.id === chosen),
        ];
  const morePictures = AVATARS.length - AVATARS_SHOWN_FIRST;

  // on a phone (the phone layout, with a share sheet): straight to the
  // phone's share sheet, so it goes to Messages or Discord in one tap.
  // Elsewhere the link is copied
  const sharesBySheet = hasBottomBar() && "share" in navigator;
  let linkButtonText = copied ? "Copied" : "Copy link";
  if (sharesBySheet) linkButtonText = "Share link";
  const copyLink = async () => {
    if (!account.shareCode) return;
    if (sharesBySheet) {
      // closing the sheet without picking anything is fine: nothing to say
      await navigator
        .share({ url: shareUrl(account.shareCode) })
        .catch(() => {});
      return;
    }
    if (!(await copyText(shareUrl(account.shareCode))))
      setNote({
        where: "share",
        text: "Couldn't copy that. Select the link instead.",
        failed: true,
      });
  };

  return (
    <div className={styles.tabBody}>
      <header className={styles.head}>
        <Avatar id={account.avatar} className={styles.headArt} />
        <h2 className={styles.tabTitle}>
          {account.displayName || account.defaultName}
        </h2>
      </header>

      <section className={styles.section} aria-labelledby="profile-name">
        <h3 id="profile-name" className={styles.heading}>
          Display name
        </h3>
        <form className={styles.field} onSubmit={saveName}>
          <label htmlFor="display-name" className="sr-only">
            Display name
          </label>
          <input
            id="display-name"
            className={styles.input}
            value={name}
            maxLength={40}
            autoComplete="nickname"
            placeholder={account.defaultName}
            onChange={(e) => {
              setName(e.target.value);
              setNote(null);
            }}
          />
          <p className="text-[0.85rem] leading-[1.4] text-muted">
            {account.displayName
              ? "Friends can add you by this name."
              : "Pick one so friends can add you."}
            <br />
            Your username stays private.
          </p>
          <div className={styles.actions}>
            <button type="submit" className="btn btn-secondary">
              Save name
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={surpriseMe}
            >
              Surprise me
            </button>
            {unsavedName && !note && (
              <p className={styles.saved}>Not saved yet.</p>
            )}
            {noteFor("name")}
          </div>
        </form>
      </section>

      <section className={styles.section} aria-labelledby="profile-picture">
        <h3 id="profile-picture" className={styles.heading}>
          Your picture
        </h3>
        <div
          id="picture-options"
          className={styles.pictures}
          role="radiogroup"
          aria-labelledby="profile-picture"
        >
          {pictures.map((avatar) => (
            <label key={avatar.id} className={styles.picture}>
              <input
                type="radio"
                name="avatar"
                checked={chosen === avatar.id}
                onChange={() => save("picture", { avatar: avatar.id })}
              />
              <Avatar id={avatar.id} className={styles.pictureArt} />
              {avatar.label}
            </label>
          ))}
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={allPictures}
            aria-controls="picture-options"
            onClick={() => setAllPictures(!allPictures)}
          >
            {allPictures ? "Show fewer" : `Show ${morePictures} more`}
          </button>
          {noteFor("picture")}
        </div>
      </section>

      <section
        ref={shareSection}
        className={styles.section}
        data-tour="share"
        aria-labelledby="profile-share"
      >
        <h3 id="profile-share" className={styles.heading}>
          Share your list
        </h3>
        <p className={styles.body}>Anyone with the link can see:</p>
        <ul className={styles.plainList}>
          <li>Your name and picture</li>
          <li>Each series, with your chapter and rating</li>
          <li>The volumes you own</li>
        </ul>
        <p className={styles.body}>Search engines are asked to stay away.</p>
        <label className={styles.row}>
          <input
            type="checkbox"
            // an on/off setting: Android's switch in the app (index.css)
            className="app-switch"
            checked={account.shareEnabled}
            onChange={(e) => {
              resetCopied();
              save(
                "share",
                { shareEnabled: e.target.checked },
                e.target.checked
                  ? "Your list is shared."
                  : "Your list is private again.",
              );
            }}
          />
          Share my list
        </label>
        {/* only once the list is shared: a greyed-out box gave no reason */}
        {account.shareEnabled && (
          <label className={styles.row}>
            <input
              type="checkbox"
              // an on/off setting: Android's switch in the app (index.css)
              className="app-switch"
              checked={account.shareNotes}
              onChange={(e) =>
                save(
                  "share",
                  { shareNotes: e.target.checked },
                  e.target.checked
                    ? "Your notes are shared."
                    : "Your notes are private.",
                )
              }
            />
            Include my notes
          </label>
        )}
        {account.shareEnabled && (
          <label className={styles.row}>
            <input
              type="checkbox"
              // an on/off setting: Android's switch in the app (index.css)
              className="app-switch"
              checked={account.shareRatings}
              onChange={(e) =>
                save(
                  "share",
                  { shareRatings: e.target.checked },
                  e.target.checked
                    ? "Your ratings are shared."
                    : "Your ratings are private.",
                )
              }
            />
            Show my star ratings
          </label>
        )}
        {account.shareEnabled && (
          <label className={styles.row}>
            <input
              type="checkbox"
              // an on/off setting: Android's switch in the app (index.css)
              className="app-switch"
              checked={account.shareProgress}
              onChange={(e) =>
                save(
                  "share",
                  { shareProgress: e.target.checked },
                  e.target.checked
                    ? "How far you've read is shared."
                    : "How far you've read is private.",
                )
              }
            />
            Show how far I've read
          </label>
        )}
        {noteFor("share")}
        {account.shareEnabled && account.shareCode && (
          <div className={styles.shareLink}>
            <span className={styles.shareUrl}>
              {shareUrl(account.shareCode)}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={copyLink}
            >
              {linkButtonText}
            </button>
            <NavLink
              to={`/u/${account.shareCode}`}
              className={`tap ${styles.link}`}
              viewTransition
            >
              Preview
            </NavLink>
          </div>
        )}
      </section>
    </div>
  );
}
