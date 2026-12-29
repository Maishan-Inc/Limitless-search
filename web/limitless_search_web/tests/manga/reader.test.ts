import test from "node:test";
import assert from "node:assert/strict";
import { mangaReaderHref, parseMangaRoute, encodeItemId, mangaBasePath } from "../../src/lib/manga/routes";
import { chapterNeighbours, pageAt, pageLayout, readerChapters, readerColumns, readerWindow, validateReaderPages, READER_LIMITS } from "../../src/lib/manga/reader-core";
import { DEFAULT_READER_SETTINGS, parseReaderSettings, readProgress, restoreProgress, writeProgress, ProgressWriter, type ReadingProgress, type LocalStorageLike, READER_PROGRESS_KEY } from "../../src/lib/manga/reader-storage";
import { ReaderResources, type PageLoader } from "../../src/lib/manga/reader-resources";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { MANGA_IMAGE_REQUEST_TIMEOUT_MS } from "../../src/lib/manga/request-limits";
import type { ChapterCatalog, ChapterImages, MangaImage } from "../../src/lib/manga/types";
const identity = { providerId: "dm5" as const, itemId: "/manhua-test/", chapterId: "/m123/" };
const image = (index: number): MangaImage => ({ ...identity, imageId: `${identity.chapterId}#${index + 1}`, pageIndex: index, url: `https://images.test/${index}.png`, address: { kind: "temporary" } });
const chapter = (count = 20): ChapterImages => ({ ...identity, images: Array.from({length:count},(_,i)=>image(i)), expectedPages: count, missingPageIndices: [], completeness: "complete", resolvedAt: new Date().toISOString() });
const wait = (ms=15) => new Promise(r=>setTimeout(r,ms));
const bytes = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
function storage(): LocalStorageLike { const map = new Map<string,string>(); return {getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)}}; }
const progress = (): ReadingProgress => ({version:1,...identity,sourceId:"opaque/source",imageId:image(5).imageId,pageIndex:5,pageCount:20,offset:.37,updatedAt:Date.now()});
function fakeLoader() {
 let active=0,maxActive=0,seq=0; const alive=new Set<string>(), calls:number[]=[], aborted:number[]=[];
 const loader:PageLoader={bytes:async (image,signal)=>{active++;maxActive=Math.max(maxActive,active);calls.push(image.pageIndex);try{await new Promise<void>((resolve,reject)=>{const timer=setTimeout(resolve,6);signal.addEventListener('abort',()=>{aborted.push(image.pageIndex);clearTimeout(timer);reject(signal.reason)},{once:true})});return {bytes,contentType:'image/png',format:'png'};}finally{active--;}},create:()=>{const url=`blob:${seq++}`;alive.add(url);return url},revoke:url=>{assert.equal(alive.delete(url),true)},decode:async()=>({width:800,height:1200})};
 return {loader,alive,calls,aborted,max:()=>maxActive};
}
test("reader routes preserve slash, Unicode and source context with admin precedence",()=>{
 const id={...identity,itemId:'/opaque/百分%/名',chapterId:'/chapter/a%2Fb/章'};
 const href=mangaReaderHref('/comics',{...id,sourceId:'raw/source'} as typeof id,'q=x&sources=dm5&pages=dm5%3A2');const url=new URL(href,'https://local.test');
 const route=parseMangaRoute(url.pathname.split('/').slice(2));assert.equal(route?.kind,'reader');assert.deepEqual(route?.identity,id);assert.equal(url.searchParams.get('sid'),'raw/source');assert.equal(url.searchParams.get('pages'),'dm5:2');
 assert.equal(mangaBasePath('/manga'),'/comics');assert.equal(mangaBasePath('/comics'),'/manga');assert.equal(parseMangaRoute(['dm5',encodeItemId(id.itemId),'read','bad==']),null);
});
test("chapter list validates original identity, groups and sourceOrder boundaries",()=>{
 const make=(chapterId:string,sourceOrder:number,title:string)=>({...identity,chapterId,sourceOrder,title,sourceUrl:'https://www.dm5.com'+chapterId,sectionId:'main',kind:'main' as const,access:'unknown' as const});
 const cat:ChapterCatalog={...identity,sections:[{sectionId:'main',title:'Main',kind:'main',chapters:[make('/m123/',0,'第99章'),make('/m456/',1,'第1章')]},{sectionId:'extra',title:'Extra',kind:'extra',chapters:[make('/m789/',2,'附录')]}],completeness:'complete',pagination:{current:{kind:'page',page:1},hasMore:false,next:null}};
 const ordered=readerChapters(cat);assert.deepEqual(ordered.map(x=>x.title),['第99章','第1章','附录']);assert.equal(chapterNeighbours(ordered,identity,true).previous,undefined);assert.equal(chapterNeighbours(ordered,identity,true).next?.chapterId,'/m456/');assert.equal(chapterNeighbours(ordered,ordered[2],true).last,true);assert.equal(chapterNeighbours(ordered,ordered[2],false).last,false);assert.equal(chapterNeighbours(ordered,{...identity,chapterId:'/missing/'},true).next,undefined);
 assert.throws(()=>readerChapters({...cat,sections:[{...cat.sections[0],chapters:[{...ordered[0],itemId:'other'}]}]}));
});
test("full chapter validation rejects wrong identity, order, duplicate, missing, declaration and nonimage URL",()=>{
 const data=chapter();assert.equal(validateReaderPages(data,identity).length,20);
 const bads=[{...data,itemId:'other'},{...data,expectedPages:21},{...data,images:[data.images[1],data.images[0],...data.images.slice(2)]},{...data,images:[data.images[0],data.images[0],...data.images.slice(2)]},{...data,completeness:'partial' as const},{...data,images:data.images.map((i,n)=>n?i:{...i,providerId:'tuku' as const})},{...data,images:data.images.map((i,n)=>n?i:{...i,url:'data:text/html,evil'})}];
 for(const bad of bads)assert.throws(()=>validateReaderPages(bad,identity),MangaRequestError);assert.throws(()=>validateReaderPages(data,identity,99));assert.deepEqual(validateReaderPages(chapter(0),identity),[]);
});
test("virtual layout supports portrait, landscape, strip and unknown sizes with seven mounted pages",()=>{
 const images=[{...image(0),width:800,height:1200},{...image(1),width:1600,height:800},{...image(2),width:400,height:6000},image(3)];
 const layout=pageLayout(images,320,new Map());assert.deepEqual(layout.heights,[480,160,4800,448]);assert.equal(pageAt(layout.offsets,641),2);assert.equal(pageAt(layout.offsets,-9),0);assert.equal(pageAt(layout.offsets,999999),3);assert.equal(readerWindow(200,5000).length,7);assert.deepEqual(readerWindow(0,2),[0,1]);
});
test("desktop rows follow source order, use the tallest image and keep the partial last row", () => {
  const images = Array.from({ length: 7 }, (_, i) => ({ ...image(i), width: 400, height: (i + 1) * 100 }));
  const layout = pageLayout(images, 1200, new Map([[1, 2]]), 3);
  assert.deepEqual(layout.offsets, [0, 800, 1400, 2100]);
  assert.equal(pageAt(layout.offsets, 1399), 1);
  assert.equal(pageAt(layout.offsets, 1400), 2);
  assert.deepEqual(readerWindow(6, 7, 3), [3, 4, 5, 6]);
  assert.equal(parseReaderSettings(null).mode, "three");
  for (const mode of ["continuous", "single", "three"]) {
    assert.equal(parseReaderSettings(JSON.stringify({ ...DEFAULT_READER_SETTINGS, mode })).mode, mode);
  }
});

test("progress restore validates provider, sourceId, chapter, image identity and declared count",()=>{
 const s=storage(),p=progress();assert.equal(writeProgress(s,p),true);assert.deepEqual(readProgress(s,identity,'opaque/source'),p);assert.equal(readProgress(s,identity,'different'),undefined);assert.equal(readProgress(s,{...identity,providerId:'tuku'},'opaque/source'),undefined);assert.deepEqual(restoreProgress(p,identity,chapter().images),{page:5,offset:.37});
 for(const invalid of [{...p,chapterId:'other'},{...p,pageCount:19},{...p,imageId:'gone'},{...p,pageIndex:99},{...p,offset:2}])assert.deepEqual(restoreProgress(invalid,identity,chapter().images),{page:0,offset:0});
 s.setItem(READER_PROGRESS_KEY,'broken');assert.equal(readProgress(s,identity),undefined);
 const denied={getItem:()=>{throw Error()},setItem:()=>{throw Error()}};assert.equal(readProgress(denied,identity),undefined);assert.equal(writeProgress(denied,p),false);
});
test("settings corruption falls back; progress bounded at sixty works and throttle flushes on disposal",async()=>{
 for(const raw of ['broken','{}','{"version":9}',JSON.stringify({...DEFAULT_READER_SETTINGS,width:'bad'})])assert.deepEqual(parseReaderSettings(raw),DEFAULT_READER_SETTINGS);
 const s=storage();for(let n=0;n<80;n++)writeProgress(s,{...progress(),itemId:'item'+n});assert.equal(JSON.parse(s.getItem(READER_PROGRESS_KEY)!).records.length,60);
 let writes=0,last='';const writer=new ProgressWriter({getItem:()=>null,setItem:(_k,v)=>{writes++;last=v}},()=>{},40);
 for(let n=0;n<25;n++)writer.schedule({...progress(),offset:n/25});assert.equal(writes,0);await wait(55);assert.equal(writes,1);writer.schedule({...progress(),offset:.8});writer.dispose();assert.equal(writes,2);assert.equal(JSON.parse(last).records[0].offset,.8);
});
test("image pool bounds concurrency, queue, Blob URLs and cache through a long chapter",async()=>{
 const fake=fakeLoader(),pool=new ReaderResources(chapter(300).images,fake.loader,()=>{});
 for(let page=0;page<300;page+=7){pool.setWindow(readerWindow(page,300),page);await wait(25);const s=pool.stats();assert.ok(s.entries<=7);assert.ok(s.urls<=7);assert.ok(s.active<=3);assert.ok(s.bytes<=READER_LIMITS.bytes);}
 assert.ok(fake.max()<=3);pool.dispose();await wait();assert.equal(fake.alive.size,0);assert.equal(pool.stats().entries,0);assert.equal(pool.stats().active,0);
});
test("old bytes and old decode completing after cancellation cannot publish or leak URLs",async()=>{
 for(const phase of ['bytes','decode']){
 const fake=fakeLoader();let release:()=>void=()=>{};let started:()=>void=()=>{};const start=new Promise<void>(r=>started=r),late=new Promise<void>(r=>release=r);
 const loader={...fake.loader};if(phase==='bytes')loader.bytes=async()=>{started();await late;return {bytes,contentType:'image/png',format:'png'}};else loader.decode=async()=>{started();await late;return {width:20,height:30}};
 let changes=0;const pool=new ReaderResources(chapter().images,loader,()=>changes++);pool.setWindow([0],0);await start;pool.dispose();const old=changes;release();await wait();assert.equal(changes,old);assert.equal(pool.stats().urls,0);assert.equal(fake.alive.size,0);
 }
});
test("slow image transfer survives the document deadline and still has a bounded deadline and immediate cancellation",async t=>{
 t.mock.timers.enable({apis:["setTimeout"]});
 const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
 const fake=fakeLoader();let release:()=>void=()=>{};let signal:AbortSignal|undefined;
 fake.loader.bytes=async(_image,s)=>{signal=s;await new Promise<void>((resolve,reject)=>{release=resolve;s.addEventListener('abort',()=>reject(s.reason),{once:true});});return {bytes,format:'png',contentType:'image/png'};};
 const pool=new ReaderResources([image(0)],fake.loader,()=>{});pool.setWindow([0],0);
 t.mock.timers.tick(25_000);await flush();assert.equal(signal!.aborted,false);assert.equal(pool.get(0)?.state,'loading');release();await flush();assert.equal(pool.get(0)?.state,'ready');pool.dispose();assert.equal(fake.alive.size,0);
 const timed=new ReaderResources([image(0)],fake.loader,()=>{});timed.setWindow([0],0);t.mock.timers.tick(MANGA_IMAGE_REQUEST_TIMEOUT_MS);await flush();assert.equal(signal!.aborted,true);assert.equal(timed.get(0)?.error?.code,'TIMEOUT');assert.equal(timed.stats().active,0);timed.dispose();
 const cancelled=new ReaderResources([image(0)],fake.loader,()=>{});cancelled.setWindow([0],0);cancelled.dispose();assert.equal(signal!.aborted,true);await flush();assert.equal(cancelled.stats().active,0);assert.equal(fake.alive.size,0);
});
test("a new chapter requests its current page before speculative pages and a measured slow path stays serial",async t=>{
 t.mock.timers.enable({apis:["setTimeout","Date"],now:0});
 const fake=fakeLoader(),started:number[]=[],releases=new Map<number,()=>void>();
 fake.loader.bytes=async(img,signal)=>{started.push(img.pageIndex);await new Promise<void>((resolve,reject)=>{releases.set(img.pageIndex,resolve);signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});return {bytes,format:'png',contentType:'image/png'};};
 const pool=new ReaderResources(chapter().images,fake.loader,()=>{});pool.setWindow([2,1,3],2);assert.deepEqual(started,[2]);
 t.mock.timers.tick(25_000);releases.get(2)!();for(let i=0;i<12;i++)await Promise.resolve();assert.equal(pool.stats().concurrency,1);assert.equal(pool.stats().active,1);assert.deepEqual(started,[2,3]);pool.dispose();for(let i=0;i<12;i++)await Promise.resolve();assert.equal(pool.stats().active,0);assert.equal(fake.alive.size,0);
});
test("a site challenge stops image prefetch and retries while retaining decoded pages", async () => {
  const fake = fakeLoader(), requested: number[] = [];
  fake.loader.bytes = async img => {
    requested.push(img.pageIndex);
    if (img.pageIndex > 0) throw new MangaRequestError("dm5", "imageBytes", "CLOUDFLARE_CHALLENGE", { httpStatus: 403 });
    return { bytes, format: "png", contentType: "image/png" };
  };
  const pool = new ReaderResources(chapter().images, fake.loader, () => {});
  pool.setWindow([0, 1, 2, 3], 0);
  await wait();
  assert.equal(pool.needsVerification, true);
  assert.equal(pool.get(0)?.state, "ready");
  assert.equal(pool.get(1)?.error?.retryable, false);
  pool.retry(1); pool.setWindow([0, 1, 2, 3, 4], 2);
  await wait();
  assert.equal(pool.get(2)?.error?.code, "CLOUDFLARE_CHALLENGE");
  assert.deepEqual(requested, [0, 1]);
  assert.equal(pool.stats().active, 0);
  pool.dispose(); assert.equal(fake.alive.size, 0);
});
test("single image failure keeps successful pages and retries stop at three total attempts",async()=>{
 const fake=fakeLoader();fake.loader.bytes=async img=>{if(img.pageIndex===1)throw new MangaRequestError('dm5','imageBytes','HTTP_ERROR',{httpStatus:403});return {bytes,format:'png',contentType:'image/png'}};
 const pool=new ReaderResources(chapter().images,fake.loader,()=>{});pool.setWindow([0,1],0);await wait();assert.equal(pool.get(0)?.state,'ready');assert.equal(pool.get(1)?.error?.code,'HTTP_ERROR');
 for(let n=0;n<7;n++){pool.retry(1);await wait();}assert.equal(pool.get(1)?.attempts,3);pool.setWindow([2],2);await wait();pool.setWindow([1],1);await wait();assert.equal(pool.get(1)?.attempts,3);assert.equal(pool.get(1)?.error?.code,'HTTP_ERROR');pool.dispose();
});
test("only explicit image expiry is expired; MIME errors and browser decode failures are rejected",async()=>{
 const fake=fakeLoader();const expired={...image(0),address:{kind:'temporary' as const,expiresAt:'2001-01-01T00:00:00Z'}};const pool=new ReaderResources([expired],fake.loader,()=>{});pool.setWindow([0],0);await wait();assert.equal(pool.get(0)?.error?.code,'EXPIRED_IMAGE');assert.equal(fake.calls.length,0);pool.dispose();
 for(const fail of ['mime','signature','decode']){const f=fakeLoader();if(fail==='decode')f.loader.decode=async()=>{throw Error('decode')};else f.loader.bytes=async()=>({bytes:fail==='mime'?bytes:new TextEncoder().encode('<html>wrong page</html>'),contentType:fail==='mime'?'text/html':'image/png',format:'png'});const p=new ReaderResources([image(0)],f.loader,()=>{});p.setWindow([0],0);await wait();assert.equal(p.get(0)?.error?.code,'INVALID_IMAGE');assert.equal(f.alive.size,0);p.dispose();}
});

test("cache byte limit protects the current page and rapid repeated retry cannot queue extra work",async()=>{
 const large=new Uint8Array(17*1024*1024);large.set(bytes);const fake=fakeLoader();fake.loader.bytes=async()=>({bytes:large,format:'png',contentType:'image/png'});
 const pool=new ReaderResources(chapter().images,fake.loader,()=>{});pool.setWindow(readerWindow(3,20),3);await wait(30);assert.equal(pool.get(3)?.state,'ready');assert.ok(pool.stats().bytes<=READER_LIMITS.bytes);assert.ok(pool.stats().urls<=3);pool.dispose();assert.equal(fake.alive.size,0);
 const f=fakeLoader();let attempts=0;f.loader.bytes=async()=>{attempts++;throw new MangaRequestError('dm5','imageBytes','HTTP_ERROR',{httpStatus:403})};const p=new ReaderResources([image(0)],f.loader,()=>{});p.setWindow([0],0);await wait();for(let k=0;k<100;k++)p.retry(0);await wait();assert.equal(attempts,2);for(let k=0;k<100;k++)p.retry(0);await wait();assert.equal(attempts,3);p.dispose();
});

test('return browsing positions are scoped by original search context and provider/item identity',async t=>{
 const {browsePosition,cardElementId,detailBrowseKey,rememberBrowse,searchBrowseKey}=await import('../../src/lib/manga/browse-position');
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');const s=storage();Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:s});t.after(()=>{if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else Reflect.deleteProperty(globalThis,'sessionStorage')});
 const key=searchBrowseKey('/comics','q=test&sources=dm5&pages=dm5%3A2&lang=zh');assert.equal(key,searchBrowseKey('/comics','q=test&sources=dm5&pages=dm5%3A2&lang=fr'));
 rememberBrowse(key,{...identity,sourceId:'opaque/source'});assert.equal(browsePosition(key)?.itemId,identity.itemId);assert.equal(browsePosition(searchBrowseKey('/comics','q=other&sources=dm5')),undefined);
 assert.notEqual(detailBrowseKey(identity),detailBrowseKey({...identity,providerId:'tuku'}));assert.notEqual(cardElementId(identity),cardElementId({...identity,itemId:'/manhua-other/'}));rememberBrowse(detailBrowseKey(identity),identity,identity.chapterId);assert.equal(browsePosition(detailBrowseKey(identity))?.chapterId,identity.chapterId);
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:()=>{throw Error()},setItem:()=>{throw Error()}}});assert.equal(browsePosition(key),undefined);assert.doesNotThrow(()=>rememberBrowse(key,identity));
});

test("adaptive rows use the measured reading width and include a partial tablet row", () => {
  for (const mode of ["single", "continuous"] as const) assert.equal(readerColumns(mode, 1440), 1);
  assert.deepEqual([390, 660, 900, 1020, 1440].map(w => readerColumns("three", w)), [1, 2, 2, 3, 3]);
  const pages = Array.from({ length: 5 }, (_, n) => ({ ...image(n), width: 100, height: n % 2 ? 200 : 100 }));
  assert.deepEqual(pageLayout(pages, 800, new Map(), 2).offsets, [0, 800, 1600, 2000]);
  assert.deepEqual(readerWindow(4, 5, 2), [2, 3, 4]);
});

test("preload follows the reading direction and fetches the selected row before its neighbours", async () => {
  const fake = fakeLoader(), pool = new ReaderResources(chapter(16).images, fake.loader, () => {});
  pool.setWindow(readerWindow(4, 16, 2), 4, 2);
  await wait(90);
  assert.deepEqual(fake.calls.slice(0, 6), [4, 5, 6, 7, 3, 2]);
  pool.setWindow(readerWindow(2, 16, 2), 2, 2);
  await wait(70);
  assert.deepEqual(fake.calls.slice(6, 8), [1, 0]);
  pool.dispose();
});
