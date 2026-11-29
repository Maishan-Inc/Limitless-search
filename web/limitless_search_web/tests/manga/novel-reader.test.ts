import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { parseChapter, SourceError } from "../../src/lib/novels/source";
import { createEpub } from "../../src/lib/novels/epub";
import type { Novel } from "../../src/lib/novels/types";
import { novelBasePath, novelHref, parseNovelRoute } from "../../src/lib/novels/routes";

const book = "7123456789012345678", chapter = "7123456789012345679";
function reader(locked: boolean, showExcerpt: boolean) {
  const data = { reader: { chapterData: { bookId: book, itemId: chapter, title: "第一章", needPay: 0, isChapterLock: locked, content: "never use hidden content" } } };
  return `<script>window.__INITIAL_STATE__ = ${JSON.stringify(data)};
</script><div class="muye-reader-content"><p>公开段落</p></div>${showExcerpt ? '<div class="muye-to-vip"></div>' : ''}`;
}

test("exports only rendered paragraphs and marks official excerpts", () => {
  assert.equal(parseChapter(reader(false, false), book, chapter).excerpt, false);
  const parsed = parseChapter(reader(true, true), book, chapter);
  assert.equal(parsed.excerpt, true);
  assert.deepEqual(parsed.paragraphs, ["公开段落"]);
  assert.throws(() => parseChapter(reader(true, false), book, chapter), (e: unknown) => e instanceof SourceError && e.status === 403);
  assert.throws(() => parseChapter(reader(false, false), chapter, chapter), (e: unknown) => e instanceof SourceError && e.status === 404);
});

test("EPUB keeps chapter order, embeds one copy of its font, and identifies omitted chapters", async t => {
  const entries = ["1","2","3"].map((id, i) => ({ id, title: `章节 ${id}`, available: i !== 1, excerptOnly: i === 2, volume: "" }));
  const novel: Novel = { id: book, title: "书 & 名", author: "作者", cover: "", description: "", chapters: entries };
  let fontRequests = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("/font?")) { fontRequests++; return new Response("wOF2"); }
    const id = new URL(url, "https://example.test").searchParams.get("id");
    return Response.json({ id, title: `章节 ${id}`, paragraphs: ["<文本>"], font: "aaaabbbbcccc", excerpt: id === "3" });
  });
  const progress: number[] = [];
  const { blob, skipped } = await createEpub(novel, entries, new AbortController().signal, n => progress.push(n));
  assert.deepEqual(progress, [1, 2, 3]);
  assert.equal(skipped, 1);
  assert.equal(fontRequests, 1);
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.equal(Object.keys(files)[0], "mimetype");
  const nav = strFromU8(files["nav.xhtml"]);
  assert.match(nav, /chapter-1.xhtml[\s\S]*chapter-3.xhtml/);
  assert.match(nav, /官网试读片段/);
  assert.match(nav, /未收录[\s\S]*章节 2/);
  assert.match(strFromU8(files["chapter-3.xhtml"]), /&lt;文本&gt;/);
  assert.ok(files["font-aaaabbbbcccc.woff2"]);
});

test("book and reader links preserve the search context across direct navigation and admin path conflicts", () => {
  const context = { q: "十日 & 终焉", lang: "zh-TW", focus: chapter };
  for (const [admin, base] of [["/admin", "/novels"], ["/novels/manage", "/fanqie"]]) {
    assert.equal(novelBasePath(admin), base);
    for (const target of [novelHref(base, context, book), novelHref(base, context, book, chapter)]) {
      const url = new URL(target, "http://site.test");
      assert.equal(url.searchParams.get("q"), context.q);
      assert.equal(url.searchParams.get("lang"), context.lang);
      const route = parseNovelRoute(url.pathname.slice(base.length + 1).split("/"));
      assert.deepEqual(route, url.pathname.includes("/read/") ? { book, chapter } : { book });
      assert.equal(url.searchParams.get("focus"), route?.chapter ? null : chapter);
    }
    const back = new URL(novelHref(base, context), "http://site.test");
    assert.equal(back.pathname, "/");
    assert.equal(back.searchParams.get("type"), "novel");
    assert.equal(back.searchParams.get("focus"), null);
  }
  for (const parts of [[], ["invalid"], [book, "read"], [book, "read", "bad"], [book, "read", chapter, "more"]]) {
    assert.equal(parseNovelRoute(parts), null);
  }
});
