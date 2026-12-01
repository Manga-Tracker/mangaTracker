// The New tab's cover for what's next: the book itself (VIZBIG 5's, or vol.
// 37's: lib/editionNews.ts nextCoverOf), and the series' own cover
// (SeriesPicture) when there's no such book, or its picture is missing or
// won't load. Never an empty frame.
//
// Fills its box, like SeriesPicture: the box around it must be `relative`
// and have a size.
import { useState } from "react";
import { novelParts } from "../../lib/prices";
import Cover from "./Cover";
import LightNovelBand from "./LightNovelBand";
import SeriesPicture from "./SeriesPicture";

type Props = {
  // the next book's cover; none, and it's the series' cover
  book: string | null | undefined;
  // the series, for its own cover
  name: string;
  lightNovel?: boolean;
  url?: string | null;
  sizes: string;
  japanFirst?: boolean;
};

export default function NextBookCover({
  book,
  name,
  lightNovel,
  url,
  sizes,
  japanFirst,
}: Props) {
  // the book whose picture turned out not to exist
  const [failed, setFailed] = useState<string | null>(null);
  if (!book || failed === book)
    return (
      <SeriesPicture
        name={name}
        lightNovel={lightNovel}
        url={url}
        sizes={sizes}
        japanFirst={japanFirst}
      />
    );
  return (
    <>
      <Cover
        url={book}
        sizes={sizes}
        className="absolute inset-0 size-full object-cover"
        onFail={() => setFailed(book)}
      />
      {(lightNovel || novelParts(name).lightNovel) && <LightNovelBand />}
    </>
  );
}
