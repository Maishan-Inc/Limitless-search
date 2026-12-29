export interface NovelSummary {
  id: string;
  title: string;
  author: string;
  cover: string;
  description: string;
}

export interface CatalogEntry {
  id: string;
  title: string;
  volume: string;
  available: boolean;
  excerptOnly: boolean;
}

export interface Novel extends NovelSummary {
  chapters: CatalogEntry[];
  fullTextConfigured?: boolean;
}

export interface NovelChapter {
  id: string;
  title: string;
  paragraphs: string[];
  font: string | null;
  excerpt: boolean;
}

export function chapterUrl(book: string, id: string): `/api/novels/chapter?${string}` {
  return `/api/novels/chapter?book=${encodeURIComponent(book)}&id=${encodeURIComponent(id)}`;
}

export function fontUrl(id: string): `/api/novels/font?${string}` {
  return `/api/novels/font?id=${encodeURIComponent(id)}`;
}
