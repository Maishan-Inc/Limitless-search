import { CloudflareChallengeError } from "../../src/lib/site-api";
import { loadMangaConfig } from "../../src/lib/manga/browser-api";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { MANGA_NODE_PROTOCOL } from "../../src/lib/manga/node-protocol";
import { createMangaNodeTransport } from "../../src/lib/manga/node-transport";
import { createUnifiedMangaSearchAdapters } from "../../src/lib/manga/search-all-transport";
import { createRestrictedMangaSearchTransport } from "../../src/lib/manga/search-transport";

const node = createMangaNodeTransport();
const item = { protocol: MANGA_NODE_PROTOCOL, providerId: "tuku", itemId: "/manga-68201/" } as const;
const search = { keyword: "测试", pagination: { kind: "page", page: 1 }, contentLanguage: "zh" } as const;
const signal = new AbortController().signal;
void Promise.allSettled([
  loadMangaConfig(signal),
  createUnifiedMangaSearchAdapters()[0].search(search, { signal }),
  createRestrictedMangaSearchTransport().search("dongman", search, signal),
  node.searchDocument("tuku", search, signal),
  node.sourceDocument({ ...item, operation: "detail" }, signal),
  node.imageBytes({ ...item, chapterId: "/chapter660224/", pageIndex: 0, expectedPages: 18 }, signal),
]).then(results => {
  const passed = results.every((result, i) => result.status === "rejected" && (i === 0
    ? result.reason instanceof CloudflareChallengeError
    : result.reason instanceof MangaRequestError && result.reason.diagnostic.code === "CLOUDFLARE_CHALLENGE"));
  document.body.dataset.result = passed ? "pass" : "fail";
});
