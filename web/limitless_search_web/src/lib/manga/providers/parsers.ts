import { mangaError, MangaRequestError } from "../errors";
import type {
  ChapterCatalog,
  ChapterIdentity,
  ItemIdentity,
  MangaItem,
  PageRequest,
  Pagination,
  ProviderId,
  SearchPage,
  SearchRequest,
} from "../types";
import {
  ancestor,
  attr,
  children,
  document,
  findAll,
  first,
  hasClass,
  parent,
  rawText,
  tag,
  text,
  type Node,
} from "./html";
import {
  chapterKind,
  identityUrl,
  normalizeImages,
  safeUrl,
  sourceOrigin,
  sourcePath,
} from "./normalize";

const links = (n: Node): Node[] =>
  findAll(n, (x) => tag(x) === "a" && !!attr(x, "href"));
const meta = (root: Node, name: string): string =>
  attr(
    first(
      root,
      (n) =>
        tag(n) === "meta" &&
        (attr(n, "name") === name || attr(n, "property") === name),
    ) ?? root,
    "content",
  );
const image = (n: Node, base: string): string | undefined => {
  const img = first(n, (x) => tag(x) === "img");
  if (img)
    return safeUrl(
      attr(img, "data-original") || attr(img, "data-src") || attr(img, "src"),
      base,
    );
  const style = attr(
    first(n, (x) => /background-image/i.test(attr(x, "style"))) ?? n,
    "style",
  );
  return safeUrl(style.match(/url\(['"]?([^'")]+)['"]?\)/i)?.[1] ?? "", base);
};
function itemFromCard(id: ProviderId, card: Node): MangaItem | undefined {
  const candidates = links(card).filter((a) =>
    sourcePath(attr(a, "href"), id, "item"),
  );
  const a =
    candidates.find(
      (a) =>
        ["h2", "h3", "dt"].includes(tag(parent(a) ?? a)) ||
        hasClass(parent(a) ?? a, "title"),
    ) ?? candidates[0];
  if (!a) return;
  const itemId = sourcePath(attr(a, "href"), id, "item")!;
  const title =
    attr(a, "title") ||
    text(a) ||
    attr(first(a, (n) => tag(n) === "img") ?? a, "alt");
  if (!title) throw new MangaRequestError(id, "search", "PARSE_FAILED");
  const latest = links(card).find((a) =>
    sourcePath(attr(a, "href"), id, "chapter"),
  );
  return {
    providerId: id,
    itemId,
    title,
    sourceUrl: sourceOrigin(id) + itemId,
    coverUrl: image(card, sourceOrigin(id)),
    ...(latest
      ? {
          latestChapterTitle: text(latest),
          latestChapterUrl:
            sourceOrigin(id) + sourcePath(attr(latest, "href"), id, "chapter"),
        }
      : {}),
  };
}
function pagination(
  id: ProviderId,
  root: Node,
  request: SearchRequest,
  totalItems?: number,
): Pagination {
  const current = request.pagination;
  if (current.kind !== "page")
    throw new MangaRequestError(id, "search", "INVALID_REQUEST");
  const pager = first(
    root,
    (n) =>
      hasClass(n, "pager") ||
      hasClass(n, "page-pagination") ||
      hasClass(n, "page-content") ||
      attr(n, "id") === "AspNetPager1" ||
      /pagination|pager/i.test(attr(n, "id")),
  );
  let next: PageRequest | null = null;
  for (const a of pager ? links(pager) : []) {
    const url = safeUrl(attr(a, "href"), sourceOrigin(id));
    if (!url || new URL(url).origin !== sourceOrigin(id)) continue;
    const u = new URL(url),
      page =
        id === "manhuagui"
          ? Number(u.pathname.match(/_p(\d+)\.html$/)?.[1])
          : id === "rumanhua"
            ? Number(u.pathname.match(/^\/search\/(.+)\/(\d+)\/?$/)?.[2])
          : Number(u.searchParams.get("page"));
    const sameQuery =
      id === "manhuagui"
        ? decodeURIComponent(u.pathname).replace(/_p\d+\.html$/, ".html") ===
            `/s/${request.keyword.trim()}.html` && !u.search
        : id === "rumanhua"
          ? decodeURIComponent(u.pathname.match(/^\/search\/(.+)\/(\d+)\/?$/)?.[1] ?? "") === request.keyword.trim() && !u.search && !u.hash
          : u.pathname === "/search" &&
          u.searchParams.get("title") ===
            request.keyword.trim() &&
          (id !== "dm5" || u.searchParams.get("language") === "1");
    if (sameQuery && page === current.page + 1)
      next = { kind: "cursor", cursor: url };
  }
  return {
    current,
    next,
    hasMore: next ? true : pager ? false : "unknown",
    ...(totalItems !== undefined ? { totalItems } : {}),
  };
}
export function parseSearch(
  id: ProviderId,
  body: string,
  request: SearchRequest,
): SearchPage {
  const root = document(body, id, "search");
  const main =
    first(
      root,
      (n) =>
        hasClass(n, "mainSearch") ||
        (id === "tuku" && attr(n, "id") === "search"),
    ) ?? root;
  // Only the search summary can declare an empty result. A synopsis, login
  // notice, or recommendation elsewhere on the page cannot erase results.
  const summaryNode = first(main, (n) =>
    id === "tuku"
      ? hasClass(n, "search-tip-text")
      : id === "dm5"
        ? tag(n) === "h1" && /搜索结果/.test(text(n))
        : id === "dumanwu"
          ? hasClass(n, "item-title")
          : id === "rumanhua" || id === "manben"
            ? tag(n) === "span" && hasClass(n, "fr") && /共找到/.test(text(n))
            : false,
  );
  const summary = summaryNode
    ? text(summaryNode)
    : children(main)
        .filter((n) => n.nodeName === "#text")
        .map(rawText)
        .join(" ");
  const declaredCount =
    summary.match(/共(?:找到|有)?\s*(\d+)\s*(?:条|部|个)/)?.[1] ??
    summary.match(/相关\s*(\d+)\s*条结果/)?.[1] ??
    summary.match(/搜索结果\s*[（(]\s*(\d+)\s*[）)]/)?.[1];
  const totalItems =
    declaredCount === undefined ? undefined : Number(declaredCount);
  const empty = totalItems === 0;
  let cards: Node[];
  if (id === "tuku")
    cards = findAll(main, (n) => hasClass(n, "swiper-card-item"));
  else if (id === "dm5")
    cards = findAll(
      main,
      (n) => hasClass(n, "mh-item") || hasClass(n, "banner_detail_form"),
    );
  else if (id === "manhuagui")
    cards = findAll(
      first(main, (n) => hasClass(n, "book-result")) ?? main,
      (n) => tag(n) === "li" && !!first(n, (x) => hasClass(x, "book-detail")),
    );
  else if (id === "dumanwu")
    cards = findAll(
      main,
      (n) =>
        hasClass(n, "itemnar") &&
        !!ancestor(n, (p) => hasClass(p, "item-data")),
    );
  else {
    const list = first(
      main,
      (n) => hasClass(n, "bookList_2") || hasClass(n, "bookList_1"),
    );
    cards = list ? children(list).filter((n) => !!tag(n)) : [];
  }
  const items = empty
    ? []
    : [
        ...new Map(
          cards
            .map((card) => itemFromCard(id, card))
            .filter((i): i is MangaItem => !!i)
            .map((i) => [i.itemId, i]),
        ).values(),
      ];
  if (!items.length && !empty)
    throw new MangaRequestError(id, "search", "PARSE_FAILED");
  const paging = pagination(id, main, request, totalItems);
  const warnings =
    id === "manben" &&
    items.length &&
    !items.some((i) =>
      i.title
        .normalize("NFKC")
        .toLocaleLowerCase()
        .includes(request.keyword.normalize("NFKC").toLocaleLowerCase()),
    )
      ? [mangaError(id, "search", "SEARCH_MATCH_UNVERIFIED")]
      : undefined;
  return {
    providerId: id,
    items,
    pagination: empty
      ? { ...paging, next: null, hasMore: false, totalItems: 0 }
      : paging,
    match: "source_search",
    warnings,
  };
}
export function parseHtmlSuggestions(
  id: "tuku" | "dm5",
  body: string,
  request: SearchRequest,
): SearchPage {
  const root = document(body, id, "search");
  const items = [
    ...new Map(
      links(root)
        .map((a) =>
          itemFromCard(
            id,
            ancestor(a, (n) => tag(n) === "li") ?? parent(a) ?? a,
          ),
        )
        .filter((i): i is MangaItem => !!i)
        .map((i) => [i.itemId, i]),
    ).values(),
  ];
  if (!items.length && body.trim())
    throw new MangaRequestError(id, "search", "PARSE_FAILED");
  return {
    providerId: id,
    items,
    pagination: { current: request.pagination, next: null, hasMore: false },
    match: "suggestion",
  };
}
export function parseDetail(
  id: ProviderId,
  body: string,
  item: ItemIdentity,
): MangaItem {
  const sourceUrl = identityUrl(item, id, "detail"),
    root = document(body, id, "detail");
  const banner = first(root, (n) =>
    id === "tuku"
      ? hasClass(n, "manga-info-card")
      : id === "dm5"
        ? hasClass(n, "banner_detail")
        : id === "manhuagui"
          ? hasClass(n, "book-cont")
          : hasClass(n, "comicInfo"),
  );
  if (!banner) throw new MangaRequestError(id, "detail", "PARSE_FAILED");
  const heading =
    first(banner, (n) => tag(n) === "h1") ??
    first(banner, (n) => hasClass(n, "title"));
  const title = heading
    ? children(heading)
        .map((n) => (tag(n) === "span" ? "" : text(n)))
        .join(" ")
        .trim()
    : "";
  if (!title) throw new MangaRequestError(id, "detail", "PARSE_FAILED");
  const content =
    first(
      banner,
      (n) =>
        hasClass(n, "content") ||
        hasClass(n, "intro") ||
        attr(n, "id") === "intro-all",
    ) ?? first(root, (n) => hasClass(n, "book-intro"));
  const label = text(banner),
    author = label
      .match(
        /作\s*者[：:]\s*(.*?)(?:阅读|收藏|状态|状\s*态|漫画|题材|类\s*别)/,
      )?.[1]
      ?.trim();
  const authors = links(banner)
    .filter((a) => /\/author\/|author=|f=2/.test(attr(a, "href")))
    .map(text);
  return {
    ...item,
    title,
    sourceUrl,
    coverUrl:
      image(banner, sourceUrl) ?? safeUrl(meta(root, "og:image"), sourceUrl),
    summary: text(content) || meta(root, "description"),
    authors: authors.length ? authors : author ? [author] : [],
    publication: /已完结|已完結|状态：完结/.test(label)
      ? "completed"
      : /连载|連載/.test(label)
        ? "ongoing"
        : "unknown",
  };
}
export function parseCatalog(
  id: ProviderId,
  body: string,
  item: ItemIdentity,
  page: PageRequest,
): ChapterCatalog {
  identityUrl(item, id, "catalog");
  if (page.kind !== "page" || page.page !== 1 || page.pageSize !== undefined)
    throw new MangaRequestError(id, "catalog", "UNAVAILABLE");
  const root = document(body, id, "catalog");
  const containers = findAll(root, (n) =>
    id === "tuku"
      ? hasClass(n, "manga-chapter-wrap")
      : id === "dm5"
        ? /detail-list-select-\d/.test(attr(n, "id")) && tag(n) === "ul"
        : id === "manhuagui"
          ? hasClass(n, "chapter-list")
          : attr(n, "id") === "chapterlistload" ||
            hasClass(n, "chapterlistload"),
  );
  const scopes =
    id === "manben"
      ? containers.flatMap((n) =>
          children(n).filter((c) => hasClass(c, "list")),
        )
      : containers;
  if (!scopes.length)
    throw new MangaRequestError(id, "catalog", "PARSE_FAILED");
  let order = 0;
  const seen = new Set<string>();
  const sections = scopes
    .map((scope, group) => {
      const sourceSection = attr(scope, "id") || `section-${group}`;
      const siblings = parent(scope)
        ? children(parent(scope)!)
            .slice(0, children(parent(scope)!).indexOf(scope))
            .filter((n) => tag(n) && tag(n) !== "script")
        : [];
      const previous = siblings.at(-1);
      const manbenPanel = ancestor(
        scope,
        (n) => attr(n, "id") === "chapterList",
      );
      const manbenTab = manbenPanel
        ? links(manbenPanel).find((a) =>
            new RegExp(`charpterClick\\(\\s*${group}\\s*\\)`).test(
              attr(a, "onclick"),
            ),
          )
        : undefined;
      const label =
        id === "manhuagui"
          ? text(siblings.filter((n) => tag(n) === "h4").at(-1))
          : id === "tuku" && previous
            ? text(
                first(
                  previous,
                  (n) =>
                    tag(n) === "p" &&
                    /^(?:连载|連載|卷|正篇|番外)$/.test(text(n)),
                ),
              )
            : id === "manben"
              ? text(manbenTab).replace(/\s*[（(]\s*\d+\s*[）)]/g, "")
              : text(previous);
      const sectionTitle =
        id === "dm5"
          ? ({
              "detail-list-select-1": "连载",
              "detail-list-select-2": "卷",
              "detail-list-select-3": "番外",
            }[sourceSection] ?? sourceSection)
          : label.slice(0, 100);
      const sectionId = `${sourceSection}:${group}`;
      const chapters = links(scope).flatMap((a) => {
        const chapterId = sourcePath(attr(a, "href"), id, "chapter");
        if (!chapterId) {
          // Do not silently drop a chapter whose route no longer matches the protocol.
          if (/^(?:第\s*\d|\d+\s*[话話回卷]|番外|特典)/.test(text(a)))
            throw new MangaRequestError(id, "catalog", "PARSE_FAILED");
          return [];
        }
        if (seen.has(chapterId)) return [];
        if (
          (id === "manhuagui" || id === "dumanwu") &&
          !chapterId.startsWith(item.itemId)
        )
          throw new MangaRequestError(id, "catalog", "PARSE_FAILED");
        seen.add(chapterId);
        const titleNode = first(
          a,
          (n) => hasClass(n, "title") || hasClass(n, "title-text"),
        );
        const title = (attr(a, "title") || text(titleNode ?? a))
          .replace(/\s*[（(]?\d+\s*p[）)]?\s*$/i, "")
          .trim();
        if (!title) throw new MangaRequestError(id, "catalog", "PARSE_FAILED");
        const kind = chapterKind(title, sectionTitle);
        const count = text(a).match(/\b(\d+)\s*p\b/i)?.[1];
        return [
          {
            ...item,
            chapterId,
            sourceUrl: sourceOrigin(id) + chapterId,
            title,
            sourceOrder: order++,
            sectionId,
            kind,
            number: title.match(/第?\s*(\d+(?:\.\d+)?)/)?.[1],
            ...(count ? { expectedPages: Number(count) } : {}),
            access: /付费|付費|vip|收费/i.test(text(a) + attr(a, "class"))
              ? ("paid" as const)
              : ("unknown" as const),
          },
        ];
      });
      return {
        sectionId,
        title: sectionTitle || "章节",
        kind: chapterKind("", sectionTitle),
        chapters,
      };
    })
    .filter((s) => s.chapters.length);
  if (!order && !scopes.some(scope => /暂无章节|暫無章節|暂未更新|暫未更新|没有章节|沒有章節/.test(text(scope))))
    throw new MangaRequestError(id, "catalog", "PARSE_FAILED");
  // Hidden links are included. Network-only "more" is never treated as a full catalog.
  const loadMore =
    id === "dumanwu" &&
    (!!first(root, (n) => hasClass(n, "chaplist-more")) ||
      /get_chapter|load_more|chapter_more|ajax_chapter/i.test(body));
  return {
    ...item,
    sections,
    pagination: {
      current: page,
      next: null,
      hasMore: loadMore ? "unknown" : false,
    },
    completeness: loadMore ? "partial" : "complete",
  };
}
export function parseDomImages(
  id: "tuku" | "dm5" | "dumanwu" | "rumanhua",
  body: string,
  chapter: ChapterIdentity,
  expectedPages?: number,
) {
  const root = document(body, id, "chapterImages");
  const scope =
    first(root, (n) =>
      id === "dm5"
        ? attr(n, "id") === "barChapter"
        : id === "tuku"
          ? hasClass(n, "manga-page") || hasClass(n, "manga-read")
          : attr(n, "id") === "images",
    ) ?? root;
  const nodes = findAll(
    scope,
    (n) =>
      tag(n) === "img" &&
      (id === "tuku"
        ? !!attr(n, "data-original")
        : id === "dm5"
          ? hasClass(n, "load-src") && !!attr(n, "data-src")
          : hasClass(n, "lazy-read") && !!attr(n, "data-src")),
  );
  const scripts = findAll(root, (n) => tag(n) === "script")
    .map(rawText)
    .join("\n");
  const declared =
    id === "dm5"
      ? scripts.match(/\bDM5_IMAGE_COUNT\s*=\s*(\d+)/)?.[1]
      : undefined;
  if (
    id === "dm5" &&
    scripts.match(/\bDM5_CID\s*=\s*(\d+)/)?.[1] !==
      chapter.chapterId.match(/\d+/)?.[0]
  )
    throw new MangaRequestError(id, "chapterImages", "PARSE_FAILED");
  if (
    declared &&
    expectedPages !== undefined &&
    Number(declared) !== expectedPages
  )
    throw new MangaRequestError(id, "chapterImages", "PARSE_FAILED");
  return normalizeImages(
    chapter,
    nodes.map((n, index) => ({
      url: attr(n, id === "tuku" ? "data-original" : "data-src"),
      index,
    })),
    declared ? Number(declared) : expectedPages,
  );
}
