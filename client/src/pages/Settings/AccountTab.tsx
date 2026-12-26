// Settings, Account: how they sign in (SignInSection), the email, a backup
// of the shelf to download, signing out, and
// deleting the account (which asks for the password, or for an account made
// with Google and no password, the username).
import type { OwnedBook } from "../../lib/books";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  deleteAccount,
  resendConfirmLink,
  shelfToCsv,
  type Account,
} from "../../lib/account";
import { apiFetch, getJson } from "../../lib/api";
import type { Manga } from "../../lib/types";
import { useAccount } from "../../store/account";
import { useAuth } from "../../store/auth";
import { settingsStyles as styles } from "./styles";
import PasswordInput from "../../components/passwordInput/PasswordInput";
import { SignInSection } from "./SignInSection";
import { BlockedSection } from "./BlockedSection";
import { orOffline } from "../../lib/offline";

// said when the confirm link was meant to go and didn't
const LINK_NOT_SENT = "We couldn't send the link. Try again in a minute.";

export function AccountTab({ account }: { account: Account }) {
  const logOut = useAuth((s) => s.logOut);
  const saveAccount = useAccount((s) => s.save);
  const navigate = useNavigate();
  const exportSection = useRef<HTMLElement>(null);
  const { hash } = useLocation();

  // from the Import page's "Your list is yours" note
  useEffect(() => {
    if (hash === "#export")
      exportSection.current?.scrollIntoView({ block: "start" });
  }, [hash]);
  const [email, setEmail] = useState(account.recoveryEmail ?? "");
  // adding, changing or removing an address: their password too (it's how
  // a password is reset), for an account that has one
  const [emailPassword, setEmailPassword] = useState("");
  const changesEmail =
    email.trim().toLowerCase() !== (account.recoveryEmail ?? "").toLowerCase();
  const addsFirst = changesEmail && !account.recoveryEmail;
  const needsPassword = account.hasPassword && changesEmail;
  const [emailNote, setEmailNote] = useState<{
    text: string;
    failed?: boolean;
  } | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const saveEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailNote(null);
    try {
      await saveAccount({
        recoveryEmail: email.trim() || null,
        ...(needsPassword ? { currentPassword: emailPassword } : {}),
      });
      setEmailPassword("");
      const saved = useAccount.getState().account;
      setEmailNote({
        text: !email.trim()
          ? "Removed."
          : saved?.emailConfirmed
            ? "Saved."
            : "Saved. Check your inbox to confirm it.",
      });
      // a new address with the weekly email on: its confirm link didn't go
      if (useAccount.getState().account?.confirmNotSent)
        setEmailNote({ text: LINK_NOT_SENT, failed: true });
    } catch (error) {
      setEmailNote({ text: (error as Error).message, failed: true });
    }
  };

  // its confirm link, again
  const [resent, setResent] = useState(false);
  const resend = async () => {
    setEmailNote(null);
    try {
      await resendConfirmLink();
      setResent(true);
    } catch (error) {
      setEmailNote({ text: (error as Error).message, failed: true });
    }
  };
  const waitingToConfirm =
    Boolean(account.recoveryEmail) && !account.emailConfirmed;

  const exportList = async () => {
    setExportFailed(false);
    try {
      const res = await apiFetch("/api/manga");
      if (!res.ok) throw new Error(res.statusText);
      const { manga } = (await res.json()) as { manga: Manga[] };
      // without them the backup is still whole in every other way
      const { books } = await getJson<{
        books: (OwnedBook & { mangaId: number })[];
      }>("/api/manga/books").catch(() => ({ books: [] }));
      const bySeries: Record<number, OwnedBook[]> = {};
      for (const book of books) (bySeries[book.mangaId] ??= []).push(book);
      const url = URL.createObjectURL(
        new Blob([shelfToCsv(manga, bySeries)], {
          type: "text/csv;charset=utf-8",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "manga-tracker-shelf.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportFailed(true);
    }
  };

  const confirmDelete = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteError("");
    setDeleting(true);
    try {
      // what proves it's them: the password, or with none their username
      await deleteAccount(
        account.hasPassword ? { password } : { username: password },
      );
      // the session's gone already, so this only tidies up on this device
      await logOut();
      // the home page says it's done, so it doesn't end in silence
      navigate("/", {
        replace: true,
        viewTransition: true,
        state: { accountDeleted: true },
      });
    } catch (error) {
      setDeleteError((error as Error).message);
      setDeleting(false);
    }
  };

  return (
    <div className={styles.tabBody}>
      <h2 className={styles.tabTitle}>Account</h2>
      <p className={styles.body}>
        Signed in as <strong>{account.username}</strong>.
      </p>

      <SignInSection account={account} />

      <section className={styles.section} aria-labelledby="set-email">
        <h3 id="set-email" className={styles.heading}>
          Email
        </h3>
        <form className={styles.field} onSubmit={saveEmail} noValidate>
          <label htmlFor="recovery-email">Email (optional)</label>
          <input
            id="recovery-email"
            type="email"
            className={styles.input}
            value={email}
            autoComplete="email"
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className={styles.body}>
            For signing in, password resets and the weekly email. It counts once
            you confirm it from the link we email you.
          </p>
          {waitingToConfirm && (
            <div className={styles.actions}>
              <span className={styles.failed}>
                {resent
                  ? "Sent. Check your inbox."
                  : "Waiting for you to confirm it."}
              </span>
              {!resent && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={resend}
                >
                  Send again
                </button>
              )}
            </div>
          )}
          {needsPassword && (
            <>
              <label htmlFor="email-password">
                {addsFirst
                  ? "Your password, to add it"
                  : "Your password, to change it"}
              </label>
              <PasswordInput
                id="email-password"
                className={styles.input}
                wrapClassName={styles.passwordWrap}
                value={emailPassword}
                autoComplete="current-password"
                onChange={(e) => setEmailPassword(e.target.value)}
              />
            </>
          )}
          <div className={styles.actions}>
            <button type="submit" className="btn btn-secondary">
              Save email
            </button>
            <span
              className={emailNote?.failed ? styles.failed : styles.saved}
              role="status"
            >
              {emailNote?.text}
            </span>
          </div>
        </form>
      </section>

      <section
        ref={exportSection}
        className={styles.section}
        aria-labelledby="set-export"
        data-tour="export"
      >
        <h3 id="set-export" className={styles.heading}>
          Export my list
        </h3>
        <p className={styles.body}>
          A CSV file of everything on your shelf, notes included.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportList}
          >
            Download my list
          </button>
          {exportFailed && (
            <span className={styles.failed} role="alert">
              {orOffline("That didn't work. Try again.")}
            </span>
          )}
        </div>
      </section>

      <BlockedSection />

      <section className={styles.section} aria-labelledby="set-delete">
        <h3 id="set-delete" className={styles.heading}>
          Delete my account
        </h3>
        <p className={styles.body}>
          This removes your account and your whole shelf for good. There's no
          undo, so download your list first if you might want it.
        </p>
        {confirming ? (
          <form className={styles.field} onSubmit={confirmDelete}>
            <label htmlFor="delete-password">
              {account.hasPassword
                ? "Enter your password to confirm"
                : `Type your username, ${account.username}, to confirm`}
            </label>
            {account.hasPassword ? (
              <PasswordInput
                id="delete-password"
                className={styles.input}
                wrapClassName={styles.passwordWrap}
                value={password}
                autoComplete="current-password"
                autoFocus
                aria-invalid={Boolean(deleteError)}
                aria-describedby={deleteError ? "delete-error" : undefined}
                onChange={(e) => setPassword(e.target.value)}
              />
            ) : (
              <input
                id="delete-password"
                type="text"
                className={styles.input}
                value={password}
                autoComplete="off"
                autoFocus
                aria-invalid={Boolean(deleteError)}
                aria-describedby={deleteError ? "delete-error" : undefined}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
            {deleteError && (
              <p id="delete-error" className={styles.failed} role="alert">
                {deleteError}
              </p>
            )}
            <div className={styles.actions}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={deleting || !password}
              >
                {deleting ? "Deleting…" : "Delete everything"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={deleting}
                onClick={() => {
                  setConfirming(false);
                  setPassword("");
                  setDeleteError("");
                }}
              >
                Keep my account
              </button>
            </div>
          </form>
        ) : (
          <div className={styles.actions}>
            <button
              type="button"
              // (its words level with the text above, not its padding)
              className="btn btn-ghost -ml-[1.1rem]"
              onClick={() => setConfirming(true)}
            >
              Delete my account
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
