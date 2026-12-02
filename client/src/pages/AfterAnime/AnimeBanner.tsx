// The anime's own picture across the top of its answer, so a reader who
// just finished the show sees at a glance it's the right one: AniList's, or
// Kitsu's when AniList has none. Inked in a frame like the buy box beside
// it, and a little darkened so the title stays the loudest thing.
// Decorative: screen readers skip it.
//
// While the answer loads (`waiting`) the empty frame holds its room, so the
// title doesn't move down when the picture arrives; it fades in once
// loaded. Nothing when the show has no banner, or it can't be had
import { useState } from "react";
import {
  BANNER_RATIO_BEFORE,
  bannerChoices,
  bannerRatio,
} from "../../lib/coverSizes";
import { coverSrc } from "../../lib/prices";
import { afterAnimeStyles as styles } from "./styles";

type Props = { url: string | null | undefined; waiting: boolean };

export default function AnimeBanner({ url, waiting }: Props) {
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  // the picture's own shape, once it has loaded (bannerRatio)
  const [ratio, setRatio] = useState(BANNER_RATIO_BEFORE);
  const choices = bannerChoices(url);
  const shape = { aspectRatio: String(ratio) };
  if (waiting)
    return <div className={styles.banner} style={shape} aria-hidden />;
  if (!choices.length || failed) return null;
  return (
    <div className={styles.banner} style={shape} aria-hidden>
      <img
        src={coverSrc(choices[0]!.url)}
        srcSet={choices.map((c) => `${coverSrc(c.url)} ${c.width}w`).join(", ")}
        // the text column's width on a laptop, the screen's on a phone
        sizes="(max-width: 860px) 100vw, 600px"
        alt=""
        decoding="async"
        data-shown={shown || undefined}
        onLoad={(e) => {
          const img = e.currentTarget;
          setRatio(bannerRatio(img.naturalWidth, img.naturalHeight));
          setShown(true);
        }}
        onError={() => setFailed(true)}
        className={styles.bannerImage}
      />
    </div>
  );
}
