// The edition books they've recorded for a series on their shelf (a VIZBIG
// 5, a Definitive 2), asked for once by its price page and handed to what
// draws them (the little shelf, the covers' stamps), so they all say the
// same. Recorded books they've since unticked a volume of come too: whoever
// draws one checks its volumes are all still theirs. None when it isn't
// theirs, or until they're in. The app's own is lib/useRecordedBooks.ts
import { useEffect, useState } from "react";
import { getRecordedBooks } from "../../lib/booksApi";
import type { OwnedBook } from "../../lib/books";

export function useRecordedBooks(mangaId: number | null) {
  const [got, setGot] = useState<{ id: number | null; books: OwnedBook[] }>({
    id: null,
    books: [],
  });
  useEffect(() => {
    if (mangaId == null) return;
    const controller = new AbortController();
    getRecordedBooks(mangaId, controller.signal)
      .then(({ books, unticked }) =>
        setGot({ id: mangaId, books: [...books, ...(unticked ?? [])] }),
      )
      .catch(() => {});
    return () => controller.abort();
  }, [mangaId]);
  return got.id === mangaId ? got.books : [];
}
