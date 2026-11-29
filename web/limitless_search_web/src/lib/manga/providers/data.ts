import { decompressFromBase64 } from "lz-string";
import { MangaRequestError } from "../errors";
import type {
  ChapterCatalog,
  ChapterIdentity,
  ProviderId,
  SearchPage,
  SearchRequest,
} from "../types";
import { attr, document, findAll, first, hasClass, rawText, tag } from "./html";
import {
  chapterKind,
  normalizeImages,
  safeUrl,
  sourceOrigin,
  sourcePath,
} from "./normalize";

/** Only quoted string literals; never eval, Function, or a JavaScript interpreter. */
export function stringLiteral(input: string): string {
  const quote = input[0];
  if (!['"', "'"].includes(quote) || input.at(-1) !== quote)
    throw new Error("Invalid literal");
  let result = "";
  for (let i = 1; i < input.length - 1; i++) {
    let c = input[i];
    if (c === "\\") {
      c = input[++i];
      if (c === "x" || c === "u") {
        const length = c === "x" ? 2 : 4,
          hex = input.slice(i + 1, i + 1 + length);
        if (!new RegExp(`^[a-f\\d]{${length}}$`, "i").test(hex))
          throw new Error("Invalid escape");
        result += String.fromCharCode(parseInt(hex, 16));
        i += length;
      } else if (["\\", '"', "'", "/"].includes(c)) result += c;
      else if (Object.hasOwn({ n: 1, r: 1, t: 1, b: 1, f: 1 }, c))
        result += (
          { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" } as Record<
            string,
            string
          >
        )[c];
      else throw new Error("Unsupported escape");
    } else {
      if (c === quote || /[\n\r]/.test(c)) throw new Error("Invalid string");
      result += c;
    }
  }
  return result;
}
const literalPattern = "(?:'(?:[^'\\\\]|\\\\.)*'|\"(?:[^\"\\\\]|\\\\.)*\")";
/** Decode the known P.A.C.K.E.R data envelope by token substitution only. */
export function unpackData(script: string): string {
  if (script.length > 100_000) throw new Error("Packed data budget");
  const pattern = new RegExp(
    `\\}\\((${literalPattern}),\\s*(\\d+),\\s*(\\d+),\\s*(${literalPattern})(?:\\[(?:${literalPattern})\\]|\\.(split|splic))\\((${literalPattern})\\),\\s*0,\\s*\\{\\}\\)`,
    "s",
  );
  const m = script.match(pattern);
  if (!m) throw new Error("Unknown packer");
  let payload = stringLiteral(m[1]);
  const radix = Number(m[2]),
    count = Number(m[3]);
  const compressed = /splic|\\x73\\x70\\x6c\\x69\\x63/.test(m[0]);
  const dictionary = stringLiteral(m[4]);
  if (
    radix < 2 ||
    radix > 62 ||
    count > 5000 ||
    dictionary.length > (compressed ? 2048 : 65_536)
  )
    throw new Error("Dictionary budget");
  const decoded = compressed ? decompressFromBase64(dictionary) : dictionary;
  if (!decoded || decoded.length > 65_536 || stringLiteral(m[6]) !== "|")
    throw new Error("Invalid dictionary");
  const words = decoded.split("|");
  const token = (n: number): string =>
    (n >= radix ? token(Math.floor(n / radix)) : "") +
    (n % radix > 35
      ? String.fromCharCode((n % radix) + 29)
      : (n % radix).toString(36));
  for (let i = count - 1; i >= 0; i--)
    if (words[i]) {
      payload = payload.replace(
        new RegExp(`\\b${token(i)}\\b`, "g"),
        () => words[i],
      );
      if (payload.length > 300_000) throw new Error("Payload budget");
    }
  return payload;
}
export function parseManbenSuggestions(
  body: string,
  request: SearchRequest,
): SearchPage {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new MangaRequestError("manben", "search", "PARSE_FAILED");
  }
  if (!Array.isArray(data) || data.length > 5000)
    throw new MangaRequestError("manben", "search", "PARSE_FAILED");
  const keyword = request.keyword.normalize("NFKC").toLocaleLowerCase();
  const items = data
    .map((value) => {
      if (
        !value ||
        typeof value !== "object" ||
        typeof value.Title !== "string" ||
        typeof value.Url !== "string" ||
        !["string", "number"].includes(typeof value.ID)
      )
        throw new MangaRequestError("manben", "search", "PARSE_FAILED");
      const route = /^mh-[\w-]+$/.test(value.Url)
        ? `/${value.Url}/`
        : value.Url;
      const itemId = sourcePath(route, "manben", "item"),
        latest =
          typeof value.LastPartUrl === "string"
            ? sourcePath(value.LastPartUrl, "manben", "chapter")
            : undefined;
      if (!itemId || !value.Title.trim())
        throw new MangaRequestError("manben", "search", "PARSE_FAILED");
      return {
        providerId: "manben" as const,
        itemId,
        sourceId: String(value.ID),
        title: value.Title,
        sourceUrl: sourceOrigin("manben") + itemId,
        latestChapterTitle:
          typeof value.LastPartName === "string"
            ? value.LastPartName
            : undefined,
        latestChapterUrl: latest ? sourceOrigin("manben") + latest : undefined,
      };
    })
    .filter((i) =>
      i.title.normalize("NFKC").toLocaleLowerCase().includes(keyword),
    );
  return {
    providerId: "manben",
    items: [...new Map(items.map((i) => [i.itemId, i])).values()],
    pagination: { current: request.pagination, next: null, hasMore: false },
    match: "suggestion",
  };
}
export interface ManbenImageBatch {
  pages: { url: string; index: number }[];
  lastPage: number;
  isEnd: boolean;
}
/** Current long-page reader declares its full array in a packed data assignment. */
export function parseManbenInlineImages(body: string, chapter: ChapterIdentity) {
  const root = document(body, "manben", "chapterImages");
  const scripts = findAll(root, (n) => tag(n) === "script").map(rawText);
  const source = scripts.join("\n");
  // Absence selects the separately verified older batch protocol, never a network fallback.
  if (!/\b_tpimagearr\s*=/.test(source)) return;
  try {
    const chapterId = Number(chapter.chapterId.match(/^\/m(\d+)\/$/)?.[1]);
    const declaredId = Number(source.match(/\bCHAPTER_ID\s*=\s*(\d+)\s*;/)?.[1]);
    const comicId = Number(source.match(/\bCOMIC_MID\s*=\s*(\d+)\s*;/)?.[1]);
    if (!chapterId || chapterId !== declaredId || !comicId)
      throw new Error("Wrong chapter");
    const dimensions = JSON.parse(source.match(/\b_tpimagearr\s*=\s*(\[[^]*?\])\s*;/)?.[1] ?? "null");
    if (!Array.isArray(dimensions) || !dimensions.length || dimensions.length > 5000 ||
        dimensions.some((d) => !d || !Number.isSafeInteger(d.w) || !Number.isSafeInteger(d.h) || d.w < 1 || d.h < 1))
      throw new Error("Invalid page dimensions");
    const arrays = scripts.filter((s) => s.includes("function(p,a,c,k,e,d)"))
      .map(unpackData).filter((s) => /^\s*var\s+newImgs\s*=/.test(s));
    if (arrays.length !== 1) throw new Error("Missing full page array");
    const literal = arrays[0].match(/^\s*var\s+newImgs\s*=\s*\[([^]*)\]\s*;?\s*$/)?.[1];
    if (literal === undefined) throw new Error("Unknown data wrapper");
    const entries = [...literal.matchAll(new RegExp(literalPattern, "g"))];
    // Every character must belong to a quoted literal or its comma separator.
    let offset = 0;
    entries.forEach((m, i) => {
      if (literal.slice(offset, m.index).trim() !== (i ? "," : "")) throw new Error("Invalid array");
      offset = m.index! + m[0].length;
    });
    if (literal.slice(offset).trim() || entries.length !== dimensions.length)
      throw new Error("Incomplete page array");
    const pages = entries.map((entry, index) => {
      const url = safeUrl(stringLiteral(entry[0]), sourceOrigin("manben"));
      const parsed = url ? new URL(url) : undefined;
      if (!parsed || !/^manhua[\w-]+\.cdndm5\.com$/.test(parsed.hostname) ||
          parsed.searchParams.get("cid") !== String(chapterId) ||
          parsed.pathname.split("/")[2] !== String(comicId))
        throw new Error("Wrong image identity");
      return { url: parsed.href, index };
    });
    const result = normalizeImages(chapter, pages, dimensions.length);
    return { ...result, images: result.images.map((image, i) => ({ ...image, width: dimensions[i].w, height: dimensions[i].h })) };
  } catch {
    throw new MangaRequestError("manben", "chapterImages", "PARSE_FAILED");
  }
}
export function parseManbenImageBatch(
  body: string,
  chapter: ChapterIdentity,
): ManbenImageBatch {
  try {
    const match = body.match(
      /^\s*var\s+chapterimage\s*=\s*(\{[^]*\})\s*;?\s*$/,
    );
    if (!match) throw new Error("Not a data assignment");
    const data = JSON.parse(match[1]);
    if (
      !Number.isSafeInteger(data.PageIndex) ||
      data.PageIndex < 1 ||
      data.PageIndex > 5000 ||
      !Array.isArray(data.Images) ||
      data.Images.length < 1 ||
      data.Images.length > 2 ||
      typeof data.ImagePix !== "string" ||
      typeof data.IsEnd !== "boolean"
    )
      throw new Error("Invalid batch");
    const prefix = safeUrl(data.ImagePix, sourceOrigin("manben"));
    if (!prefix) throw new Error("Invalid prefix");
    const pages = data.Images.map((file: unknown, i: number) => {
      if (
        typeof file !== "string" ||
        !file.startsWith("/") ||
        file.startsWith("//")
      )
        throw new Error("Invalid file");
      const url = safeUrl(prefix.replace(/\/$/, "") + file, prefix);
      if (
        !url ||
        new URL(url).searchParams.get("cid") !==
          chapter.chapterId.match(/\d+/)?.[0]
      )
        throw new Error("Wrong chapter");
      return { url, index: data.PageIndex - data.Images.length + i };
    });
    if (pages.some((p: { index: number }) => p.index < 0))
      throw new Error("Invalid indices");
    return { pages, lastPage: data.PageIndex, isEnd: data.IsEnd };
  } catch {
    throw new MangaRequestError("manben", "chapterImages", "PARSE_FAILED");
  }
}
export function parseManhuaguiImages(
  body: string,
  chapter: ChapterIdentity,
  config: string,
) {
  try {
    const root = document(body, "manhuagui", "chapterImages");
    const script = findAll(root, (n) => tag(n) === "script")
      .map(rawText)
      .find((s) => s.includes("function(p,a,c,k,e,d)"));
    if (!script) throw new Error("Missing data");
    const unpacked = unpackData(script),
      m = unpacked.match(/^\s*SMH\.imgData\((\{[^]*\})\)\.preInit\(\);?\s*$/);
    if (!m) throw new Error("Unknown data wrapper");
    const data = JSON.parse(m[1]);
    if (
      !Array.isArray(data.files) ||
      data.files.length !== data.len ||
      data.bid !== Number(chapter.itemId.match(/\d+/)?.[0]) ||
      data.cid !== Number(chapter.chapterId.match(/(\d+)\.html$/)?.[1]) ||
      typeof data.path !== "string" ||
      !/^\/[^?#\\\x00-\x20]+\/$/.test(data.path) ||
      data.path.split("/").some((s: string) => s === ".." || s === ".") ||
      !data.sl ||
      typeof data.sl !== "object"
    )
      throw new Error("Wrong chapter data");
    if (data.block_cc)
      throw new MangaRequestError("manhuagui", "chapterImages", "UNAVAILABLE");
    // Only host names declared by the site's public config, no mirror/failure substitution.
    const host = config.match(/hosts:\[\{h:"([a-z\d]+)"/)?.[1];
    if (!host) throw new Error("Missing host config");
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(data.sl)) {
      if (
        !/^[a-z\d_]+$/i.test(key) ||
        !["number", "string"].includes(typeof value)
      )
        throw new Error("Invalid signature");
      query.set(key, String(value));
    }
    return normalizeImages(
      chapter,
      data.files.map((file: unknown, index: number) => {
        if (
          typeof file !== "string" ||
          !/^[\w%.\/-]+$/.test(file) ||
          file.includes("..") ||
          file.startsWith("/")
        )
          throw new Error("Invalid file");
        return {
          url: `https://${host}.hamreus.com${data.path}${file}?${query}`,
          index,
        };
      }),
      data.len,
    );
  } catch (error) {
    if (error instanceof MangaRequestError) throw error;
    throw new MangaRequestError("manhuagui", "chapterImages", "PARSE_FAILED");
  }
}
/** Current www.rumanhua.org pic.js: first 16 ciphertext bytes are the IV. */
export async function parseRumanhuaImages(
  body: string,
  chapter: ChapterIdentity,
) {
  try {
    const root = document(body, "rumanhua", "chapterImages");
    const scripts = findAll(root, (n) => tag(n) === "script")
      .map(rawText)
      .join("\n");
    const value = scripts.match(
      new RegExp(`\\bparams\\s*=\\s*(${literalPattern})`),
    )?.[1];
    if (!value) throw new Error("Missing params");
    const encoded = stringLiteral(value);
    if (!/^[a-z\d+/=]+$/i.test(encoded) || encoded.length > 100_000)
      throw new Error("Invalid ciphertext");
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode("9S8$vJnU2ANeSRoF"),
      { name: "AES-CBC" },
      false,
      ["decrypt"],
    );
    const decoded = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv: bytes.slice(0, 16) },
      key,
      bytes.slice(16),
    );
    const data = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(decoded),
    );
    if (
      data.host !== new URL(sourceOrigin("rumanhua")).host ||
      String(data.comic_id) !== chapter.itemId.match(/\d+/)?.[0] ||
      !Array.isArray(data.images)
    )
      throw new Error("Wrong host or item");
    if (
      String(data.source_id) === "12" &&
      data.images.some(
        (u: unknown) => typeof u !== "string" || !/^https:\/\//.test(u),
      )
    )
      throw new MangaRequestError("rumanhua", "chapterImages", "UNAVAILABLE");
    return normalizeImages(
      chapter,
      data.images.map((url: unknown, index: number) => {
        if (typeof url !== "string") throw new Error("Invalid image");
        return { url, index };
      }),
      data.images.length,
    );
  } catch (error) {
    if (error instanceof MangaRequestError) throw error;
    throw new MangaRequestError("rumanhua", "chapterImages", "PARSE_FAILED");
  }
}
export function parseSuggestionArray(
  id: ProviderId,
  body: string,
  request: SearchRequest,
): SearchPage {
  let values: unknown;
  try {
    values = JSON.parse(body);
  } catch {
    throw new MangaRequestError(id, "search", "PARSE_FAILED");
  }
  if (!Array.isArray(values) || values.length > 5000)
    throw new MangaRequestError(id, "search", "PARSE_FAILED");
  if (id !== "manhuagui")
    throw new MangaRequestError(id, "search", "UNAVAILABLE");
  // The source's suggest renderer consumes t/u/s/a, independently of full search.
  // This is parsed as JSON data; its HTML highlighting code is never executed.
  const items = values.map((value) => {
    if (
      !value ||
      typeof value !== "object" ||
      typeof value.t !== "string" ||
      !value.t.trim() ||
      typeof value.u !== "string" ||
      typeof value.a !== "string" ||
      !["string", "number"].includes(typeof value.s)
    )
      throw new MangaRequestError(id, "search", "PARSE_FAILED");
    const itemId = sourcePath(value.u, id, "item");
    if (!itemId) throw new MangaRequestError(id, "search", "PARSE_FAILED");
    const publication =
      String(value.s) === "1"
        ? ("completed" as const)
        : String(value.s) === "0"
          ? ("ongoing" as const)
          : ("unknown" as const);
    return {
      providerId: id,
      itemId,
      title: value.t,
      sourceUrl: sourceOrigin(id) + itemId,
      sourceId: itemId.match(/\d+/)![0],
      authors: value.a.trim() ? [value.a] : [],
      publication,
    };
  });
  return {
    providerId: id,
    items: [...new Map(items.map((item) => [item.itemId, item])).values()],
    pagination: { current: request.pagination, next: null, hasMore: false },
    match: "suggestion",
  };
}

/** Contract read from www.dumanwu.com/static/js/all.js; actual response not yet observed. */
export function parseDumanwuMoreChapters(
  body: string,
  catalog: ChapterCatalog,
): ChapterCatalog {
  try {
    const data = JSON.parse(body);
    if (String(data.code) !== "200")
      throw new MangaRequestError(
        "dumanwu",
        "catalog",
        /繁忙|频繁/.test(String(data.msg)) ? "RATE_LIMITED" : "HTTP_ERROR",
      );
    if (!Array.isArray(data.data) || data.data.length > 5000)
      throw new Error("Invalid more chapters");
    const all = catalog.sections.flatMap((s) => s.chapters),
      seen = new Set(all.map((c) => c.chapterId));
    const sectionId = "loaded-more";
    let order = all.length;
    const chapters = data.data.flatMap(
      (c: { chapterid: unknown; chaptername: unknown }) => {
        if (
          !c ||
          !/^[A-Za-z0-9]{1,32}$/.test(String(c.chapterid)) ||
          typeof c.chaptername !== "string" ||
          !c.chaptername.trim()
        )
          throw new Error("Invalid chapter");
        const chapterId = catalog.itemId + String(c.chapterid) + ".html";
        if (!sourcePath(chapterId, "dumanwu", "chapter"))
          throw new Error("Invalid route");
        if (seen.has(chapterId)) return [];
        seen.add(chapterId);
        return [
          {
            providerId: "dumanwu" as const,
            itemId: catalog.itemId,
            chapterId,
            title: c.chaptername,
            sourceOrder: order++,
            sectionId,
            sourceUrl: sourceOrigin("dumanwu") + chapterId,
            kind: chapterKind(c.chaptername),
            access: "unknown" as const,
          },
        ];
      },
    );
    return {
      ...catalog,
      sections: [
        ...catalog.sections,
        ...(chapters.length
          ? [
              {
                sectionId,
                title: "更多章节",
                kind: "unknown" as const,
                chapters,
              },
            ]
          : []),
      ],
      completeness: "complete",
      pagination: { ...catalog.pagination, next: null, hasMore: false },
    };
  } catch (error) {
    if (error instanceof MangaRequestError) throw error;
    throw new MangaRequestError("dumanwu", "catalog", "PARSE_FAILED");
  }
}
/** Known all2.js double-base64/XOR format, verified against current fixed-origin chapter samples. */
export function parseDumanwuImages(body: string, chapter: ChapterIdentity) {
  try {
    const root = document(body, "dumanwu", "chapterImages"),
      container = first(root, (n) => hasClass(n, "readerContainer"));
    if (!container) throw new Error("Missing reader data");
    const index = Number(attr(container, "data-id")),
      keys = [
        "smkhy258",
        "smkd95fv",
        "md496952",
        "cdcsdwq",
        "vbfsa256",
        "cawf151c",
        "cd56cvda",
        "8kihnt9",
        "dso15tlo",
        "5ko6plhy",
      ];
    if (!Number.isInteger(index) || !keys[index])
      throw new MangaRequestError("dumanwu", "chapterImages", "UNAVAILABLE");
    const script = findAll(root, (n) => tag(n) === "script")
      .map(rawText)
      .find((s) => s.includes("function(p,a,c,k,e,d)"));
    if (!script) throw new Error("Missing packed data");
    const unpacked = unpackData(script),
      m = unpacked.match(
        new RegExp(
          `^\\s*var\\s+__c0rst96\\s*=\\s*(${literalPattern})\\s*;?\\s*$`,
        ),
      );
    if (!m) throw new Error("Unknown reader wrapper");
    const encoded = stringLiteral(m[1]);
    if (encoded.length > 100_000) throw new Error("Data budget");
    const binary = atob(encoded),
      key = keys[index];
    const decoded = atob(
      Array.from(binary, (c, i) =>
        String.fromCharCode(c.charCodeAt(0) ^ key.charCodeAt(i % key.length)),
      ).join(""),
    );
    const data = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(decoded, (c) => c.charCodeAt(0)),
      ),
    );
    if (!Array.isArray(data)) throw new Error("Invalid image array");
    return normalizeImages(
      chapter,
      data.map((url: unknown, index: number) => {
        if (typeof url !== "string") throw new Error("Invalid image");
        return { url, index };
      }),
      data.length,
    );
  } catch (error) {
    if (error instanceof MangaRequestError) throw error;
    throw new MangaRequestError("dumanwu", "chapterImages", "PARSE_FAILED");
  }
}
