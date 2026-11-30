// The pieces Your year in manga is drawn with, the same set as the app's
// (MangaTrackerNative app/year.tsx): stamps that shout a card's title,
// stickers for a date or a count, narration boxes for the quiet lines, big
// numbers, covers drifting by, a pile of spines, full sets stamped
// COMPLETE, and a display case for the big books. Every card is a printed
// page in the stamp inks, so its lettering is always the stamp ink.
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import SeriesPicture from "../../components/cover/SeriesPicture";
import { coverChoices } from "../../lib/coverSizes";
import { shortEditionName } from "../../lib/editionShort";
import { coverSrc } from "../../lib/prices";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
} from "../../components/icons/Icons";
import {
  pageInside,
  pageName,
  shortSeries,
  showcasePages,
  type YearCollector,
} from "../../lib/year";
import { INKS } from "./yearData";
import { yearStyles as styles } from "./styles";

export function Card({
  ink,
  wide = false,
  children,
}: {
  ink: number;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={wide ? styles.cardWide : styles.card}
      style={{ background: INKS[ink % INKS.length] }}
      data-tilt={ink % 2 ? "right" : "left"}
    >
      {children}
    </section>
  );
}

// a card's title, shouted: paper, an ink line, a little crooked
export function Stamp({
  children,
  tilt = -2,
  big = false,
}: {
  children: ReactNode;
  tilt?: number;
  big?: boolean;
}) {
  return (
    <span
      className={big ? styles.stampBig : styles.stamp}
      style={{ rotate: `${tilt}deg` }}
    >
      {children}
    </span>
  );
}

// a date or a count on a slip of paper, stuck on
export function Sticker({
  children,
  tilt = 2,
}: {
  children: ReactNode;
  tilt?: number;
}) {
  return (
    <span className={styles.sticker} style={{ rotate: `${tilt}deg` }}>
      {children}
    </span>
  );
}

// the narrator's voice: a manga caption box
export function Narration({
  children,
  tilt = -1,
  small = false,
}: {
  children: ReactNode;
  tilt?: number;
  small?: boolean;
}) {
  return (
    <p
      className={small ? styles.narrationSmall : styles.narration}
      style={{ rotate: `${tilt}deg` }}
    >
      {children}
    </p>
  );
}

// a number to see at a glance, its few words under it
export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div>
      <p className={styles.statValue}>{value}</p>
      <p className={styles.statLabel}>{label}</p>
    </div>
  );
}

// the "Vol. 9" tab across a volume's cover, as the price pages have it
export function VolTab({ volume }: { volume: number }) {
  return (
    <span className={styles.volTab}>
      <small>Vol.</small>
      {volume}
    </span>
  );
}

// a big book's tab instead: "Dlx 1", or "Vols. 1–2" for a book the series
// is only sold as (said as a volume's is: the word small, the numbers big)
function BookTab({ text }: { text: string }) {
  const range = /^Vols\. (.+)$/.exec(text);
  return (
    <span className={`${styles.volTab} whitespace-nowrap`}>
      {range ? (
        <>
          <small>Vols.</small>
          {range[1]}
        </>
      ) : (
        text
      )}
    </span>
  );
}

// a cover, a volume's with its tab
export function BookCover({
  series,
  image,
  volume = null,
  tab,
  width,
  tilt = 0,
}: {
  series: string;
  image: string | null;
  volume?: number | null;
  tab?: string;
  width: string;
  tilt?: number;
}) {
  return (
    <span className={styles.bookCover} style={{ width, rotate: `${tilt}deg` }}>
      <SeriesPicture name={series} url={image} sizes="120px" />
      {tab ? (
        <BookTab text={tab} />
      ) : (
        volume !== null && <VolTab volume={volume} />
      )}
    </span>
  );
}

// the visitor asks for less motion: what moves stands still
function usesLessMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

const TILTS = [-4, 2, -1, 3];

// Covers drifting slowly right to left. Each cover once: one leaving on the
// left comes back in on the right, after a gap when there are only a few.
// Still when the visitor asks for less motion
export function Strip({
  books,
  width = "4.2rem",
}: {
  books: {
    series: string;
    image: string | null;
    volume?: number | null;
    tab?: string;
  }[];
  width?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const mover = useRef<HTMLDivElement>(null);
  const [lap, setLap] = useState(0);
  const still = usesLessMotion();
  // Dragged by hand: the drift stops where it is and follows the pointer
  // either way, then drifts on from there once let go. (A mouse resting on
  // it pauses it too: styles.strip)
  const dragging = useRef<{ startX: number; from: number } | null>(null);
  // kept within one lap, so the copy behind always fills the gap
  const withinLap = (x: number) => {
    const w = ((x % lap) + lap) % lap;
    return w === 0 ? 0 : w - lap;
  };
  const shiftNow = (el: HTMLElement) =>
    new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
  const grab = (e: React.PointerEvent) => {
    const el = mover.current;
    if (still || !lap || !el) return;
    const from = shiftNow(el);
    el.style.animationName = "none";
    el.style.transform = `translateX(${from}px)`;
    dragging.current = { startX: e.clientX, from };
    box.current?.setPointerCapture(e.pointerId);
  };
  const slide = (e: React.PointerEvent) => {
    const el = mover.current;
    const drag = dragging.current;
    if (!el || !drag) return;
    el.style.transform = `translateX(${withinLap(drag.from + e.clientX - drag.startX)}px)`;
  };
  const letGo = () => {
    const el = mover.current;
    if (!el || !dragging.current) return;
    const at = shiftNow(el);
    dragging.current = null;
    // the drift again, started part way through its lap: from here on
    el.style.transform = "";
    el.style.animationDelay = `${(at / lap) * (lap / 24)}s`;
    el.style.animationName = "";
  };
  useLayoutEffect(() => {
    if (still) return;
    const measure = () =>
      setLap(
        Math.max(row.current?.offsetWidth ?? 0, box.current?.offsetWidth ?? 0),
      );
    measure();
    const watch = new ResizeObserver(measure);
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, [still, books.length]);
  const covers = (copy: number) => (
    <div
      ref={copy ? undefined : row}
      className={styles.stripRow}
      style={copy ? { position: "absolute", left: lap, top: 0 } : undefined}
      aria-hidden={copy ? true : undefined}
    >
      {books.map((b, i) => (
        <BookCover
          key={`${b.series}-${b.volume ?? "s"}-${i}`}
          series={b.series}
          image={b.image}
          volume={b.volume ?? null}
          tab={b.tab}
          width={width}
          tilt={TILTS[i % TILTS.length]}
        />
      ))}
    </div>
  );
  return (
    // standing still (less motion asked for): scrolled by hand instead, so
    // every cover can still be reached
    <div
      ref={box}
      className={`${styles.strip} ${still ? "overflow-x-auto [scrollbar-width:none]" : styles.stripMoving}`}
      onPointerDown={grab}
      onPointerMove={slide}
      onPointerUp={letGo}
      onPointerCancel={letGo}
    >
      <div
        ref={mover}
        className={still ? "relative" : "year-drift relative"}
        style={
          lap
            ? ({
                "--lap": `${lap}px`,
                // about 24 pixels a second: slow enough to see each cover
                animationDuration: `${lap / 24}s`,
              } as React.CSSProperties)
            : undefined
        }
      >
        {covers(0)}
        {!still && lap > 0 && covers(1)}
      </div>
    </div>
  );
}

// a pile of book spines lying flat: one a volume, never more than ten
const SPINES = [
  "#b14a3c",
  "#f8d46b",
  "#1d1a16",
  "#cdd6fb",
  "#f2c9bf",
  "#bfe6c8",
];
export function Pile({ count }: { count: number }) {
  const spines = Math.min(10, Math.max(0, count));
  return (
    <div className={styles.pile} aria-hidden>
      {Array.from({ length: spines }, (_, i) => (
        <span
          key={i}
          className={styles.spine}
          style={{
            width: `${6.5 + (((i * 37) % 30) - 15) / 16}rem`,
            marginLeft: `${((i * 23) % 14) / 16}rem`,
            background: SPINES[i % SPINES.length],
            rotate: `${((i * 13) % 5) - 2}deg`,
          }}
        />
      ))}
    </div>
  );
}

// once, as it comes into view: true from then on
function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setSeen(true);
          watch.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

const HUES = ["#7fb069", "#c0392b", "#5b6770", "#d9822b", "#3d6fb6", "#8e5ba8"];

// A series they own every volume of: its whole run of spines, as on a shelf,
// and a red stamp that thumps down on it once as it comes into view
export function FullRun({
  set,
  order,
}: {
  set: YearCollector["fullSets"][number];
  order: number;
}) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const hue = HUES[order % HUES.length];
  return (
    <div ref={ref} className={styles.fullRun}>
      <div className={styles.fullRunShelf}>
        <BookCover series={set.series} image={set.image} width="2.6rem" />
        <div className={styles.fullRunSpines} aria-hidden>
          {Array.from({ length: Math.min(set.volumes, 60) }, (_, v) => (
            <span
              key={v}
              className={styles.fullRunSpine}
              style={{
                background: hue,
                height: `${3.2 + ((v * 7) % 5) / 16}rem`,
              }}
            />
          ))}
        </div>
        <span
          className={`${styles.fullRunStamp} ${seen ? "year-thump" : "opacity-0"}`}
          style={{ animationDelay: `${order * 0.45}s` }}
        >
          {set.ongoing ? "All caught up" : "Complete"}
        </span>
      </div>
      <Narration small tilt={-0.5}>
        {shortSeries(set.series)} · {set.volumes} of {set.volumes}
        {set.ongoing ? " out so far" : ""}
      </Narration>
    </div>
  );
}

// The big books in a display case: one at a time, large, on a ledge under a
// soft spotlight, biggest first; swipe or tap the dots for the next. A holo
// shine sweeps each cover once as it comes into view
export function Showcase({ stacks }: { stacks: YearCollector["editions"] }) {
  // one page a series, its editions side by side
  const pages = showcasePages(stacks);
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const look = () => setAt(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener("scroll", look, { passive: true });
    return () => el.removeEventListener("scroll", look);
  }, []);
  const go = (i: number) =>
    row.current?.scrollTo({
      left: i * row.current.clientWidth,
      behavior: "smooth",
    });
  const last = pages.length - 1;
  return (
    <div>
      <div className="relative">
        <div
          ref={row}
          className={styles.showcase}
          // a laptop's keyboard: left and right go through the books
          tabIndex={pages.length > 1 ? 0 : undefined}
          aria-label="The big books"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" && at < last) {
              e.preventDefault();
              go(at + 1);
            }
            if (e.key === "ArrowLeft" && at > 0) {
              e.preventDefault();
              go(at - 1);
            }
          }}
        >
          {pages.map((page, i) => (
            <ShowcasePage key={page[0]!.series} page={page} shown={i === at} />
          ))}
        </div>
        {/* a mouse can't swipe: arrows either side of the book, on a laptop
          only, and not past either end */}
        {at > 0 && (
          <button
            type="button"
            className={`${styles.showcaseArrow} left-0`}
            aria-label="The big book before"
            onClick={() => go(at - 1)}
          >
            <ChevronLeftIcon />
          </button>
        )}
        {at < last && (
          <button
            type="button"
            className={`${styles.showcaseArrow} right-0`}
            aria-label="The next big book"
            onClick={() => go(at + 1)}
          >
            <ChevronRightIcon />
          </button>
        )}
      </div>
      {pages.length > 1 && (
        <div className={styles.showcaseDots}>
          {pages.map((page, i) => (
            <button
              key={page[0]!.series}
              type="button"
              className={styles.showcaseDot}
              data-on={i === at || undefined}
              aria-label={pageName(page)}
              onClick={() => go(i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// one page of the case: a series' big books on one ledge under a soft
// spotlight, each edition its own stack, smaller when there's more than one
function ShowcasePage({
  page,
  shown,
}: {
  page: YearCollector["editions"];
  shown: boolean;
}) {
  const small = page.length > 1;
  return (
    <figure className={styles.showcaseBook}>
      {/* the spotlight: only as tall as the books, never behind the words */}
      <span
        className={styles.spotlight}
        // (a smaller one sits lower, behind the smaller books)
        style={
          page.length > 2
            ? { width: "7.5rem", height: "7.5rem", top: "7.5rem" }
            : small
              ? { width: "10.5rem", height: "10.5rem", top: "5.5rem" }
              : undefined
        }
        aria-hidden
      />
      {/* the books stand at one height on every page (as tall as a single
          big book), so the ledge never moves on a swipe */}
      <span
        className={`flex h-[15rem] items-end ${page.length > 2 ? "gap-4" : "gap-7"}`}
      >
        {page.map((stack) => (
          <BookStack
            key={stack.label}
            stack={stack}
            shown={shown}
            small={small}
            tiny={page.length > 2}
          />
        ))}
      </span>
      {/* one width on every page, so the ledge never jumps on a swipe */}
      <span className={styles.ledge} aria-hidden />
      <figcaption className={styles.showcaseCaption}>
        <strong>{pageName(page)}</strong>
        <span>{pageInside(page)}</span>
      </figcaption>
    </figure>
  );
}

// three or more side by side: as wide as the screen leaves for each, so
// all of them fit on a phone too
const TINY = "clamp(2.75rem, 13vw, 4.5rem)";

// one edition's books: the front book, the rest fanned behind it, its spine
// and its stamp. A box set is drawn as a box (BoxSet)
function BookStack({
  stack,
  shown,
  small,
  tiny,
}: {
  stack: YearCollector["editions"][number];
  shown: boolean;
  // beside another edition; `tiny`: beside two or more, so all fit
  small: boolean;
  tiny: boolean;
}) {
  if (stack.box)
    return <BoxSet stack={stack} shown={shown} small={small} tiny={tiny} />;
  // thicker for more volumes in each book
  const side = 0.6 + (stack.inside / stack.books) * 0.25;
  const thick = side * (small ? 0.7 : 1);
  const behind = Math.min(stack.books, 4) - 1;
  const cover = tiny
    ? { width: TINY }
    : small
      ? { width: "6.5rem" }
      : undefined;
  return (
    <span className={styles.showcaseStack}>
      {Array.from({ length: behind }, (_, i) => (
        <span
          key={i}
          className={styles.showcaseBehind}
          style={{
            ...cover,
            left: `${(behind - i) * (small ? 0.5 : 0.75)}rem`,
            bottom: `${(behind - i) * (small ? 0.25 : 0.375)}rem`,
            rotate: `${(behind - i) * 3}deg`,
          }}
          aria-hidden
        >
          {/* each book behind the front one, with its own cover */}
          <SeriesPicture
            name={stack.series}
            url={stack.covers?.[behind - i] ?? stack.image ?? null}
            sizes="160px"
          />
        </span>
      ))}
      <span
        className={styles.showcaseSpine}
        style={{
          width: `${thick}rem`,
          ...(tiny
            ? { height: `calc(${TINY} * 1.5)` }
            : small
              ? { height: "9.75rem" }
              : {}),
        }}
        aria-hidden
      />
      <span className={styles.showcaseFront} style={cover}>
        <SeriesPicture
          name={stack.series}
          url={stack.image ?? null}
          sizes="200px"
        />
        <span className={shown ? "year-shine" : "hidden"} aria-hidden />
      </span>
      <StackStamp stack={stack} small={small} tiny={tiny} />
    </span>
  );
}

// a stack's stamp: its edition, and how many when there's more than one
function StackStamp({
  stack,
  small,
  tiny,
}: {
  stack: YearCollector["editions"][number];
  small: boolean;
  tiny: boolean;
}) {
  return (
    <span className={styles.showcaseStamp}>
      <Stamp tilt={8} big={!small}>
        {/* said short beside two others, so the stamps never run together */}
        {`${tiny ? shortEditionName(stack.label) : stack.label}${stack.books > 1 ? ` ×${stack.books}` : ""}`}
      </Stamp>
    </span>
  );
}

// A box set's drawing, in its own units: the front (the series' cover) 100
// wide and 150 tall, and the box's depth, 24, running up and back to the
// left, so its side and its top show. The app's box is drawn to the same
// numbers (MangaTrackerNative components/year/YearParts.tsx)
const BOX = { front: 100, tall: 150, deep: 24 } as const;
const BOX_WIDE = BOX.front + BOX.deep;
const BOX_HIGH = BOX.tall + BOX.deep;

// "1–23", or "6 VOLS." for a box whose volumes aren't known
const boxRange = (stack: YearCollector["editions"][number]) =>
  stack.firstVolume === null
    ? `${stack.inside} vols.`
    : stack.lastVolume !== stack.firstVolume
      ? `${stack.firstVolume}–${stack.lastVolume}`
      : `${stack.firstVolume}`;

// A box set, drawn as a box. Its own photo when it has one (a box set's
// cover is a picture of the box), framed on white; when it has none, or it
// won't load, a box drawn in print: the series' flat cover its front, a
// clean paper top, a toned side lettered with the series and its volumes
function BoxSet({
  stack,
  shown,
  small,
  tiny,
}: {
  stack: YearCollector["editions"][number];
  shown: boolean;
  small: boolean;
  tiny: boolean;
}) {
  const photo = stack.covers?.[0] ?? null;
  // the photo that wouldn't load, so the drawn box shows in its place
  const [failed, setFailed] = useState<string | null>(null);
  // the side's screentone, one of its own on the page (a plain id: a
  // url(#...) can't hold useId's colons)
  const tone = `tone${useId().replace(/[^\w-]/g, "")}`;
  const shine = (
    <span className={shown ? "year-shine" : "hidden"} aria-hidden />
  );
  const stamp = <StackStamp stack={stack} small={small} tiny={tiny} />;
  if (photo && failed !== photo) {
    const choices = coverChoices(photo);
    return (
      <span className={styles.showcaseStack}>
        <span
          className={styles.boxPhoto}
          // beside others, about as wide as a book and its spine, so a
          // page of them still fits on a phone
          style={{
            width: tiny ? `calc(${TINY} * 1.25)` : small ? "7.5rem" : "13rem",
          }}
        >
          <img
            src={coverSrc(choices[choices.length - 1]?.url ?? photo)}
            srcSet={choices
              .map((c) => `${coverSrc(c.url)} ${c.width}w`)
              .join(", ")}
            sizes="208px"
            alt=""
            decoding="async"
            className={styles.boxPhotoImage}
            style={{
              maxHeight: tiny
                ? `calc(${TINY} * 1.3)`
                : small
                  ? "8rem"
                  : "13rem",
            }}
            onError={() => setFailed(photo)}
          />
          {shine}
        </span>
        {stamp}
      </span>
    );
  }
  // the front's width: a little narrower than a big book's, so the box,
  // its top included, stands no taller than one
  const front = tiny ? TINY : small ? "6rem" : "8.5rem";
  const series = shortSeries(stack.series);
  // the side's lettering: just the volumes when it's tiny
  const lettering = tiny ? boxRange(stack) : `${series} · ${boxRange(stack)}`;
  // as big as the side is deep, smaller for a long name, so it fits
  const size = Math.min(13, (BOX.tall - 16) / (lettering.length * 0.5));
  const percent = (n: number, of: number) => `${(n / of) * 100}%`;
  const line = {
    fill: "none",
    stroke: "var(--stamp-ink)",
    strokeWidth: 2,
    strokeLinejoin: "round",
    vectorEffect: "non-scaling-stroke",
  } as const;
  return (
    <span className={styles.showcaseStack}>
      <span
        className={styles.box}
        style={{
          width: `calc(${front} * ${BOX_WIDE / BOX.front})`,
          aspectRatio: `${BOX_WIDE} / ${BOX_HIGH}`,
        }}
      >
        <span
          className={styles.boxFront}
          style={{
            left: percent(BOX.deep, BOX_WIDE),
            top: percent(BOX.deep, BOX_HIGH),
            width: percent(BOX.front, BOX_WIDE),
            height: percent(BOX.tall, BOX_HIGH),
          }}
        >
          <SeriesPicture
            name={stack.series}
            url={stack.image ?? null}
            sizes="160px"
          />
          {shine}
        </span>
        <svg
          viewBox={`0 0 ${BOX_WIDE} ${BOX_HIGH}`}
          className={styles.boxLines}
          aria-hidden
        >
          <defs>
            {/* the side's screentone: fine dots of the ink */}
            <pattern
              id={tone}
              width="3.5"
              height="3.5"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1.75" cy="1.75" r="0.75" fill="var(--stamp-ink)" />
            </pattern>
          </defs>
          {/* the top: clean paper, the lit face */}
          <polygon
            points={`0,0 ${BOX.front},0 ${BOX_WIDE},${BOX.deep} ${BOX.deep},${BOX.deep}`}
            fill="#fbf8f0"
          />
          {/* the side: paper a shade darker, under a light tone */}
          <polygon
            points={`0,0 ${BOX.deep},${BOX.deep} ${BOX.deep},${BOX_HIGH} 0,${BOX.tall}`}
            fill="#e6ddc7"
          />
          <polygon
            points={`0,0 ${BOX.deep},${BOX.deep} ${BOX.deep},${BOX_HIGH} 0,${BOX.tall}`}
            fill={`url(#${tone})`}
            opacity={0.22}
          />
          {/* lettered up the side, leaning back with it */}
          <text
            transform={`matrix(0,-1,1,1,${BOX.deep / 2},${BOX.tall / 2 + BOX.deep / 2})`}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={size}
            fill="var(--stamp-ink)"
            className="font-brand uppercase"
            letterSpacing="0.04em"
          >
            {lettering}
          </text>
          {/* every edge inked: top, side, front */}
          <polygon
            points={`0,0 ${BOX.front},0 ${BOX_WIDE},${BOX.deep} ${BOX.deep},${BOX.deep}`}
            {...line}
          />
          <polygon
            points={`0,0 ${BOX.deep},${BOX.deep} ${BOX.deep},${BOX_HIGH} 0,${BOX.tall}`}
            {...line}
          />
          <rect
            x={BOX.deep}
            y={BOX.deep}
            width={BOX.front}
            height={BOX.tall}
            {...line}
          />
        </svg>
      </span>
      {stamp}
    </span>
  );
}
