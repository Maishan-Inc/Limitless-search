"use client";
import { useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaLibraryCopy } from "@/lib/manga-library-i18n";
import { setBookshelfItem } from "@/lib/manga/library-storage";
import type { MangaItem } from "@/lib/manga/types";
import { localItemKey } from "@/lib/manga/reader-storage";
import { useMangaLocalData, useMangaLocalNotice } from "./local-data";

export function MangaFavoriteButton({ item }: { item: MangaItem }) {
  const { language } = useLanguage(), copy = mangaLibraryCopy[language];
  const { bookshelf, initialized, mutate } = useMangaLocalData();
  const [busy, setBusy] = useState(false);
  const notice = useMangaLocalNotice();
  const saved = bookshelf.records.some(record => localItemKey(record.item) === localItemKey(item));
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    const result = await mutate(storage => setBookshelfItem(storage, item, !saved));
    notice.report(result, saved ? "removed" : "favorited"); setBusy(false);
  };
  return <div className="manga-favorite"><button type="button" className="manga-button" aria-pressed={saved} disabled={!initialized || busy} onClick={() => void toggle()} data-favorite={saved ? "saved" : "absent"}>
    {saved ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}{saved ? copy.unfavorite : copy.favorite}
  </button><p role="status" className="manga-muted">{notice.message}</p></div>;
}
