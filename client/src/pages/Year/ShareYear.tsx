// Post your year: the last card. Their cover (yearPicture.ts) small on the
// left; Preview shows the whole of it, Share my year opens the two ways to
// share: the cover for a story, or a link to the whole page (their shared
// shelf's link; with it off, the panel leads to the switch). Native dialogs bring their own focus
// trap, Escape and backdrop.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { handPicture } from "../../lib/picture";
import type { YearInManga } from "../../lib/year";
import { Card, Narration, Stamp } from "./yearParts";
import { drawYearPicture } from "./yearPicture";
import { yearStyles as styles } from "./styles";

// their cover, drawn once, as a picture and its address for <img>
function useCover(year: YearInManga) {
  const [cover, setCover] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    let live = true;
    let made = "";
    void drawYearPicture(year)
      .catch(() => null)
      .then((blob) => {
        if (!live || !blob) return;
        made = URL.createObjectURL(blob);
        setCover({ blob, url: made });
      });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [year]);
  return cover;
}

function Dialog({
  open,
  onClose,
  label,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  className: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = box.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={box}
      aria-label={label}
      className={className}
      onClose={onClose}
      // the backdrop counts as the dialog itself; its contents are inside
      onClick={(e) => {
        if (e.target === box.current) box.current?.close();
      }}
    >
      {children}
    </dialog>
  );
}

export default function ShareYear({
  year,
  ink,
  link = null,
  onShareOn,
}: {
  year: YearInManga;
  ink: number;
  // the address of their shared year page; null while it isn't shared
  link?: string | null;
  // turns their shelf sharing on, once they say yes; the link after
  onShareOn?: () => Promise<string | null>;
}) {
  const cover = useCover(year);
  const [preview, setPreview] = useState(false);
  const [sheet, setSheet] = useState(false);
  const fileName = `my-${year.year}-in-manga.png`;
  const shareCover = () => {
    if (cover) void handPicture(cover.blob, fileName);
  };
  // the link to their phone's share sheet, or copied where there's none (a
  // laptop's Firefox), said so
  const [copied, setCopied] = useState(false);
  const shareLink = (url: string) => {
    if (navigator.share) {
      void navigator.share({ url }).catch(() => {});
      setSheet(false);
      return;
    }
    void navigator.clipboard?.writeText(url).then(() => setCopied(true));
  };
  // their shelf isn't shared: asked once, in the sheet, before it goes public
  const [asking, setAsking] = useState(false);
  const [turning, setTurning] = useState(false);
  const [failed, setFailed] = useState(false);
  const shareOn = async () => {
    if (!onShareOn) return;
    setTurning(true);
    setFailed(false);
    const url = await onShareOn().catch(() => null);
    setTurning(false);
    if (!url) return setFailed(true);
    // a browser shares only straight after a tap, and saving took this one:
    // the link waits for another ("Share link")
    setAsking(false);
    setReady(url);
  };
  const [ready, setReady] = useState<string | null>(null);

  return (
    <Card ink={ink}>
      <div className={styles.shareRow}>
        <span className={styles.shareThumb} aria-hidden>
          {cover ? (
            <img src={cover.url} alt="" className="block w-full" />
          ) : (
            <span className="block aspect-[9/16] w-full" />
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-3 pt-1">
          <h2 className={styles.shareTitle}>Post your year</h2>
          <Narration>Your year made the cover. Time to show it off.</Narration>
          <div className={styles.shareButtons}>
            <button
              type="button"
              className={styles.outlineButton}
              disabled={!cover}
              onClick={() => setPreview(true)}
            >
              Preview
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!cover}
              onClick={() => setSheet(true)}
            >
              Share my year
            </button>
          </div>
        </div>
      </div>

      <Dialog
        open={preview}
        onClose={() => setPreview(false)}
        label="Your year's cover"
        className={styles.previewDialog}
      >
        {cover && (
          <img
            src={cover.url}
            alt={`${year.title.name}: your ${year.year} in manga, as a magazine cover`}
            className={styles.previewImage}
          />
        )}
        <div className={styles.previewButtons}>
          <button
            type="button"
            className={styles.previewClose}
            onClick={() => setPreview(false)}
          >
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary flex-1"
            // the same two ways as the card's own button
            onClick={() => {
              setPreview(false);
              setSheet(true);
            }}
          >
            Share my year
          </button>
        </div>
      </Dialog>

      <Dialog
        open={sheet}
        onClose={() => {
          setSheet(false);
          setAsking(false);
          setReady(null);
          setCopied(false);
        }}
        label="Share your year"
        className={styles.sheetDialog}
      >
        <h2 className={styles.sheetTitle}>Share your year</h2>
        {ready || copied ? (
          // sharing just switched on: a fresh tap for the share sheet; or no
          // share sheet here, and the link is copied
          <div className="flex flex-col gap-3">
            <p className="text-[1rem] leading-[1.45]">
              {copied
                ? "Link copied. Paste it anywhere."
                : "Your shelf and year are shared."}
            </p>
            {!copied && ready && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => shareLink(ready)}
              >
                Share link
              </button>
            )}
          </div>
        ) : asking ? (
          // the one thing to know before their shelf goes public
          <div className="flex flex-col gap-3">
            <p className="text-[1rem] leading-[1.45]">
              Share your shelf and your year? Anyone with the link can see them.
              You can turn it off in Settings.
            </p>
            {failed && (
              <p className="font-medium text-accent" role="alert">
                Couldn't turn sharing on. Try again.
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-secondary flex-1"
                onClick={() => setAsking(false)}
              >
                Not now
              </button>
              <button
                type="button"
                className="btn btn-primary flex-1"
                disabled={turning}
                onClick={() => void shareOn()}
              >
                {turning ? "Sharing…" : "Share"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-3">
            <SharePanel
              ink="#f8d46b"
              tilt={-1.5}
              stamp="Story"
              title="Post the cover"
              line="Sized for your story"
              onClick={() => {
                setSheet(false);
                shareCover();
              }}
            >
              {cover && (
                <img
                  src={cover.url}
                  alt=""
                  className="w-16 -rotate-[5deg] border-[2px] border-[var(--stamp-ink)]"
                />
              )}
            </SharePanel>
            <SharePanel
              ink="#cdd6fb"
              tilt={1.5}
              stamp="Link"
              title="Share the whole page"
              line="The full brag, every card"
              onClick={() => {
                // not shared yet: asked first, right here
                if (!link) return setAsking(true);
                shareLink(link);
              }}
            >
              {/* the page in miniature: its cards stacked, a little crooked */}
              <span className="flex h-[7rem] w-[4.4rem] flex-col justify-center">
                {["#f8d46b", "#bfe6c8", "#cdd6fb", "#f2c9bf"].map((c, i) => (
                  <span
                    key={c}
                    className={styles.miniCard}
                    style={{
                      background: c,
                      marginTop: i ? "-0.4rem" : 0,
                      rotate: `${[-4, 3, -2, 4][i]}deg`,
                    }}
                  >
                    <span className="block h-[3px] w-8 rounded-full bg-[var(--stamp-ink)]" />
                    <span className="block h-[3px] w-12 rounded-full bg-[var(--stamp-ink)] opacity-40" />
                  </span>
                ))}
              </span>
            </SharePanel>
          </div>
        )}
      </Dialog>
    </Card>
  );
}

// one way to share: a little panel with a picture of what's shared
function SharePanel({
  ink,
  tilt,
  stamp,
  title,
  line,
  onClick,
  children,
}: {
  ink: string;
  tilt: number;
  stamp: string;
  title: string;
  line: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={styles.sharePanel}
      style={{ background: ink, rotate: `${tilt}deg` }}
    >
      <span className="absolute top-2 right-2">
        <Stamp tilt={6}>{stamp}</Stamp>
      </span>
      {children}
      <span className={styles.sharePanelTitle}>{title}</span>
      <span className={styles.sharePanelLine}>{line}</span>
    </button>
  );
}
