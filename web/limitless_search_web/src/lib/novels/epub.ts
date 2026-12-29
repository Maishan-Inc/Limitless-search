import { strToU8, zipSync, type Zippable } from "fflate";
import { fetchSiteApi } from "../site-api";
import { chapterUrl, fontUrl, type CatalogEntry, type Novel, type NovelChapter } from "./types";

function escapeXml(value: string) {
  return value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function page(title: string, body: string, css = "") {
  return `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN"><head><title>${escapeXml(title)}</title>${css}</head><body>${body}</body></html>`;
}

export interface EpubResources {
  chapter(book: string, id: string, signal: AbortSignal): Promise<NovelChapter | null>;
  font(id: string, signal: AbortSignal): Promise<Uint8Array>;
}

const remoteResources: EpubResources = {
  async chapter(book, id, signal) {
    const response = await fetchSiteApi(chapterUrl(book, id), { signal });
    if ([403, 404, 422].includes(response.status)) return null;
    if (!response.ok) throw new Error(`Chapter ${id}`);
    return response.json();
  },
  async font(id, signal) {
    const response = await fetchSiteApi(fontUrl(id), { signal });
    if (!response.ok) throw new Error(`Font ${id}`);
    return new Uint8Array(await response.arrayBuffer());
  },
};

export async function createEpub(book: Novel, entries: CatalogEntry[], signal: AbortSignal, progress: (done: number) => void, resources: EpubResources = remoteResources) {
  if (!entries.length) throw new Error("Empty chapter selection");
  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
  };
  const fonts = new Set<string>();
  const nav: string[] = [], spine: string[] = [], items: string[] = [];
  const skipped: string[] = [];
  for (const [index, entry] of entries.entries()) {
    signal.throwIfAborted();
    if (!entry.available) {
      skipped.push(entry.title);
      progress(index + 1);
      continue;
    }
    const chapter = await resources.chapter(book.id, entry.id, signal);
    if (!chapter) {
      skipped.push(entry.title);
      progress(index + 1);
      continue;
    }
    const { font } = chapter;
    if (font && !fonts.has(font)) {
      files[`font-${font}.woff2`] = await resources.font(font, signal);
      items.push(`<item id="f${font}" href="font-${font}.woff2" media-type="font/woff2"/>`);
      fonts.add(font);
    }
    const title = chapter.title + (chapter.excerpt ? "（官网试读片段）" : "");
    const href = `chapter-${entry.id}.xhtml`;
    const style = font ? `<style>@font-face{font-family:Novel;src:url(font-${font}.woff2)}p{font-family:Novel,serif}</style>` : "";
    files[href] = strToU8(page(title, `<h1>${escapeXml(title)}</h1>` + chapter.paragraphs.map(p => `<p>${escapeXml(p)}</p>`).join(""), style));
    nav.push(`<li><a href="${href}">${escapeXml(title)}</a></li>`);
    spine.push(`<itemref idref="c${entry.id}"/>`);
    items.push(`<item id="c${entry.id}" href="${href}" media-type="application/xhtml+xml"/>`);
    progress(index + 1);
  }
  signal.throwIfAborted();
  if (!nav.length) throw new Error("No public chapters available");
  const omissions = skipped.length ? `<section><h2>未收录的章节（暂无公开正文）</h2><ul>${skipped.map(title => `<li>${escapeXml(title)}</li>`).join("")}</ul></section>` : "";
  files["nav.xhtml"] = strToU8(page(book.title, `<nav epub:type="toc"><h1>目录</h1><ol>${nav.join("")}</ol></nav>${omissions}`));
  const id = `https://fanqienovel.com/page/${book.id}`;
  files["book.opf"] = strToU8(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}#${entries[0].id}-${entries[entries.length-1].id}</dc:identifier><dc:title>${escapeXml(book.title)}</dc:title><dc:creator>${escapeXml(book.author)}</dc:creator><dc:language>zh-CN</dc:language><dc:source>${id}</dc:source><meta property="dcterms:modified">${new Date().toISOString().slice(0,19)}Z</meta></metadata><manifest><item id="toc" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items.join("")}</manifest><spine>${spine.join("")}</spine></package>`);
  const blob = new Blob([new Uint8Array(zipSync(files, { level: 1 }))], { type: "application/epub+zip" });
  return { blob, skipped: skipped.length };
}
