import test from 'node:test';
import assert from 'node:assert/strict';
import { MangaSearchClient, createMangaNodeTransport, createMangaNodeSearchAdapter, MangaDiagnostics, SearchCache, MANGA_NODE_PROTOCOL, nodeSearchPayload, buildSearchRequest, type ProviderId, type SearchRequest, type CapabilityEvidence } from '../../src/lib/manga';
import { createMangaNodeGateway } from '../../src/lib/manga/node-server';
import { createMangaSearchId } from '../../src/lib/manga/search-id';

const search: SearchRequest = { keyword: '史莱姆', pagination: { kind: 'page', page: 1 } };
const key = 'K'.repeat(43);
const config = { MANGA_NODE_URL: 'https://node.example.com', MANGA_NODE_KEY: key, MANGA_SITE_ORIGIN: 'https://search.example.com', NODE_ENV: 'production' };
const request = (body: unknown = nodeSearchPayload('tuku', search), origin = config.MANGA_SITE_ORIGIN, signal?: AbortSignal) => new Request('https://search.example.com/api/manga/search-document', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
const document = (providerId: ProviderId = 'tuku') => ({ protocol: MANGA_NODE_PROTOCOL, providerId, sourceUrl: buildSearchRequest(providerId, search).url, contentType: 'text/html; charset=utf-8', document: '<html>controlled test fixture</html>', fetchedAt: '2026-11-15T00:00:00Z' });
const response = (value: unknown = document()) => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
const code = (error: unknown) => (error as { diagnostic?: { code?: string } }).diagnostic?.code;

test('HTTP manga searches generate distinct v4 trace IDs using getRandomValues', t => {
  t.mock.method(crypto, 'randomUUID', () => { throw new Error('secure context required'); });
  const id = createMangaSearchId();
  assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.notEqual(createMangaSearchId(), id);
});

test('an explicitly configured loopback manga node accepts the pinned HTTP site', async () => {
  const origin = 'http://search.example.com:25875';
  const env = { ...config, MANGA_NODE_LOOPBACK: '1', MANGA_NODE_URL: 'http://127.0.0.1:61912', MANGA_SITE_ORIGIN: origin };
  const gateway = createMangaNodeGateway(() => env, async () => response());
  assert.equal((await gateway(request(undefined, origin))).status, 200);
  assert.equal((await gateway(request(undefined, config.MANGA_SITE_ORIGIN))).status, 403);
  for (const overrides of [{ MANGA_NODE_LOOPBACK: '' }, { MANGA_NODE_URL: 'http://node.example.com' }]) {
    const invalid = createMangaNodeGateway(() => ({ ...env, ...overrides }), async () => response());
    assert.equal((await invalid(request(undefined, origin))).status, 503);
  }
});

test('gateway fails closed before outbound for configuration, origin and arbitrary target inputs', async () => {
  let calls = 0;
  const outbound: typeof fetch = async () => { calls++; return response(); };
  for (const env of [{}, { ...config, MANGA_NODE_KEY: 'short' }, { ...config, MANGA_NODE_URL: 'https://secret@node.example.com' }, { ...config, MANGA_NODE_URL: 'https://node.example.com/?key=secret' }, { ...config, MANGA_NODE_URL: 'http://127.0.0.1:8788' }]) assert.equal((await createMangaNodeGateway(() => env, outbound)(request())).status, 503);
  const gateway = createMangaNodeGateway(() => config, outbound);
  assert.equal((await gateway(request(undefined, 'https://evil.example.com'))).status, 403);
  assert.equal((await gateway(request({ ...nodeSearchPayload('tuku', search), url: 'https://private.local' }))).status, 400);
  assert.equal((await gateway(request({ ...nodeSearchPayload('tuku', search), pagination: { kind: 'page', page: 1, pageSize: 20 } }))).status, 400);
  assert.equal((await gateway(request({protocol:MANGA_NODE_PROTOCOL,providerId:'dumanwu',keyword:'一',pagination:{kind:'page',page:1}}))).status,400);
  assert.equal(calls, 0);
});

test('gateway supplies only its dedicated node Key and sanitizes response fields', async () => {
  let init: RequestInit | undefined, url: string | undefined;
  const gateway = createMangaNodeGateway(() => config, async (input, options) => { url = String(input); init = options; return response({ ...document(), token: key, cookie: 'private' }); });
  const incoming = request();
  incoming.headers.set('Cookie', 'site-cookie=local-test-only');
  incoming.headers.set('X-Search-Ticket', 'local-test-only');
  const result = await gateway(incoming);
  assert.equal(result.status, 200); assert.equal(url, 'https://node.example.com/api/v2/manga/search-document');
  assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + key);
  assert.equal(new Headers(init?.headers).get('Cookie'), null); assert.equal(init?.redirect, 'error');
  assert.equal(new Headers(init?.headers).has('X-Search-Ticket'), false); assert.equal(init?.credentials, 'omit');
  const value = await result.json(); assert.equal(value.document, document().document); assert.ok(!JSON.stringify(value).includes(key)); assert.equal(value.cookie, undefined);
});

test('gateway and adapter reject video V2, mismatched sources, and unauthenticated nodes without parsing', async () => {
  const cases = [
    { remote: response({ protocol: '2.0', url: 'https://media.example.com/video.m3u8' }), expected: 'PROTOCOL_MISMATCH' },
    { remote: response(document('dm5')), expected: 'HTTP_ERROR' },
    { remote: new Response('secret token=' + key, { status: 401 }), expected: 'NODE_UNAUTHORIZED' },
    { remote: new Response('not found', { status: 404 }), expected: 'PROTOCOL_MISMATCH' },
    { remote: new Response('busy', { status: 429 }), expected: 'RATE_LIMITED' },
    { remote: new Response('timeout', { status: 504 }), expected: 'TIMEOUT' },
  ];
  for (const item of cases) {
    let parsed = false;
    const gateway = createMangaNodeGateway(() => config, async () => item.remote);
    const transport = createMangaNodeTransport(async (_url, init) => gateway(request(JSON.parse(init!.body as string), config.MANGA_SITE_ORIGIN, init?.signal ?? undefined)));
    const adapter = createMangaNodeSearchAdapter('tuku', () => { parsed = true; throw new Error('should not parse'); }, transport);
    await assert.rejects(adapter.search(search, { signal: new AbortController().signal }), e => code(e) === item.expected);
    assert.equal(parsed, false);
  }
});

test('browser node transport uses only a same-origin endpoint and propagates source/parse failures', async () => {
  let init: RequestInit | undefined, url: string | undefined;
  const transport = createMangaNodeTransport(async (input, options) => { url = String(input); init = options; return response(); });
  await transport.searchDocument('tuku', search, new AbortController().signal);
  assert.equal(url, '/api/manga/search-document'); assert.equal(init?.mode, 'same-origin'); assert.equal(init?.credentials, 'same-origin'); assert.equal(init?.redirect, 'error'); assert.equal(new Headers(init?.headers).has('Authorization'), false);
  const adapter = createMangaNodeSearchAdapter('tuku', () => { throw new Error('challenge html secret'); }, transport);
  const result = await new MangaSearchClient({ adapters: [adapter] }).searchSource('tuku', search);
  assert.equal(result.state, 'parse_failed'); assert.equal(result.data, undefined); assert.ok(!JSON.stringify(result).includes('secret'));
});

test('cancellation crosses gateway and document streams while concurrency budget recovers', async () => {
  let calls = 0;
  const gateway = createMangaNodeGateway(() => config, async (_url, init) => {
    calls++;
    return new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('private detail')), { once: true }));
  });
  const controllers = Array.from({ length: 4 }, () => new AbortController());
  const pending = controllers.map(c => gateway(request(undefined, config.MANGA_SITE_ORIGIN, c.signal)));
  while (calls < 4) await new Promise(r => setTimeout(r, 1));
  assert.equal((await gateway(request())).status, 429);
  controllers.forEach(c => c.abort()); assert.ok((await Promise.all(pending)).every(r => r.status === 408));
  let cancelled = false;
  const streamGateway = createMangaNodeGateway(() => config, async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"document":')); }, cancel() { cancelled = true; } }), { headers: { 'Content-Type': 'application/json' } }));
  const controller = new AbortController(), streamed = streamGateway(request(undefined, config.MANGA_SITE_ORIGIN, controller.signal));
  await new Promise(r => setTimeout(r, 5)); controller.abort(); assert.equal((await streamed).status, 408); assert.equal(cancelled, true);
});

test('node paths cannot reuse direct-search cache or direct-browser capability evidence', async () => {
  const cache = new SearchCache(), page = { providerId: 'tuku' as const, items: [], pagination: { current: search.pagination, next: null, hasMore: false as const }, match: 'source_search' as const };
  const direct = new MangaSearchClient({ cache, adapters: [{ providerId: 'tuku', search: async () => page }] });
  assert.equal((await direct.searchSource('tuku', search)).fromCache, false);
  let nodeCalls = 0;
  const node = new MangaSearchClient({ cache, adapters: [{ providerId: 'tuku', accessPath: 'freeanime_manga_v2', search: async () => { nodeCalls++; return page; } }] });
  assert.equal((await node.searchSource('tuku', search)).fromCache, false); assert.equal((await node.searchSource('tuku', search)).fromCache, true); assert.equal(nodeCalls, 1);
  const diagnostic = new MangaDiagnostics('https://search.example.com', () => 1000, 300000, 'freeanime_manga_v2');
  const proof: CapabilityEvidence = { status: 'available', context: 'cross_origin_browser', origin: 'https://search.example.com', observedAt: new Date(1000).toISOString(), validUntil: new Date(2000).toISOString(), note: 'controlled test' };
  diagnostic.recordEvidence('tuku', 'search', proof); assert.equal(diagnostic.capability('tuku', 'search'), 'unverified');
  diagnostic.recordEvidence('tuku', 'search', { ...proof, accessPath: 'freeanime_manga_v2' }); assert.equal(diagnostic.capability('tuku', 'search'), 'unverified');
  diagnostic.recordEvidence('tuku', 'search', { ...proof, accessPath: 'freeanime_manga_v2', context: 'same_origin_browser' }); assert.equal(diagnostic.capability('tuku', 'search'), 'available');
  assert.equal(diagnostic.capability('tuku', 'zip'), 'unverified');
});

test('gateway keeps network/TLS, denial, throttling, timeout and parsing as distinct errors', async () => {
  const cases = [
    { status: 502, body: { error: 'upstream_unavailable' }, expected: 'ACCESS_FAILED' },
    { status: 502, body: { error: 'upstream_rejected', upstreamStatus: 403 }, expected: 'HTTP_ERROR', upstream: 403 },
    { status: 502, body: { error: 'upstream_unavailable', upstreamStatus: 404 }, expected: 'HTTP_ERROR', upstream: 404 },
    { status: 429, body: { error: 'upstream_rate_limited' }, expected: 'RATE_LIMITED' },
    { status: 504, body: { error: 'upstream_timeout' }, expected: 'TIMEOUT' },
    { status: 502, body: { error: 'source_parse_failed' }, expected: 'PARSE_FAILED' },
  ];
  for (const item of cases) {
    const gateway = createMangaNodeGateway(() => config, async () => new Response(JSON.stringify(item.body), { status: item.status, headers: { 'Content-Type': 'application/json' } }));
    const transport = createMangaNodeTransport(async (_url, init) => gateway(request(JSON.parse(init!.body as string))));
    await assert.rejects(transport.searchDocument('tuku', search, new AbortController().signal), (error: unknown) => {
      const diagnostic = (error as { diagnostic: { code: string; httpStatus?: number; retryAfterMs?: number } }).diagnostic;
      assert.equal(diagnostic.code, item.expected);
      if (item.upstream) assert.equal(diagnostic.httpStatus, item.upstream);
      if (item.status === 429) assert.equal(diagnostic.retryAfterMs, 60_000);
      return true;
    });
  }
});
