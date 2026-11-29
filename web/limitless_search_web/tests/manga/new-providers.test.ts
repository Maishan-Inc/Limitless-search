import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseDongmanSearch, dongmanTitleId } from "../../src/lib/manga/providers/dongman";
import { parseTonariSearch } from "../../src/lib/manga/providers/tonarinoyj";
import { parseGanganIndex, parseGanganSearch } from "../../src/lib/manga/providers/ganganonline";
import { parseGanmaSearch, ganmaConnection } from "../../src/lib/manga/providers/ganma";
import { parseMangaPlusIndex } from "../../src/lib/manga/providers/mangaplus";
import { searchMangaIndex } from "../../src/lib/manga/providers/search-utils";
import { buildSearchRequest, mangaPlusIndexUrl } from "../../src/lib/manga/sources";
import { MangaRequestError, errorState } from "../../src/lib/manga/errors";
import { itemKey, type ContentLanguage, type MangaItem, type SearchRequest } from "../../src/lib/manga/types";

const fixtures = resolve("tests/manga/fixtures/multilingual");
const sample = (name: string) => readFileSync(resolve(fixtures, name), "utf8");
const request = (keyword: string, contentLanguage: ContentLanguage): SearchRequest => ({ keyword, contentLanguage, pagination: { kind: "page", page: 1 } });
const emptyKeyword = "zzLimitlessMangaNoMatch20261122zz";
const code = (expected: string) => (error: unknown) => error instanceof MangaRequestError && error.diagnostic.code === expected;

test("official keyword contracts encode keywords and languages without accepting arbitrary parameters", () => {
  for (const [id, language, keyword, key, path] of [["dongman", "zh", "女儿", "keyword", "/search"], ["tonarinoyj", "ja", "ワンパンマン", "q", "/search"], ["ganma", "ja", "おうち彼氏", "keyword", "/web/search"]] as const) {
    const upstream = buildSearchRequest(id, request(keyword, language)); const url = new URL(upstream.url);
    assert.equal(upstream.method, "GET"); assert.equal(url.pathname, path); assert.equal(url.searchParams.get(key), keyword);
    assert.throws(() => buildSearchRequest(id, { ...request(keyword, language), parameters: { language: "ja" } }), code("INVALID_REQUEST"));
    assert.throws(() => buildSearchRequest(id, { ...request(keyword, language), pagination: { kind: "page", page: 2 } }), code("UNAVAILABLE"));
  }
  assert.equal(buildSearchRequest("ganganonline", request("上城", "ja")).url, "https://www.ganganonline.com/search");
  for (const [language, upstream] of [["en", "eng"], ["fr", "fra"], ["ru", "rus"]] as const) for (const category of ["serializing", "completed", "one-shot"] as const) {
    const url = new URL(mangaPlusIndexUrl(language, category)); assert.equal(url.origin, "https://jumpg-webapi.tokyo-cdn.com"); assert.equal(url.pathname, "/api/title_list/all_v3"); assert.equal(url.searchParams.get("lang"), upstream); assert.equal(url.searchParams.get("clang"), upstream); assert.equal(url.searchParams.get("type"), category);
  }
});

test("real Dongman search keeps title identity, covers and actual authors while excluding ranking works", () => {
  const result = parseDongmanSearch(sample("dongman-positive.html"), request("女儿", "zh"));
  assert.equal(result.items.length, 5); assert.equal(result.contentLanguage, "zh"); assert.equal(result.pagination.totalItems, 5);
  const item = result.items.find(item => item.itemId === "1954")!;
  assert.equal(item.title, "如出一辙的女儿"); assert.equal(item.sourceUrl, "https://www.dongmanmanhua.cn/episodeList?titleNo=1954"); assert.deepEqual(item.authors, ["YIDAHM"]); assert.match(item.coverUrl!, /^https:/);
  assert.ok(result.items.every(item => item.contentLanguage === "zh" && item.sourceId === item.itemId && item.summary === undefined));
  assert.ok(!result.items.some(item => ["1599", "2914"].includes(item.itemId)));
  assert.equal(result.pagination.next, null); assert.equal(result.pagination.hasMore, false);
});

test("Dongman titleNo and title_no links share stable identities and reject unrelated or ambiguous URLs", () => {
  assert.equal(dongmanTitleId("/episodeList?titleNo=1954"), "1954");
  assert.equal(dongmanTitleId("//www.dongmanmanhua.cn/SUSPENSE/ruchuyizhedenver/list?title_no=1954"), "1954");
  for (const url of ["https://unrelated.invalid/episodeList?titleNo=1954", "/search?titleNo=1954", "/episodeList?titleNo=abc", "/episodeList?titleNo=1954&title_no=100", "/episodeList?titleNo=1954&titleNo=100"]) assert.equal(dongmanTitleId(url), undefined);
  assert.throws(() => parseDongmanSearch(sample("dongman-positive.html").replace('data-title-no="1954"', 'data-title-no="100"'), request("女儿", "zh")), code("PARSE_FAILED"));
});

test("Dongman real empty state stays empty despite recommendations and malformed pages stay failures", () => {
  const result = parseDongmanSearch(sample("dongman-empty.html"), request(emptyKeyword, "zh")); assert.deepEqual(result.items, []);
  assert.throws(() => parseDongmanSearch(sample("dongman-empty.html"), request("different", "zh")), code("PARSE_FAILED"));
  assert.throws(() => parseDongmanSearch('<html><body><ul class="card_lst"><li>推荐漫画</li></ul></body></html>', request("女儿", "zh")), code("PARSE_FAILED"));
  const missing = sample("dongman-positive.html").replace(/<p class="author">[\s\S]*?<\/p>/g, "").replace(/<img\b[^>]*>/g, "");
  const parsed = parseDongmanSearch(missing, request("女儿", "zh")); assert.ok(parsed.items.every(item => item.authors === undefined && item.coverUrl === undefined));
});

test("real Tonari search uses series IDs distinct from first and newest episode IDs", () => {
  const result = parseTonariSearch(sample("tonarinoyj-positive.html"), request("ワンパンマン", "ja"));
  assert.equal(result.items.length, 5); assert.equal(new Set(result.items.map(item => item.itemId)).size, 5);
  const main = result.items.find(item => item.title === "ワンパンマン")!;
  assert.equal(main.itemId, "series:13932016480028984490"); assert.equal(main.sourceId, "13932016480028984490"); assert.equal(main.sourceUrl, "https://tonarinoyj.jp/episode/13932016480028985383"); assert.deepEqual(main.authors, ["ＯＮＥ/村田雄介"]);
  assert.ok(result.items.some(item => item.title.includes("番外編"))); assert.ok(result.items.some(item => item.title.includes("原稿大全")));
  assert.ok(result.items.every(item => item.contentLanguage === "ja" && item.coverUrl && item.itemId.startsWith("series:")));
  const noCover = parseTonariSearch(sample("tonarinoyj-positive.html").replace(/<img\b[^>]*>/g, ""), request("ワンパンマン", "ja"));
  assert.equal(noCover.items[0].itemId, "first-episode:13932016480028985383"); assert.equal(noCover.items[0].sourceId, undefined);
});

test("Tonari 404 no-match document is validated by keyword and structure, not status alone", () => {
  assert.deepEqual(parseTonariSearch(sample("tonarinoyj-empty.html"), request(emptyKeyword, "ja")).items, []);
  assert.throws(() => parseTonariSearch(sample("tonarinoyj-empty.html"), request("ワンパンマン", "ja")), code("PARSE_FAILED"));
  assert.throws(() => parseTonariSearch("<html><title>404 Not Found</title><body>404</body></html>", request(emptyKeyword, "ja")), code("HTTP_ERROR"));
  const body = sample("tonarinoyj-positive.html");
  const list = body.match(/<ul class="series-list">[\s\S]*?<\/ul>/)![0];
  assert.throws(() => parseTonariSearch(`<html><body>${list}</body></html>`, request("ワンパンマン", "ja")), code("PARSE_FAILED"));
});

test("Gangan real catalog supports title and source-provided author matching and filtered pagination", () => {
  const index = parseGanganIndex(sample("ganganonline-index.html"));
  assert.ok(index.length > 0); assert.equal(new Set(index.map(item => item.itemId)).size, index.length);
  const result = parseGanganSearch(sample("ganganonline-index.html"), request("上城", "ja"));
  assert.equal(result.strategy, "catalog_index"); assert.equal(result.pagination.totalItems, 1); assert.equal(result.items[0].itemId, "2607"); assert.equal(result.items[0].title, "上城くんのお望みのまま"); assert.deepEqual(result.items[0].authors, ["冬谷リク"]); assert.equal(result.items[0].sourceUrl, "https://www.ganganonline.com/title/2607");
  assert.ok(parseGanganSearch(sample("ganganonline-index.html"), request("冬谷リク", "ja")).items.some(item => item.itemId === "2607"));
  assert.equal(parseGanganSearch(sample("ganganonline-index.html"), request(emptyKeyword, "ja")).items.length, 0);
  const first = searchMangaIndex("ganganonline", "ja", index, request("ん", "ja"));
  assert.ok(first.pagination.totalItems! > first.items.length); assert.equal(first.items.length, 24); assert.deepEqual(first.pagination.next, { kind: "page", page: 2 });
  const next = searchMangaIndex("ganganonline", "ja", index, { ...request("ん", "ja"), pagination: first.pagination.next! });
  assert.equal(next.pagination.totalItems, first.pagination.totalItems); assert.ok(next.items.every(item => item.contentLanguage === "ja" && !first.items.some(other => other.itemId === item.itemId)));
});

test("catalog matching ranks titles before authors and does not invent author metadata", () => {
  const title = parseGanganIndex(sample("ganganonline-index.html"))[0];
  const index: MangaItem[] = [{ ...title, itemId: "1", title: "対象の作品" }, { ...title, itemId: "2", title: "別作品", authors: ["対象"] }, { ...title, itemId: "3", title: "対象", authors: undefined }, { ...title, itemId: "4", title: "別の対象作品" }, { ...title, itemId: "5", title: "不一致", authors: undefined }];
  const result = searchMangaIndex("ganganonline", "ja", index, request("対象", "ja")); assert.deepEqual(result.items.map(item => item.itemId), ["3", "1", "4", "2"]); assert.equal(result.items[0].authors, undefined);
  assert.throws(() => parseGanganIndex('<html><body><script id="__NEXT_DATA__">{"page":"/search","props":{"pageProps":{"data":{}}}}</script></body></html>'), code("PARSE_FAILED"));
});

test("real GANMA Flight search returns actual broad matches with UUID identity and source entry", () => {
  const result = parseGanmaSearch(sample("ganma-positive.html"), request("おうち彼氏", "ja"));
  assert.equal(result.items.length, 20); assert.equal(result.pagination.totalItems, 25); assert.equal(result.relatedMatches, true); assert.equal(result.warnings, undefined);
  const first = result.items[0]; assert.equal(first.itemId, "68975c50-c0f7-43e0-808f-9b3d9dda530e"); assert.equal(first.sourceUrl, "https://ganma.jp/web/magazine/ouchi"); assert.match(first.title, /^おうち彼氏/); assert.ok(first.authors?.length); assert.equal(first.contentLanguage, "ja");
  assert.equal(result.pagination.next?.kind, "cursor"); assert.ok(result.items.some(item => !item.title.includes("おうち彼氏")));
});

test("real GANMA public action follows actual cursor, warns about unverified matching and distinguishes empty data", () => {
  const first = parseGanmaSearch(sample("ganma-action-first.txt"), request("おうち彼氏", "ja"), "action");
  const second = parseGanmaSearch(sample("ganma-action-next.txt"), { ...request("おうち彼氏", "ja"), pagination: first.pagination.next! }, "action");
  assert.equal(second.items.length, 5); assert.equal(second.pagination.totalItems, 25); assert.equal(second.pagination.next, null); assert.equal(second.pagination.hasMore, false);
  assert.equal(second.warnings?.[0].code, "SEARCH_MATCH_UNVERIFIED"); assert.equal(second.relatedMatches, true);
  assert.ok(second.items.every(item => !first.items.some(previous => item.itemId === previous.itemId)));
  assert.deepEqual(parseGanmaSearch(sample("ganma-empty.html"), request(emptyKeyword, "ja")).items, []);
  assert.throws(() => ganmaConnection('<html><body><script>alert("not data")</script><p>Recommendations</p></body></html>'), code("PARSE_FAILED"));
  assert.throws(() => ganmaConnection('0:{"a":"$@1"}\n1:{"__typename":"SomethingElse"}\n', "action"), code("PARSE_FAILED"));
});

// Explicitly constructed protocol data. These helpers are not live success samples.
const concat = (...parts: Uint8Array[]): Uint8Array => new Uint8Array(Buffer.concat(parts));
const varint = (number: number): Uint8Array => {
  let remaining = BigInt(number); const bytes: number[] = [];
  do { const low = Number(remaining & BigInt(127)); remaining >>= BigInt(7); bytes.push(low | (remaining ? 128 : 0)); } while (remaining);
  return new Uint8Array(bytes);
};
const uint = (field: number, number: number) => concat(varint(field * 8), varint(number));
const nested = (field: number, bytes: Uint8Array) => concat(varint(field * 8 + 2), varint(bytes.length), bytes);
const string = (field: number, value: string) => nested(field, new TextEncoder().encode(value));
const controlledTitle = (id: number, name: string, language?: number): Uint8Array => concat(uint(1, id), string(2, name), string(3, "Verified schema test author"), string(4, "https://mangaplus.shueisha.co.jp/cover.jpg"), ...(language === undefined ? [] : [uint(7, language)]));
const controlledCatalog = (...titles: Uint8Array[]) => nested(1, nested(35, concat(nested(1, controlledTitle(999, "Promotional content", 0)), nested(3, concat(...titles.map(title => nested(2, title)))))));

test("MANGA Plus real HTTP 200 Protobuf geo errors remain region errors for all three languages", () => {
  for (const [language, upstream] of [["en", "eng"], ["fr", "fra"], ["ru", "rus"]] as const) {
    const bytes = readFileSync(resolve(fixtures, `mangaplus-${upstream}-geo.bin`)); assert.deepEqual([...bytes], [18, 2, 8, 3]);
    assert.throws(() => parseMangaPlusIndex(bytes, language), error => error instanceof MangaRequestError && error.diagnostic.code === "GEOIP_BLOCKING" && error.diagnostic.httpStatus === 200 && errorState(error.diagnostic) === "region_unavailable");
  }
});

test("controlled MANGA Plus success schema filters actual title language, excludes promotions and keeps version identities", () => {
  const data = controlledCatalog(controlledTitle(100, "ONE PIECE"), controlledTitle(100, "ONE PIECE français", 2), controlledTitle(100, "ONE PIECE русский", 5), controlledTitle(200, "Español", 1));
  const results = ["en", "fr", "ru"].map(language => parseMangaPlusIndex(data, language as "en"));
  assert.deepEqual(results.map(items => items.length), [1, 1, 1]); assert.deepEqual(results.map(items => items[0].contentLanguage), ["en", "fr", "ru"]);
  assert.ok(results.every(items => items[0].itemId === "100" && items[0].sourceUrl === "https://mangaplus.shueisha.co.jp/titles/100" && items[0].authors?.length));
  assert.equal(new Set(results.map(items => itemKey(items[0]))).size, 3); assert.ok(results.every(items => !items.some(item => item.itemId === "999")));
  assert.deepEqual(parseMangaPlusIndex(nested(1, nested(35, new Uint8Array())), "en"), []);
  assert.deepEqual(parseMangaPlusIndex(controlledCatalog(controlledTitle(200, "Only Spanish", 1)), "fr"), []);
});

test("controlled MANGA Plus maintenance, authorization, generic and malformed responses are distinct", () => {
  for (const [action, expected] of [[0, "UPSTREAM_ERROR"], [1, "UPSTREAM_UNAUTHORIZED"], [2, "MAINTENANCE"], [3, "GEOIP_BLOCKING"], [4, "UPSTREAM_ERROR"]] as const) assert.throws(() => parseMangaPlusIndex(nested(2, uint(1, action)), "en"), code(expected));
  assert.throws(() => parseMangaPlusIndex(nested(2, new Uint8Array()), "en"), code("UPSTREAM_ERROR"));
  for (const bytes of [new Uint8Array(), new Uint8Array([128]), new Uint8Array([18, 5, 8, 3]), new Uint8Array([0]), nested(1, new Uint8Array()), concat(controlledCatalog(controlledTitle(100, "English")), nested(2, uint(1, 3))), controlledCatalog(concat(uint(1, 100), nested(2, new Uint8Array([255])))), controlledCatalog(concat(uint(1, 100), uint(1, 200), string(2, "repeated singular")))]) assert.throws(() => parseMangaPlusIndex(bytes, "en"), code("PARSE_FAILED"));
  const extended = concat(controlledCatalog(controlledTitle(100, "ONE PIECE")), uint(100, 1), concat(varint(101 * 8 + 1), new Uint8Array(8)), concat(varint(102 * 8 + 5), new Uint8Array(4)));
  assert.equal(parseMangaPlusIndex(extended, "en")[0].title, "ONE PIECE");
});
