import { createMangaSourceAdapters, createMangaNodeTransport, MangaSearchClient, SearchCache, MANGA_SOURCES, LEGACY_PROVIDER_IDS, normalizeError, chapterPageIssues, readImageBytes, createBrowserTransport, type ProviderId, type LegacyProviderId, type MangaItem, type MangaChapter, type PageRequest, MangaRequestError } from '../src/lib/manga';
import { MANGA_NODE_ENDPOINT, MANGA_DOCUMENT_LIMIT, readBoundedJson } from '../src/lib/manga/node-protocol';
import { isCloudflareChallenge } from '../src/lib/site-api';
// Development evidence only: return the original response to the real adapter.
const reports:unknown[]=[];
const observedFetch:typeof fetch=async(input,init)=>{
 const response=await fetch(input,init);
 if(String(input)===MANGA_NODE_ENDPOINT && !isCloudflareChallenge(response)){
  try{
   const payload=JSON.parse(String(init?.body)) as {providerId:ProviderId};
   const data=await readBoundedJson(response.clone(),MANGA_DOCUMENT_LIMIT*6+4096,init?.signal??undefined);
   reports.push({providerId:payload.providerId,operation:'search_response',origin:location.origin,context:'same_origin_browser',observedAt:new Date().toISOString(),gatewayStatus:response.status,request:payload,response:data});
   output();
  }catch{reports.push({operation:'search_response',gatewayStatus:response.status,capture:'failed'});output();}
 }
 return response;
};
const adapters=createMangaSourceAdapters({nodeTransport:createMangaNodeTransport(observedFetch)});
const client=new MangaSearchClient({adapters,cache:new SearchCache(0),concurrency:1,timeoutMs:16000});
const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const source=element<HTMLSelectElement>('source'),keyword=element<HTMLInputElement>('keyword'),itemPath=element<HTMLInputElement>('item'),chapterSelect=element<HTMLSelectElement>('chapter'),record=element<HTMLPreElement>('record'),reader=element<HTMLDivElement>('reader'),status=element<HTMLParagraphElement>('status');
const known:Record<LegacyProviderId,string>={tuku:'/manga-68201/',dm5:'/manhua-jshilaimulianchengji/',dumanwu:'/TrxNzBH/',rumanhua:'/news/500896',manben:'/mh-penglaixianshi/',manhuagui:'/comic/43417/'};
let pendingPage:PageRequest|null=null,nextRequested=false,pendingKeyword='',pendingSource='';let chapters:readonly MangaChapter[]=[],current:MangaItem|undefined,controller=new AbortController(),sequence=0,urls:string[]=[];
const output=()=>{record.textContent=JSON.stringify(reports,null,2);};
const cleanup=()=>{for(const url of urls)URL.revokeObjectURL(url);urls=[];reader.replaceChildren();};
const adapter=()=>adapters.find(a=>a.providerId===source.value)!;
const begin=(label:string)=>{controller.abort();controller=new AbortController();const run=++sequence;status.textContent=label;return {run,signal:controller.signal,startedAt:new Date().toISOString()};};
const base=(operation:string,startedAt:string)=>({providerId:source.value,operation,origin:location.origin,context:'same_origin_browser',accessPath:'freeanime_manga_v2',environment:navigator.userAgent,startedAt,completedAt:new Date().toISOString()});
const fail=(error:unknown,operation:'search'|'detail'|'catalog'|'chapterImages'|'imageBytes'|'imageDisplay',startedAt:string,run:number)=>{if(run!==sequence)return;const value=normalizeError(error,source.value as ProviderId,operation);reports.push({...base(operation,startedAt),state:'failed',...(['chapterImages','imageDisplay','imageBytes'].includes(operation)?{itemId:current?.itemId,chapterId:chapterSelect.value}:{}),mediaAccessPath:operation==='imageDisplay'?'source_direct':operation==='imageBytes'?(element<HTMLSelectElement>('media').value==='source'?'source_direct':'freeanime_manga_v2'):undefined,error:value});output();status.textContent=value.message;};
for(const s of MANGA_SOURCES.filter(s=>(LEGACY_PROVIDER_IDS as readonly string[]).includes(s.id))){const option=document.createElement('option');option.value=s.id;option.textContent=s.name;source.append(option);}
source.onchange=()=>{pendingPage=null;nextRequested=false;element<HTMLButtonElement>('next').disabled=true;controller.abort();sequence++;current=undefined;chapters=[];chapterSelect.replaceChildren();itemPath.value=known[source.value as LegacyProviderId];cleanup();status.textContent='未验证';};
source.onchange(new Event('change'));
element<HTMLButtonElement>('search').onclick=async()=>{const {run,signal,startedAt}=begin('正在搜索');try{
 const pagination=nextRequested&&pendingPage&&pendingKeyword===keyword.value&&pendingSource===source.value?pendingPage:{kind:'page' as const,page:1};nextRequested=false;const result=await client.searchSource(source.value as ProviderId,{keyword:keyword.value,pagination},signal);if(run!==sequence)return;
 reports.push({...base('search',startedAt),state:result.state,match:result.data?.match,pagination:result.data?.pagination,itemCount:result.data?.items.length,items:result.data?.items.map(i=>({itemId:i.itemId,title:i.title})),error:result.error??null,warnings:result.data?.warnings??[]});output();
 pendingPage=result.data?.pagination.next??null;pendingKeyword=keyword.value;pendingSource=source.value;element<HTMLButtonElement>('next').disabled=!pendingPage;const list=element<HTMLSelectElement>('hits');list.replaceChildren();for(const item of result.data?.items??[]){const o=document.createElement('option');o.value=item.itemId;o.textContent=item.title;list.append(o);}if(list.options.length)itemPath.value=list.value;
 status.textContent=result.error?.message??(result.state==='empty'?'源站明确返回空结果':`源站返回 ${result.data?.items.length??0} 项；请核对匹配警告`);
 }catch(error){fail(error,'search',startedAt,run);}};
element<HTMLButtonElement>('next').onclick=()=>{nextRequested=true;element<HTMLButtonElement>('search').click();};
element<HTMLSelectElement>('hits').onchange=()=>{itemPath.value=element<HTMLSelectElement>('hits').value;};
element<HTMLButtonElement>('detail').onclick=async()=>{const {run,signal,startedAt}=begin('正在读取详情与目录');let operation:'detail'|'catalog'='detail';try{
 const a=adapter(),item={providerId:a.providerId,itemId:itemPath.value.trim()};const detail=await a.detail(item,{signal});operation='catalog';const catalog=await a.catalog(item,{kind:'page',page:1},{signal});signal.throwIfAborted();if(run!==sequence)return;current=detail;chapters=catalog.sections.flatMap(s=>s.chapters);chapterSelect.replaceChildren();
 for(const c of chapters){const o=document.createElement('option');o.value=c.chapterId;o.textContent=`${c.title} [${c.kind}]${c.expectedPages?` (${c.expectedPages}页)`:''}`;chapterSelect.append(o);}
 const first=chapters.find(c=>/^第\s*0?1[话話回]/.test(c.title)&&c.kind==='main')??chapters.find(c=>c.expectedPages!==undefined&&c.expectedPages<=20)??chapters[0];if(first)chapterSelect.value=first.chapterId;
 reports.push({...base('detail_catalog',startedAt),state:'success',itemId:detail.itemId,title:detail.title,chapterCount:chapters.length,completeness:catalog.completeness,sections:catalog.sections.map(s=>({title:s.title,kind:s.kind,count:s.chapters.length})),selectedChapter:chapterSelect.value});output();status.textContent=`${detail.title}：${chapters.length} 章，目录 ${catalog.completeness}`;
 }catch(error){fail(error,operation,startedAt,run);}};
element<HTMLButtonElement>('read').onclick=async()=>{const {run,signal,startedAt}=begin('正在读取完整章节与图片字节');let operation:'chapterImages'|'imageBytes'='chapterImages';cleanup();try{
 const c=chapters.find(c=>c.chapterId===chapterSelect.value);if(!current||!c)throw new MangaRequestError(source.value as ProviderId,operation,'INVALID_REQUEST');
 const a=adapter(),pages=await a.chapterImages(c,{signal});const sourceMedia=element<HTMLSelectElement>('media').value==='source';if(!chapterPageIssues(pages).complete)throw new MangaRequestError(a.providerId,operation,'PARSE_FAILED');
 const data:{pageIndex:number;bytes:number;format:string;width:number;height:number;sha256:string}[]=[];
 for(const image of pages.images){operation='imageBytes';signal.throwIfAborted();const result=sourceMedia?await readImageBytes(image,createBrowserTransport(),signal):await a.imageBytes(image,{signal});const blob=new Blob([result.bytes as BlobPart],{type:result.contentType}),url=URL.createObjectURL(blob);urls.push(url);
  const img=document.createElement('img');img.alt=`${current.title} ${c.title} 第${image.pageIndex+1}页`;img.src=url;reader.append(img);try{await img.decode();}catch{throw new MangaRequestError(a.providerId,operation,'INVALID_IMAGE');}signal.throwIfAborted();if(!img.naturalWidth||!img.naturalHeight)throw new MangaRequestError(a.providerId,operation,'INVALID_IMAGE');
  const hash=await crypto.subtle.digest('SHA-256',result.bytes as BufferSource);data.push({pageIndex:image.pageIndex,bytes:result.bytes.length,format:result.format,width:img.naturalWidth,height:img.naturalHeight,sha256:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')});status.textContent=`已解码 ${data.length}/${pages.expectedPages} 页`;
 }
 if(run!==sequence)return;reports.push({...base('complete_chapter',startedAt),state:'success',mediaAccessPath:sourceMedia?'source_direct':'freeanime_manga_v2',mediaContext:sourceMedia?'cross_origin_browser':'same_origin_browser',itemId:current.itemId,chapterId:c.chapterId,title:c.title,expectedPages:pages.expectedPages,decodedPages:data.length,bytes:data.reduce((sum,p)=>sum+p.bytes,0),pages:data});output();status.textContent=`完整章节已阅读：${data.length} 页，图片字节全部可读取并解码`;
 }catch(error){fail(error,operation,startedAt,run);}};
// Explicit display-only probe: does not grant imageBytes or ZIP capability.
element<HTMLButtonElement>('display').onclick=async()=>{const {run,signal,startedAt}=begin('独立验证源 CDN 图片显示');cleanup();let operation:'chapterImages'|'imageDisplay'='chapterImages';try{
 const c=chapters.find(c=>c.chapterId===chapterSelect.value),a=adapter();
 if(!current||!c)throw new MangaRequestError(a.providerId,operation,'INVALID_REQUEST');
 const pages=await a.chapterImages(c,{signal});
 if(!chapterPageIssues(pages).complete)throw new MangaRequestError(a.providerId,operation,'PARSE_FAILED');
 operation='imageDisplay';const data:{pageIndex:number;width:number;height:number}[]=[];
 for(const image of pages.images){
  if(image.address.expiresAt&&Date.parse(image.address.expiresAt)<=Date.now())throw new MangaRequestError(a.providerId,operation,'EXPIRED_IMAGE');
  const img=document.createElement('img');img.alt=`${current.title} ${c.title} 第${image.pageIndex+1}页`;reader.append(img);
  await new Promise<void>((resolve,reject)=>{
   const finish=(error?:MangaRequestError)=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);img.onload=null;img.onerror=null;if(error){img.removeAttribute('src');reject(error);}else resolve();};
   const cancel=()=>finish(new MangaRequestError(a.providerId,'imageDisplay','CANCELLED'));
   const timer=setTimeout(()=>finish(new MangaRequestError(a.providerId,'imageDisplay','TIMEOUT')),16000);
   img.onload=()=>img.naturalWidth&&img.naturalHeight?finish():finish(new MangaRequestError(a.providerId,'imageDisplay','INVALID_IMAGE'));
   img.onerror=()=>finish(new MangaRequestError(a.providerId,'imageDisplay','ACCESS_FAILED'));
   signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();else img.src=image.url;
  });
  signal.throwIfAborted();data.push({pageIndex:image.pageIndex,width:img.naturalWidth,height:img.naturalHeight});status.textContent=`源图已显示 ${data.length}/${pages.expectedPages} 页`;
 }
 if(run!==sequence)return;reports.push({...base('complete_chapter_display',startedAt),state:'success',mediaAccessPath:'source_direct',mediaContext:'cross_origin_browser',itemId:current.itemId,chapterId:c.chapterId,title:c.title,expectedPages:pages.expectedPages,decodedPages:data.length,imageBytesVerified:false,pages:data});output();status.textContent=`完整章节图片已显示：${data.length} 页；图片字节和下载能力未验证`;
 }catch(error){fail(error,operation,startedAt,run);}};
element<HTMLButtonElement>('save').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(reports,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='manga-source-verification.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
