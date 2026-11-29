import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildSuggestionRequest,
  buildSearchRequest,
  chapterPageIssues,
  createBrowserTransport,
  createMangaSourceAdapters,
  createSourceAdapter,
  MangaRequestError,
  parseCatalog,
  parseDetail,
  parseDomImages,
  parseDumanwuImages,
  parseDumanwuMoreChapters,
  parseHtmlSuggestions,
  parseManbenImageBatch,
  parseManbenInlineImages,
  parseManbenSuggestions,
  parseManhuaguiImages,
  parseRumanhuaImages,
  parseSuggestionArray,
  parseSearch,
  type ProviderId,
  type LegacyProviderId,
} from "../../src/lib/manga";
const sample = (file: string) =>
  readFileSync(
    resolve("../../outputs/manga-adapters-20261115/samples", file),
    "utf8",
  );
const request = {
  keyword: "史莱姆",
  pagination: { kind: "page" as const, page: 1 },
};
const items: Record<LegacyProviderId, string> = {
  tuku: "/manga-68201/",
  dm5: "/manhua-jshilaimulianchengji/",
  dumanwu: "/TrxNzBH/",
  rumanhua: "/news/500896",
  manben: "/mh-penglaixianshi/",
  manhuagui: "/comic/43417/",
};
const chapters: Partial<Record<ProviderId, string>> = {
  tuku: "/chapter660224/",
  dm5: "/m724844/",
  rumanhua: "/show/AGgKqcWVq7.html",
  manben: "/m716643/",
  manhuagui: "/comic/43417/622173.html",
};
const code = (expected: string) => (e: unknown) =>
  e instanceof MangaRequestError && e.diagnostic.code === expected;

test("real Rumanhua www positive search keeps result identity and excludes navigation recommendations", () => {
  const html = readFileSync(resolve("../../outputs/manga-source-access-fixes-20261116/rumanhua-www-mobile-agent-only.html"), "utf8");
  const result = parseSearch("rumanhua", html, { keyword: "海贼王", pagination: { kind: "page", page: 1 } });
  assert.equal(result.items.length, 7);
  assert.equal(result.pagination.totalItems, 7);
  assert.equal(result.pagination.hasMore, false);
  assert.ok(result.items.some(item => item.itemId === "/news/500896" && item.title === "海贼王"));
  assert.ok(result.items.every(item => item.sourceUrl.startsWith("https://www.rumanhua.org/news/") && item.coverUrl?.startsWith("https://")));
  assert.ok(!result.items.some(item => ["/news/501359", "/news/503130"].includes(item.itemId)));
  const desktop = readFileSync(resolve("../../outputs/manga-source-access-fixes-20261116/rumanhua-www-complete-desktop-156.html"), "utf8");
  assert.equal(parseSearch("rumanhua", desktop, { keyword: "海贼王", pagination: { kind: "page", page: 1 } }).items.length, 0);
});

test("Rumanhua pagination follows its actual generated path and retains keyword scope", () => {
  const read = (file: string) => readFileSync(resolve("../../outputs/manga-source-access-fixes-20261116/" + file), "utf8");
  const request = {keyword:"海",pagination:{kind:"page" as const,page:1}};
  const first = parseSearch("rumanhua", read("rumanhua-www-paging-discovery.html"), request);
  assert.equal(first.pagination.totalItems,380);
  assert.equal(first.pagination.next?.kind,"cursor");
  assert.equal(first.pagination.next?.cursor,"https://www.rumanhua.org/search/%E6%B5%B7/2");
  const second = parseSearch("rumanhua",read("rumanhua-www-page2.html"),{...request,pagination:{kind:"page",page:2}});
  assert.ok(second.items.length>0);
  assert.notDeepEqual(second.items.map(x=>x.itemId),first.items.map(x=>x.itemId));
  assert.equal(buildSearchRequest("rumanhua",{...request,pagination:{kind:"page",page:2}}).url,"https://www.rumanhua.org/search/%E6%B5%B7/2");
});

test("current Manben packed full arrays preserve source CDN, identity and declared page order", () => {
  const html = readFileSync(resolve("../../outputs/manga-node-extension-20261116/manben-new-work-chapter.html"), "utf8");
  const chapter = {providerId: "manben" as const, itemId: "/mh-wodezhanjiannengshengji/", chapterId: "/m1303213/"};
  const pages = parseManbenInlineImages(html, chapter)!;
  assert.equal(pages.expectedPages, 80);
  assert.equal(chapterPageIssues(pages).complete, true);
  assert.equal(new URL(pages.images[0].url).hostname, "manhua1036zjcdn26.cdndm5.com");
  assert.ok(new URL(pages.images[0].url).pathname.endsWith("/81_4254.jpg"));
  assert.ok(new URL(pages.images[79].url).pathname.endsWith("/160_6969.jpg"));
  assert.equal(pages.images[0].width, 1200);
  assert.equal(pages.images[0].height, 2731);
  assert.equal(parseManbenInlineImages(sample("manben-chapter.html"), chapter), undefined);
  assert.throws(() => parseManbenInlineImages(html, {...chapter, chapterId: "/m1303212/"}), code("PARSE_FAILED"));
  assert.throws(() => parseManbenInlineImages(html.replace('{"w":1200,"h":2731,"d":1},', ''), chapter), code("PARSE_FAILED"));
});

test("saved full searches keep source identity, recommendations and cursor pagination distinct", () => {
  for (const id of ["tuku", "dm5", "dumanwu", "manhuagui"] as const) {
    const result = parseSearch(id, sample(`${id}-search.html`), request);
    assert.ok(result.items.length > 0, id);
    assert.ok(
      result.items.every(
        (i) =>
          i.providerId === id &&
          i.sourceUrl.startsWith(
            `https://www.${id === "tuku" ? "tuku.cc" : id === "dm5" ? "dm5.com" : id === "dumanwu" ? "dumanwu.com" : "manhuagui.com"}`,
          ),
      ),
    );
    assert.equal(
      new Set(result.items.map((i) => i.itemId)).size,
      result.items.length,
    );
    if (id !== "dumanwu") assert.equal(result.pagination.hasMore, true, id);
    if (id === "manhuagui")
      assert.match(
        result.pagination.next?.kind === "cursor"
          ? result.pagination.next.cursor!
          : "",
        /_p2\.html$/,
      );
  }
  const empty = parseSearch(
    "rumanhua",
    sample("rumanhua-search.html"),
    request,
  );
  assert.equal(empty.items.length, 0);
  assert.equal(empty.pagination.totalItems, 0);
  const manben = parseSearch("manben", sample("manben-search.html"), request);
  assert.equal(manben.items.length, 7);
  assert.equal(manben.pagination.totalItems, 7);
  assert.equal(manben.warnings?.[0].code, "SEARCH_MATCH_UNVERIFIED");
});
test("full-search empty, busy, error and broken templates are different outcomes", () => {
  assert.equal(
    parseSearch(
      "rumanhua",
      '<div class="mainSearch">共找到0条“测试”相关的结果</div>',
      request,
    ).items.length,
    0,
  );
  assert.throws(
    () =>
      parseSearch(
        "rumanhua",
        'callback({"msg":"搜索繁忙","code":-1});',
        request,
      ),
    code("RATE_LIMITED"),
  );
  assert.throws(
    () => parseSearch("rumanhua", "<title>404 Not Found</title>", request),
    code("HTTP_ERROR"),
  );
  assert.throws(
    () => parseSearch("rumanhua", "<html>different template</html>", request),
    code("PARSE_FAILED"),
  );
  assert.throws(
    () => parseSearch("rumanhua", 'callback({"items":[]});', request),
    code("PARSE_FAILED"),
  );
});

test("a synopsis cannot erase search hits, and source group headings survive whitespace", () => {
  const body =
    '<div id="search"><p class="search-tip-text">搜索：测试 共有1个结果</p><div class="swiper-card-item"><h3><a href="/manga-1/" title="测试">测试</a></h3><p>暂无漫画内容的世界冒险</p></div></div>';
  const result = parseSearch("tuku", body, { ...request, keyword: "测试" });
  assert.equal(result.items.length, 1);
  assert.equal(result.pagination.totalItems, 1);
  const item = { providerId: "tuku" as const, itemId: "/manga-1/" };
  const catalog = parseCatalog(
    "tuku",
    '<div><div><p>卷</p></div> \n <div class="manga-chapter-wrap"><a href="/chapter1/">001</a></div></div>',
    item,
    request.pagination,
  );
  assert.equal(catalog.sections[0].kind, "volume");
  assert.equal(catalog.sections[0].chapters[0].kind, "volume");
  assert.throws(
    () =>
      parseCatalog(
        "dumanwu",
        '<div class="chapterlistload"><a href="/OtherAB/1.html">第1话</a></div>',
        { providerId: "dumanwu", itemId: "/TrxNzBH/" },
        request.pagination,
      ),
    code("PARSE_FAILED"),
  );
  assert.throws(
    () =>
      parseCatalog(
        "tuku",
        '<div class="manga-chapter-wrap"><a href="/new-chapter-format/">第1话</a></div>',
        item,
        request.pagination,
      ),
    code("PARSE_FAILED"),
  );
});
test("form constraints and autocomplete encoding do not silently change a query", () => {
  for (const keyword of ["一", "1234567890123"])
    assert.throws(
      () => buildSearchRequest("dumanwu", { ...request, keyword }),
      (e) =>
        code("INVALID_KEYWORD_LENGTH")(e) &&
        (e as MangaRequestError).diagnostic.message.includes("2–12"),
    );
  const form = buildSearchRequest("dumanwu", request);
  assert.equal(form.method, "POST");
  assert.ok(form.body instanceof URLSearchParams);
  assert.equal(form.body.get("k"), "史莱姆");
  assert.match(
    buildSuggestionRequest("manhuagui", request).url,
    /%u53F2%u83B1%u59C6/,
  );
  assert.throws(
    () => buildSuggestionRequest("rumanhua", request),
    code("UNAVAILABLE"),
  );
  const suggestions = parseManbenSuggestions(
    sample("manben-suggest.txt"),
    request,
  );
  assert.equal(suggestions.items.length, 0);
  assert.equal(suggestions.match, "suggestion");
  const matching = parseManbenSuggestions(
    '[{"ID":8,"Title":"史莱姆测试","Url":"/mh-test/","LastPartUrl":"/m88/","LastPartName":"第1回"}]',
    request,
  );
  assert.equal(matching.items[0].sourceId, "8");
  assert.equal(
    matching.items[0].latestChapterUrl,
    "https://www.manben.com/m88/",
  );
  for (const id of ["tuku", "dm5"] as const)
    assert.equal(
      parseHtmlSuggestions(id, sample(`${id}-suggest.txt`), request).match,
      "suggestion",
    );
});

test("source autocomplete schemas map matching real Manben items and Manhuagui t/u/s/a", () => {
  const manben = parseManbenSuggestions(sample("manben-penglai-suggest.json"), {
    ...request,
    keyword: "蓬莱仙诗",
  });
  assert.equal(manben.items.length, 1);
  assert.equal(manben.items[0].sourceId, "45997");
  assert.equal(manben.items[0].itemId, "/mh-penglaixianshi/");
  assert.equal(
    manben.items[0].latestChapterUrl,
    "https://www.manben.com/m779947/",
  );
  // Contract fixture transcribed from the current source renderer, not live-source proof.
  const manhuagui = parseSuggestionArray(
    "manhuagui",
    JSON.stringify([
      { t: "史莱姆测试", u: "/comic/43417/", s: "1", a: "作者" },
    ]),
    request,
  );
  assert.equal(manhuagui.match, "suggestion");
  assert.equal(manhuagui.items[0].publication, "completed");
  assert.deepEqual(manhuagui.items[0].authors, ["作者"]);
  assert.throws(
    () =>
      parseSuggestionArray(
        "manhuagui",
        JSON.stringify([
          { t: "测试", u: "https://other.invalid/comic/1/", s: "1", a: "作者" },
        ]),
        request,
      ),
    code("PARSE_FAILED"),
  );
});
test("saved details and complete hidden catalogs retain original section and chapter order", () => {
  const counts: Partial<Record<ProviderId, number>> = {
    tuku: 69,
    dm5: 114,
    rumanhua: 1203,
    manben: 5,
  };
  for (const id of [
    "tuku",
    "dm5",
    "rumanhua",
    "manben",
    "manhuagui",
  ] as const) {
    const item = { providerId: id, itemId: items[id] },
      body = sample(`${id}-detail.html`);
    const detail = parseDetail(id, body, item);
    assert.ok(detail.title.length > 1);
    assert.ok(!/分|评价|登录/.test(detail.title));
    const catalog = parseCatalog(id, body, item, request.pagination),
      list = catalog.sections.flatMap((s) => s.chapters);
    assert.equal(catalog.completeness, "complete");
    assert.equal(list.length, new Set(list.map((c) => c.chapterId)).size);
    if (counts[id]) assert.equal(list.length, counts[id], id);
    assert.ok(
      list.some((c) => c.chapterId === chapters[id]),
      id,
    );
    assert.deepEqual(
      list.map((c) => c.sourceOrder),
      list.map((_, i) => i),
    );
    if (id === "manhuagui") {
      assert.ok(list.some((c) => c.kind === "volume"));
      assert.ok(list.some((c) => c.kind === "extra"));
      assert.deepEqual(
        catalog.sections.map((s) => s.title),
        ["单话", "番外篇", "单行本"],
      );
      assert.deepEqual(
        catalog.sections.map((s) => s.kind),
        ["main", "extra", "volume"],
      );
    }
    if (id === "dm5") assert.equal(list[0].title, "第1回");
    if (id === "rumanhua") assert.equal(list[0].kind, "extra");
  }
});
test("chapter image data is statically decoded and full page count/order verified", async () => {
  for (const id of ["tuku", "dm5", "rumanhua", "manhuagui"] as const) {
    const identity = {
        providerId: id,
        itemId: items[id],
        chapterId: chapters[id]!,
      },
      body = sample(`${id}-chapter.html`);
    const pages =
      id === "rumanhua"
        ? await parseRumanhuaImages(body, identity)
        : id === "manhuagui"
          ? parseManhuaguiImages(body, identity, sample("manhuagui-config.js"))
          : parseDomImages(id, body, identity, id === "tuku" ? 18 : 4);
    assert.equal(
      pages.images.length,
      { tuku: 18, dm5: 4, rumanhua: 57, manhuagui: 13 }[id],
      id,
    );
    assert.ok(chapterPageIssues(pages).complete);
    assert.deepEqual(
      pages.images.map((i) => i.pageIndex),
      pages.images.map((_, i) => i),
    );
    if (id === "tuku" || id === "dm5")
      assert.ok(
        pages.images.every(
          (i) => i.address.kind === "temporary" && !i.address.expiresAt,
        ),
      );
  }
  const identity = {
    providerId: "manben" as const,
    itemId: items.manben,
    chapterId: chapters.manben!,
  };
  const batches = [1, 2, 3, 4].map((i) =>
    parseManbenImageBatch(
      sample(i === 1 ? "manben-images.txt" : `manben-images-${i}.txt`),
      identity,
    ),
  );
  assert.deepEqual(
    batches.flatMap((b) => b.pages.map((p) => p.index)),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(batches[3].isEnd, true);
  assert.equal(batches[3].lastPage, 7);
  assert.throws(
    () =>
      parseManbenImageBatch(sample("manben-images.txt") + ";evil()", identity),
    code("PARSE_FAILED"),
  );
});
test("missing declared pages and dumanwu more-chapter errors cannot become complete", () => {
  const chapter = {
    providerId: "tuku" as const,
    itemId: items.tuku,
    chapterId: chapters.tuku!,
  };
  const partial = parseDomImages(
    "tuku",
    '<img data-original="https://image1032.tuku.cc/one.jpg">',
    chapter,
    2,
  );
  assert.equal(partial.completeness, "partial");
  assert.deepEqual(partial.missingPageIndices, [1]);
  const catalog = {
    providerId: "dumanwu" as const,
    itemId: items.dumanwu,
    sections: [],
    pagination: {
      current: request.pagination,
      next: null,
      hasMore: "unknown" as const,
    },
    completeness: "partial" as const,
  };
  const more = parseDumanwuMoreChapters(
    '{"code":200,"data":[{"chapterid":12,"chaptername":"番外1"},{"chapterid":13,"chaptername":"第1话"}]}',
    catalog,
  );
  assert.equal(more.sections[0].chapters[0].kind, "extra");
  assert.equal(more.sections[0].chapters[1].sourceOrder, 1);
  assert.throws(
    () => parseDumanwuMoreChapters('{"code":-1,"msg":"搜索繁忙"}', catalog),
    code("RATE_LIMITED"),
  );
  assert.throws(
    () =>
      parseDumanwuMoreChapters(
        '{"code":200,"data":[{"chapterid":"../evil","chaptername":"test"}]}',
        catalog,
      ),
    code("PARSE_FAILED"),
  );
});
test("current Dumanwu catalogs retain opaque chapter identities and append actual more data", () => {
  const item = { providerId: "dumanwu" as const, itemId: "/vzsMUsF/" };
  const first = parseCatalog(
    "dumanwu",
    sample("dumanwu-current-detail.html"),
    item,
    request.pagination,
  );
  assert.equal(first.completeness, "partial");
  assert.ok(
    first.sections
      .flatMap((s) => s.chapters)
      .some((c) => c.chapterId === "/vzsMUsF/XczVjcjf.html"),
  );
  const full = parseDumanwuMoreChapters(
    sample("dumanwu-current-more.json"),
    first,
  );
  assert.equal(full.completeness, "complete");
  assert.ok(
    full.sections
      .flatMap((s) => s.chapters)
      .some(
        (c) => c.chapterId === "/vzsMUsF/vRRbDZq.html" && c.kind === "main",
      ),
  );
  assert.equal(
    new Set(full.sections.flatMap((s) => s.chapters).map((c) => c.chapterId))
      .size,
    full.sections.flatMap((s) => s.chapters).length,
  );
});
test("actual Dumanwu packed pages decode without scripts and blocked source chapters are unavailable",()=>{
  const pages=parseDumanwuImages(sample('dumanwu-current-chapter.html'),{providerId:'dumanwu',itemId:'/vzsMUsF/',chapterId:'/vzsMUsF/zjjcXnf.html'});
  assert.equal(pages.images.length,14);assert.equal(pages.completeness,'complete');
  assert.equal(new URL(pages.images[0].url).hostname,'p9-zhuxiaobang-sign.shimolife.com');
  assert.throws(()=>parseCatalog('manben','<p>章节数据缺少，我们将进行屏蔽处理</p>',{providerId:'manben',itemId:'/mh-penglaixianshi/'},request.pagination),code('UNAVAILABLE'));
});
test("adapter rejects cross-source identity and unknown pagination before requesting", async () => {
  let calls = 0;
  const adapter = createSourceAdapter("tuku", {
      transport: {
        text: async () => {
          calls++;
          return "";
        },
        bytes: async () => {
          throw Error();
        },
      },
    }),
    context = { signal: new AbortController().signal };
  await assert.rejects(
    adapter.detail({ providerId: "dm5", itemId: items.dm5 }, context),
    code("INVALID_REQUEST"),
  );
  await assert.rejects(
    adapter.search(
      {
        ...request,
        pagination: {
          kind: "cursor",
          cursor: "https://www.tuku.cc/search?title=史莱姆&page=2",
        },
      },
      context,
    ),
    code("INVALID_REQUEST"),
  );
  assert.equal(calls, 0);
  assert.equal(createMangaSourceAdapters().length, 6);
});
test("generated pagination uses observed source URLs and temporary image signatures retain expiry", async () => {
  const calls: string[] = [],
    context = { signal: new AbortController().signal };
  const adapter = createSourceAdapter("manhuagui", {
    transport: {
      text: async (_id, _operation, req) => {
        calls.push(req.url);
        return sample("manhuagui-search.html");
      },
      bytes: async () => {
        throw Error();
      },
    },
  });
  const first = await adapter.search(request, context);
  assert.ok(first.pagination.next);
  await adapter.search(
    { ...request, pagination: first.pagination.next! },
    context,
  );
  assert.equal(
    calls[1],
    first.pagination.next?.kind === "cursor"
      ? first.pagination.next.cursor
      : "",
  );
  const identity = {
    providerId: "manhuagui" as const,
    itemId: items.manhuagui,
    chapterId: chapters.manhuagui!,
  };
  const pages = parseManhuaguiImages(
    sample("manhuagui-chapter.html"),
    identity,
    sample("manhuagui-config.js"),
  );
  assert.ok(
    pages.images.every(
      (i) => i.address.expiresAt && i.address.kind === "temporary",
    ),
  );
  assert.throws(
    () =>
      parseManhuaguiImages(
        sample("manhuagui-chapter.html"),
        { ...identity, itemId: "/comic/1/", chapterId: "/comic/1/2.html" },
        sample("manhuagui-config.js"),
      ),
    code("PARSE_FAILED"),
  );
});
test("browser text decoding honors declared old encodings and rejects malformed UTF-8", async () => {
  const transport = createBrowserTransport(
    async () =>
      new Response(new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]), {
        headers: { "Content-Type": "text/html; charset=gb2312" },
      }),
  );
  assert.equal(
    await transport.text(
      "dm5",
      "search",
      buildSearchRequest("dm5", request),
      new AbortController().signal,
    ),
    "中文",
  );
  const malformed = createBrowserTransport(
    async () =>
      new Response(new Uint8Array([0xff, 0xff]), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
  );
  await assert.rejects(
    malformed.text(
      "dm5",
      "search",
      buildSearchRequest("dm5", request),
      new AbortController().signal,
    ),
    code("PARSE_FAILED"),
  );
});

test("oversized source HTML is cancelled before it can reach a parser", async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array((2 << 20) + 1));
    },
    cancel() {
      cancelled = true;
    },
  });
  const transport = createBrowserTransport(async () => new Response(stream));
  await assert.rejects(
    transport.text(
      "tuku",
      "search",
      buildSearchRequest("tuku", request),
      new AbortController().signal,
    ),
    code("PARSE_FAILED"),
  );
  assert.equal(cancelled, true);
});

test('catalog emptiness requires an explicit message in the chapter container', () => {
  const item = { providerId: 'dm5' as const, itemId: '/manhua-jshilaimulianchengji/' };
  const page = { kind: 'page' as const, page: 1 };
  const empty = parseCatalog('dm5', '<ul id="detail-list-select-1"><li>暂无章节</li></ul>', item, page);
  assert.equal(empty.sections.length, 0);
  assert.equal(empty.completeness, 'complete');
  assert.throws(() => parseCatalog('dm5', '<p>暂无章节</p><ul id="detail-list-select-1"></ul>', item, page), code('PARSE_FAILED'));
});

test('reader empty chapter requires a message in the known image container and no image declarations', async () => {
  const { explicitEmptyChapter } = await import('../../src/lib/manga/providers/empty-chapter');
  const id = { providerId: 'dm5' as const, itemId: '/manhua-test/', chapterId: '/m123/' };
  assert.equal(explicitEmptyChapter('<div id="barChapter">本章暂无图片</div>', id)?.expectedPages, 0);
  assert.equal(explicitEmptyChapter('<header>本章暂无图片</header>', id), undefined);
  assert.equal(explicitEmptyChapter('<div id="barChapter"><img data-src="https://test/image.png">本章暂无图片</div>', id), undefined);
});
