import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createMangaNodeBackend } from "../../src/lib/manga/node-backend";
import { createMangaNodeGateway } from "../../src/lib/manga/node-server";
import {
  createMangaNodeTransport,
  MANGA_NODE_PROTOCOL,
  sourceDocumentRequest,
  sourcePayloadForRequest,
  parseSourcePayload,
  parseImagePayload,
  MangaRequestError,
  createSourceAdapter,
} from "../../src/lib/manga";
const sample = (file: string) =>
  readFileSync(
    resolve("../../outputs/manga-adapters-20261115/samples", file),
    "utf8",
  );
const signal = () => new AbortController().signal;
const code = (value: unknown) =>
  value instanceof MangaRequestError ? value.diagnostic.code : undefined;
const detail = {
  protocol: MANGA_NODE_PROTOCOL,
  providerId: "tuku" as const,
  operation: "detail" as const,
  itemId: "/manga-68201/",
} as const;
const image = {
  protocol: MANGA_NODE_PROTOCOL,
  providerId: "tuku" as const,
  itemId: "/manga-68201/",
  chapterId: "/chapter660224/",
  pageIndex: 0,
  expectedPages: 18,
} as const;
const png = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 72, 68, 82,
]);

test("node source data and directly selected source media retain distinct access paths", () => {
  const node = createMangaNodeTransport(async () => {
    throw Error("not requested");
  });
  const normal = createSourceAdapter("manben", { nodeTransport: node });
  const media = {
    text: async () => "",
    bytes: async () => ({ bytes: png, contentType: "image/png" }),
  };
  const direct = createSourceAdapter("manben", {
    nodeTransport: node,
    mediaTransport: media,
  });
  assert.equal(normal.operationAccessPaths?.imageBytes, "freeanime_manga_v2");
  assert.equal(direct.operationAccessPaths?.catalog, "freeanime_manga_v2");
  assert.equal(direct.operationAccessPaths?.imageBytes, "source_direct");
});

test("source data protocol never accepts arbitrary URLs, methods, bodies or cross-item chapter IDs", () => {
  assert.equal(
    sourceDocumentRequest(detail).url,
    "https://www.tuku.cc/manga-68201/",
  );
  const more = {
    protocol: MANGA_NODE_PROTOCOL,
    providerId: "dumanwu" as const,
    operation: "catalogMore" as const,
    itemId: "/TrxNzBH/",
  } as const;
  assert.equal(sourceDocumentRequest(more).body?.get("id"), "TrxNzBH");
  for (const value of [
    { ...detail, url: "https://private.local/" },
    { ...detail, method: "POST" },
    { ...detail, itemId: "https://www.dm5.com/manhua-test/" },
    { ...image, imageUrl: "https://private.local/" },
  ])
    assert.throws(
      () =>
        "operation" in value
          ? parseSourcePayload(value)
          : parseImagePayload(value),
      (e) => code(e) === "INVALID_REQUEST",
    );
  assert.throws(() =>
    sourceDocumentRequest({
      protocol: MANGA_NODE_PROTOCOL,
      providerId: "manhuagui",
      operation: "chapterImages",
      itemId: "/comic/1/",
      chapterId: "/comic/2/3.html",
    }),
  );
  assert.throws(() =>
    sourcePayloadForRequest(
      "tuku",
      "detail",
      { url: "https://www.tuku.cc/manga-2/", method: "GET" },
      { providerId: "tuku", itemId: "/manga-1/" },
    ),
  );
});

test("image byte resolver derives its URI only from an owned complete chapter", async () => {
  const calls: { url: string; headers: Headers }[] = [];
  const backend = createMangaNodeBackend(async (input, init) => {
    const url = String(input);
    calls.push({ url, headers: new Headers(init?.headers) });
    if (url === "https://www.tuku.cc/manga-68201/")
      return new Response(sample("tuku-detail.html"), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    if (url === "https://www.tuku.cc/chapter660224/")
      return new Response(sample("tuku-chapter.html"), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    assert.match(url, /^https:\/\/image1032\.tuku\.cc\//);
    return new Response(png, { headers: { "Content-Type": "image/png" } });
  });
  await assert.rejects(
    backend.imageBytes(
      { ...image, imageUrl: "https://private.local/" },
      signal(),
    ),
    (e) => code(e) === "INVALID_REQUEST",
  );
  assert.equal(calls.length, 0);
  const bytes = await backend.imageBytes(image, signal());
  assert.equal(bytes.expectedPages, 18);
  assert.equal(bytes.pageIndex, 0);
  assert.deepEqual(bytes.bytes, png);
  assert.equal(
    calls.at(-1)?.headers.get("Referer"),
    "https://www.tuku.cc/chapter660224/",
  );
  assert.ok(
    calls.every(
      (c) => !c.headers.has("Authorization") && !c.headers.has("Cookie"),
    ),
  );
  await assert.rejects(
    backend.imageBytes({ ...image, expectedPages: 17 }, signal()),
    (e) => code(e) === "PARSE_FAILED",
  );
});

test("same-origin gateway and browser transport preserve source identity and reject mismatched page bytes", async () => {
  const config = {
    MANGA_NODE_URL: "https://node.example.com",
    MANGA_NODE_KEY: "K".repeat(43),
    MANGA_SITE_ORIGIN: "https://site.example.com",
    NODE_ENV: "production",
  };
  let outboundCalls = 0;
  const gateway = createMangaNodeGateway(
    () => config,
    async () => {
      outboundCalls++;
      return new Response(
        JSON.stringify({
          ...detail,
          sourceUrl: sourceDocumentRequest(detail).url,
          contentType: "text/html",
          document: sample("tuku-detail.html"),
          fetchedAt: new Date().toISOString(),
        }),
        { headers: { "Content-Type": "application/json" } },
      );
    },
    "source-document",
  );
  const request = (origin: string) =>
    new Request("https://site.example.com/api/manga/source-document", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(detail),
    });
  assert.equal(
    (await gateway(request("https://other.example.com"))).status,
    403,
  );
  assert.equal(outboundCalls, 0);
  const transport = createMangaNodeTransport(async (_input, init) =>
    gateway(
      new Request("https://site.example.com/api/manga/source-document", {
        method: "POST",
        headers: {
          Origin: config.MANGA_SITE_ORIGIN,
          "Content-Type": "application/json",
        },
        body: init?.body,
        signal: init?.signal ?? undefined,
      }),
    ),
  );
  assert.equal(
    (await transport.sourceDocument(detail, signal())).providerId,
    "tuku",
  );
  const corrupt = createMangaNodeTransport(
    async () =>
      new Response(png, {
        headers: {
          "Content-Type": "image/png",
          "X-Manga-Page-Index": "1",
          "X-Manga-Page-Count": "18",
        },
      }),
  );
  await assert.rejects(
    corrupt.imageBytes(image, signal()),
    (e) => code(e) === "PARSE_FAILED",
  );
});
