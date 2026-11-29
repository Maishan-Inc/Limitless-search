# 漫画数据访问协议

这是独立的漫画协议模块，不修改网盘 `cloud_types` 或 `merged_by_type`。`sources.ts` 当前注册 11 个搜索来源，并区分内容语言和操作能力；原六个中文来源保留详情、目录、阅读、书架、下载和管理流程，新增五个来源仅接入搜索及源站入口。下文按日期保留原调查与验收记录；本轮多语言搜索的环境、通过项和限制见文末及[多语言搜索验收](../../../../../outputs/manga-multilingual-20261122-swkn7emu/交付报告.md)。原六源阅读、继续及 ZIP 的历史证据另见[正式验收](../../../../../outputs/manga-final-20261122/正式验收.md)。

## 历史协议入口（最新实现见文末）

- `createMangaNodeTransport()`：普通网页经 `/api/manga/search-document` 读取节点取得的真实搜索 HTML，浏览器不接收节点 Key。返回搜索正文不是解析成功。
- `createMangaNodeSearchAdapter(id, verifiedParser, transport?)`：将节点正文交给下一阶段真实来源解析器；仍须用 `MangaSearchClient` 调度，无默认虚构作品。直连与节点缓存按 accessPath 隔离。
- `MangaDiagnostics(origin, now?, ttl?, "freeanime_manga_v2")`：节点能力只接受同一页面来源、有效期内的 `same_origin_browser` 且 accessPath 匹配的证据，不能使用原直连或终端结果授予能力。
- 服务端环境：`MANGA_NODE_URL`（HTTPS 节点来源）、`MANGA_NODE_KEY`（专用随机 Key）、`MANGA_SITE_ORIGIN`（实际页面来源）。不设置 `NEXT_PUBLIC_`，缺配置明确失败。`node-server.ts` 只从 route 导入，不从浏览器入口导出。
- 节点真实合同是 `freeanime-manga-access/v2`，原 Freeanime 视频 V2 仅支持 AnimeKai。旧节点返回的视频协议、404/HTML或错源正文均明确失败。详情/目录/章节图片和 ZIP 仍未在新节点实现。

- 从 `@/lib/manga` 导入所有公开类型与函数。
- `MangaAdapter`：逐源实现 `search`，并按验证结果实现可选的 `detail`、`catalog`、`chapterImages`。
- `createBrowserSearchAdapter(id, parser, transport?)`：使用已发现的完整搜索契约和浏览器 CORS 传输；解析器必须验证来源响应，挑战页/错误页不能返回空数组。六源解析器由 `createMangaSourceAdapters()` 显式创建；客户端未注入适配器时仍返回 `unconfigured`。
- `MangaSearchClient`：每个实例共享有限并发、正在进行的相同请求与缓存；不同 UI 建立各自的 `createSession()`。
- `session.search(ids, request, onUpdate)`：立即发布 loading，然后逐源更新；返回 `{ sequence, done, cancel }`。切换关键词/类别调用同一 session 的 search/cancel。回调由序列保护；如果自行 await done 后写 UI，必须检查 `session.isCurrent(sequence)`。取消后由 UI 展示取消状态，旧回调不会重新写入。
- `MangaDiagnostics`：默认全为 unverified；`snapshot()` 给搜索页、阅读器、下载模块提供逐源逐操作的状态、错误、最近结果时间及重试时间。可作为 client 的 `diagnostics` 参数；不同尝试使用 attempt ID，旧完成不会覆盖新状态。
- `recordEvidence`：直连使用 `cross_origin_browser`，节点使用匹配 accessPath 的 `same_origin_browser`；两者都要求当前页面来源与有效期。终端、源站内部浏览器和受控测试不能授予实际能力。证据过期重新变成 unverified；最近失败会覆盖历史可用结论。
- `readImageBytes`：检查状态码、签名、内容类型及已知过期时间；需要调用者传入用于取消/超时的 signal。签名检查不是完整图片解码检查。
- `chapterPageIssues`：检查同章身份、缺页、重复索引和明确总页数；只有清单自称完整且检查通过才返回 complete。

```ts
import { MangaSearchClient, MangaDiagnostics, createBrowserSearchAdapter } from "@/lib/manga";

// parser 来自下一阶段真实来源适配器；不能用示例数据替代网络失败。
const diagnostics = new MangaDiagnostics(window.location.origin);
const client = new MangaSearchClient({
  adapters: [createBrowserSearchAdapter("tuku", verifiedTukuParser)],
  concurrency: 3,
  timeoutMs: 12_000,
  diagnostics,
});
const session = client.createSession();
const handle = session.search(["tuku"], {
  keyword: "史莱姆",
  pagination: { kind: "page", page: 1 },
}, renderSnapshot);
// 组件卸载或切换类别：session.cancel()
```

## 行为约定

- 作品身份为 providerId + itemId；章节再加 chapterId，不用数组位置或签名图片 URL 作身份。
- `DisplayGroup` 仅是确认后的展示分组；不将同名作品自动合并。
- page/cursor、pageSize、全部 parameters、关键词和来源共同组成缓存键。参数键排序，数组顺序保留。TTL/LRU 可配置；错误和部分结果不缓存；命中缓存保留原始获取时间。
- 相同请求的不同调用方独立取消；最后一个订阅者取消才中断底层请求。单源超时覆盖排队、网络和解析。适配器必须传递 AbortSignal；对不配合的适配器客户端仍会丢弃晚到结果，但不能保证它已停止消耗外部资源。
- 直连请求不携带 Cookie，不使用 JSONP 执行、不透明响应、iframe 解析或安全绕过。普通 fetch 失败统一说明网络/跨域不确定性，不凭 TypeError 宣称 CORS 已确诊。用户授权节点路径则使用同源网关：专用 Key 仅由服务器发送，不转发用户 Cookie；来源 HTML 不应插入页面执行。
- `search`、`detail`、`catalog`、`chapterImages`、`imageDisplay`、`imageBytes`、`zip` 分离。ZIP 还要求当前来源下的图片列表能力、字节能力和完整章节证明；图片能显示或错误 JPEG 能解码不授予 ZIP。
- 未知分页表达为 hasMore: "unknown"；来源未验证的分页参数由 buildSearchRequest 拒绝。不能把联想列表当完整分页搜索。
- 错误消息来自本地固定映射，原始异常文本、URL 查询签名、Cookie 和堆栈不传给 UI。下一阶段 UI 可按 error.code 接入已有多语言字典。

## 验证

执行 `npm run test:manga`。使用项目已有 TypeScript 编译器与 Node 测试运行器；本轮新增 parse5 与 lz-string 数据解析依赖。测试编译到系统临时目录并清理；仅测试从仓库 outputs 样本目录读取保存响应，线上代码不读取样本。

历史直连证据见仓库 `outputs/manga-access-protocol-20261115/`。续接节点证据见 `outputs/manga-v2-node-20261115/`：新部署页面六站搜索正文 6/6 可读，25 项客户端测试通过；真实作品解析、阅读和 ZIP 仍未接入，不能从正文或测试通过推导六源业务闭环。

## 六源适配器（2026-11-15）

`createMangaSourceAdapters(options?)` 或 `createTukuAdapter()` 等工厂均沿用现有四项操作，额外提供独立 suggest。请求、解析、规范化代码位于 providers；完整用法和能力边界见[适配器说明](providers/README.md)。解析器完成 4/6，真实来源闭环 0/6；读漫屋非搜索和如漫画有结果搜索样本仍待验证。SOURCE_PARSER_EVIDENCE 仅为 controlled_test，不授予本站浏览器能力。

可在显式选择既有节点时传入 `{ searchTransport: createMangaNodeTransport() }`，仅搜索使用节点；其他操作保持 source_direct，请使用逐操作 operationAccessPaths。新错误 INVALID_KEYWORD_LENGTH 说明读漫屋 2–12 字符约束，SEARCH_MATCH_UNVERIFIED 标记漫本返回内容的匹配不确定性。样本解析成功不能推导真实搜索、阅读和 ZIP 可用。

## 2026-11-16 既有节点数据扩展

新增 source-document/image-bytes 同源入口。使用 createMangaSourceAdapters({nodeTransport:createMangaNodeTransport()}) 沿用四项统一操作，imageBytes 另可取得经过HTTP/格式校验的图片字节。节点只接受固定来源身份和页序号，源站图片URI由同一套原解析器定位；不接受任意图片URL。浏览器不获得专用Key。

解析器5/6、代表性来源闭环4/6，44项必要测试、lint/类型/构建通过；来源和章节证据在 outputs/manga-node-extension-20261116。此前0/6直连记录保留。源码/节点health不能授予运行时能力，controlled_test不能替代same_origin_browser。明确选择原CDN媒体直读时，能力路径另记source_direct/cross_origin_browser。


当前漫本长页正文由parseManbenInlineImages静态解析newImgs和_tpimagearr，核对原始章节cid、COMIC_MID、完整页数、尺寸和顺序；不存在该结构时才采用已验证的旧批次协议。源站原CDN保留，媒体失败不替换地址。

浏览器核验页源码在scripts/manga-adapter-check.ts，npm run build:manga-check生成public产物，npm run build也会先执行此步骤；HTML带内容哈希防止沿用旧核验脚本。真实搜索响应作为文本保存用于复核，不作为运行失败兜底。图片显示与字节核验使用独立按钮和证据；显示不授予ZIP能力。


2026-11-16网络模式续接：既有Docker节点可显式选择MANGA_ACCESS_DNS=cloudflare，仍校验全部公网地址并固定TLS到原主机名。默认system不变，不自动切换来源或DNS。本机DNS返回198.18被拒绝，通过公共DNS的同一节点代码已在普通Next网页完成漫本80页字节/解码，代表性闭环累计5/6（各环境分别记录），原Instabox仍4/6。如漫画当前搜索对中文和ASCII已刊标题均明确0条，正结果模板未取得，解析器仍5/6。证据在outputs/manga-source-access-fixes-20261116。


## 2026-11-19 正式阅读器（最新代码与验收）

前文的未接入与来源数量属于各自日期的历史记录。当前浏览器运行时复用六源工厂、MangaSearchClient 与 MangaDiagnostics；正式搜索、详情、目录和阅读器接入既有 `search/detail/catalog/chapterImages/imageBytes` 同源协议。

路由由既有 catch-all 分发：`{base}/{providerId}/{UTF8-base64url-itemId}/read/{UTF8-base64url-chapterId}`。安装后台优先；后台为 `/manga` 时漫画使用 `/comics`。阅读链接关闭 Next 默认滚动，由已解码图片的页码与页内位置恢复；来源、查询页链和目录筛选上下文保留。

`reader-core.ts` 验证原作品/章节身份、声明页数、完整性、连续页序和 sourceOrder 边界；`reader-resources.ts` 以 imageBytes 获取原图，验证 MIME/签名并经浏览器解码。每章最多5000页，图片请求并发3、邻页各3、挂载及缓存最多7页、Blob字节64MiB；不预取下一章。不把403推断为过期，只有明确过期时间触发受控重新解析。单图失败最多3次尝试，成功图不因邻图失败丢失；离开和切章在客户端跳转前取消旧请求并释放Blob。返回入口常驻工具栏，离开后冻结定位回调，避免导航滚动改写进度。

`reader-storage.ts` 保存版本化设置和按原 provider/item/source/chapter/image 身份验证的进度，最多60作品、800ms节流、pagehide及卸载刷新。损坏或不可用存储回退为可阅读状态。`browse-position.ts` 仅在当前会话保存至多20项返回位置。没有新增模型、数据库迁移、读者账号、书架、ZIP或第三方中转。

当前证据见仓库 `outputs/manga-reader-20261119/`；普通Chrome经原授权节点的临时SSH连接完成六源搜索→详情→阅读→下一章。此资格只适用于该连接；公网HTTPS及其他地域不由它授予能力。测试样本只在验收脚本中使用。

## 2026-11-20 本机书架与漫画搜索历史

`library-storage.ts` 仅保存现有 `MangaItem` 的收藏快照和明确提交的漫画查询；章节和进度继续使用原模型与 `reader-storage.ts`。原 provider/item 键及可选 sourceId 精确匹配，含斜杠、Unicode 和同名跨源作品不合并。收藏键为 `limitless:manga:bookshelf:v1`，60部/512KiB；历史键为 `limitless:manga:search-history:v1`，40条/64KiB/90天。达到收藏容量拒绝新增；历史按精确首尾去空白关键词、漫画类别和固定顺序来源集合去重，保留最新提交。超长或不满足来源协议的查询拒绝保存，复用只填回输入与来源、取消旧请求并从第一页开始待提交。

书架由现有 catch-all 分发 `{base}/bookshelf`，后台 `/manga` 时为 `/comics/bookshelf`。可见作品通过原适配器、诊断和请求池核验，并发2；继续阅读检查原来源/作品/章节/图片/页数，阅读器以 `resume=1` 再次检查。失效或内容改变保留进度，提供返回详情重新选章。`from=bookshelf` 和现有 browse-position 保存返回卡片位置；切章清除恢复意图。

`local-events.ts` 与 `useMangaLocalData` 提供同源标签页/本页更新及完整监听释放。普通写入使用 Web Locks；没有该能力时同步重新读存储。进度仍按800ms合并写入，pagehide、隐藏、导航和卸载时同步最终写入；排队中的旧锁回调取消提交，避免立即刷新丢失尚未持久化的位置。收藏、进度、漫画历史和网盘历史的删除边界独立。坏JSON/非法单条/旧版本/容量或不可用存储都有可见状态和明确清理入口。

六语、明暗主题及手机/平板/桌面布局沿用公共组件。确认弹层说明范围，初始焦点在取消，Tab循环、Esc关闭和关闭后焦点恢复。没有新账号、表、依赖、服务端同步、ZIP或新增来源。当前验收和环境范围见 `outputs/manga-library-20261120/`，真实来源与受控图片分别记录。

## 2026-11-20 漫画 ZIP 下载

`download/` 复用现有作品、章节、图片身份与 `catalog/chapterImages/imageBytes`；`MangaDownloadProvider` 在公共布局持有当前页面会话的队列。详情和阅读器均可打开选章面板，按原分组和 `sourceOrder` 支持当前章、勾选、范围和全部可用章节。重复选择返回已有任务；关闭面板和漫画内部导航保留任务，离开漫画、刷新或关闭页面取消请求与封装。没有持久任务、关页后台下载或字节续传，也不更改收藏、搜索历史和阅读进度。

队列默认同时运行1任务、每任务图片并发2、额外重试最多2次、64MiB分卷和512MiB任务上限；可配置至2任务、每任务3图、128MiB分卷和1GiB任务。全队列图片并发最多3、任务记录最多8，当前单图16MiB（共用MANGA_IMAGE_LIMIT，旧8MiB说明已失效）、每章5000页、每任务10000页/2000章。每卷最多1000文件（含清单），清单最多2MiB、图片引用元数据最多8MiB。容量不代表源站作品实际总大小；无法确认时显示未知。失败项有限重试保留成功项；已知到期才重新解析，同章最多1次，不把403当成到期。

Worker 使用 `limitless-manga-zip/v1` 消息协议，转移图片字节、计算SHA-256并通过有回压的分块写入生成ZIP32。新增依赖 `fflate@0.8.3`（MIT），使用STORE保留原图片格式和字节，UTF-8与Info-ZIP Unicode Path字段兼容常见解压工具；没有ZIP64或图片转码。MIT声明原样保存为 [fflate-MIT.txt](../../../public/licenses/fflate-MIT.txt)，随公共静态文件发布。目录名包含原业务身份摘要，章序和页序填零；完整身份、标题、结果和失败项保留在 `manifest.json`。

运行时检测目录选择/流式写入能力：可选目录保存只在可写流关闭后报告可确认的保存完成；不支持时使用有容量上限的独立ZIP分卷。每次只保留当前卷及有限图片批次，等待保存或明确放弃后再继续；浏览器链接点击仅报告保存已发起。未保存的Blob、Worker、请求、计时器和监听器在取消/卸载时释放。多卷以前卷`part`及最终卷清单共同核验，缺页为不完整；取消或超限后此前已保存的卷不成为完整作品。

`npm run build:manga-zip` 将 Worker 源码打包为同源静态 `public/manga-zip-worker.js`，开发和生产构建均执行此步骤；运行时直接创建该模块 Worker，避免框架缓存的 Blob 启动地址在任务结束后保留。生成的压缩文件不参与 ESLint，原 Worker、消息协议和打包源码仍参与检查。

本批受控与真实来源原始证据保存在 `outputs/manga-zip-20261120/`，跨日最终复测及正式交付记录见 `outputs/manga-zip-20261121/`。原授权节点的临时SSH开发连接与公网HTTPS生产资格分别判断，源站失败不调用受控样本兜底。CBZ、U06归组、云同步、关页后台下载和正式部署仍属后续范围。


## 2026-11-21 H03/H04 六语状态与六源配置

`manga-count-i18n.ts`、`manga-source-i18n.ts`及原漫画/阅读/书架/下载字典复用现有六语上下文，`format.ts`统一数字和日期；复数使用Intl.PluralRules。搜索、详情、目录、阅读、书架、历史、下载的状态和原始标题分别呈现。语言或来源显示顺序不进入业务身份、章节sourceOrder、历史去重、路由上下文或本机记录；切换语言不会重建队列或启动请求。

`source-settings.ts`严格校验版本1和六源完整排列。全局配置复用app_settings非敏感键`manga.sources`，本机偏好只写`limitless:manga:source-preferences:v1`（4096字节）。管理员关闭优先于本机开启；本机未设开关跟随管理员；顺序依次使用本机、全局和固定默认值。非法/不可读全局设置停止新请求，缺行才使用默认值。没有新增作品/章节/收藏/历史/进度模型。

`source-settings-store.ts`、`source-access.ts`及原浏览器运行时/客户端/适配器包装检查实际许可，包括缓存和排队；`manga-settings-server.ts`及三个原POST网关在每个新请求读取当前管理员许可。禁用取消该源在途请求、阅读图片和未完成下载，保留其他来源、原本机数据、结束任务和保存文件；恢复/重排/刷新不自动重启。原取消、截止时间、字节校验和资源管理继续使用。已获准服务端请求仍由调用方signal/原期限控制。

来源面板复用ReaderDialog；后台面板位于原自定义设置路径（本批/manga/settings）。来源本机恢复只写偏好键。storage、本页事件和Web Locks协调；可见页面30秒刷新，focus/pageshow/恢复可见和手动刷新检查全局设置；读取中收到变更后再次读取。普通读者不需要管理员账号。

公共`GET /api/manga/config`仅返回`version/sources/policyState/revision/nodeState`，不返回节点URL、Key、管理员ID或其他设置；`MANGA_NODE_KEY`只在服务端，不加入Worker消息或NEXT_PUBLIC。配置、启用和MangaDiagnostics逐操作实际结果分开，没有证据、过期或失败时如实显示。

147项必要测试及lint/严格类型/最终生产构建通过；本批六语354条状态、84布局/主题组合、管理员真实保存/刷新/跨标签页/权限、身份/删除/取消及11个受控ZIP实际核对完成。当前单图上限16MiB在本批基线前已存在，未由H03/H04扩大；旧日期ZIP交付中的8MiB按当前代码和本批清单纠正。

本批原授权节点6源搜索/详情/目录、5源代表页和本机闭环通过；动漫屋图片504、本批未重做真实完整ZIP单列。原时段6源7章/217页/6ZIP保留。公网HTTPS、真实签名自然到期、独立实际移动浏览器和耗时基线未获完整资格，U06/CBZ/云同步/关页后台/重启字节续传及正式部署留后续。

[正式验收](../../../../../outputs/manga-general-20261121/正式通用体验验收.md)、[使用与存储边界](../../../../../outputs/manga-general-20261121/使用说明.md)、[配置、备份、无DDL迁移和单键回退](../../../../../outputs/manga-general-20261121/配置与迁移记录.md)、[环境限制](../../../../../outputs/manga-general-20261121/环境限制.md)、[validation](../../../../../outputs/manga-general-20261121/validation.json)、[完成审计](../../../../../outputs/manga-general-20261121/completion-audit.json)。


## 2026-11-22 U06、图片调度与当前交付

search-view.ts复用原DisplayGroup和MangaItem；displayTitleKey的NFKC/空白/大小写/OpenCC转换只产生候选比较键，保留全部标题词语/限定/数字/符号，原title/providerId/sourceId/itemId/chapterId/imageId/sourceOrder不改。prepareMangaSearchResults在固定来源顺序按原provider/item/sourceId精确去重，拒绝跨源错误归属；同名不自动合并，每源最多一部且明确user_confirmed才构成组。确认仅模块当前页面会话保存，最多20上下文/每上下文100组，不入协议、本机进度/历史/收藏或URL。

search-display.ts只持有resultView/resultSort/resultSources，保留原query、页链、sid与章节返回字段。null筛选表示全部已搜索源，空数组表示显示0；计数只含实际取得当前页原身份去重作品，失败下一页保留当前页，过滤/排序不重启请求。来源/标题/已知更新时间使用确定比较及原键决胜，未知更新时间不借用fetchedAt；组的排序锚点预先求值，配对性能语义等价，小规模来源排序退化也记录。

request-limits.ts共用文档20秒/图片120秒；图片期限含正文传输、字节校验和浏览器解码。ReaderResources初始并发1，先当前页；成功原字节的实测吞吐达到256KiB/s才使用原并发3，慢路径串行。原7页/64MiB缓存、16MiB单图协议、每页3次总尝试、取消/计时器/监听/Blob释放和有限明确到期重新解析不变。403与504不能自动等同到期。

161必要测试、lint、严格类型、最终生产构建和98生产回归通过，U06生产17项/168六语布局、真实配置14项和输入3项通过。用户授权原instabox节点47825测试部署在正常HTTPS/沙箱浏览器完成六源6章212页完整阅读、书架继续及实际ZIP；本机Chrome另完成动漫屋4页。ZIP原身份/源序/格式/长度/SHA及原浏览器响应、独立unzip/Pillow均通过。原节点/数据库配置/其他模型未改；原217页SSH资格保留其时段。

漫画柜8页真实expiresAt=2026-11-29T05:48:21.000Z；其他实测章无明确期限，无真实签名自然到期恢复、完整登录/付费限制或独立手机浏览器。A05/A06/Q02/Q07/Q08保持待验证，54/59。服务和私有测试管理员文件保留供查看，节点Key仅服务器内存，公共配置五类必要字段，真实Key/测试密码静态/证据精确扫描无泄漏。CBZ、云同步、关页后台、重启字节续传及正式生产发布后续。

[正式验收](../../../../../outputs/manga-final-20261122/正式验收.md)、[使用说明](../../../../../outputs/manga-final-20261122/使用说明.md)、[性能](../../../../../outputs/manga-final-20261122/性能基线.md)、[配置部署与回退](../../../../../outputs/manga-final-20261122/配置部署与迁移回退记录.md)、[来源](../../../../../outputs/manga-final-20261122/source-capabilities.json)、[validation](../../../../../outputs/manga-final-20261122/validation.json)。

## 2026-11-22 多语言聚合搜索

漫画正文使用明确的 `contentLanguage`，与界面 `lang` 分开。新入口默认跟随界面；用户可以单独选择正文语言，界面选择器再次切换语言时会重新路由正文搜索。旧 URL 含关键词、来源或页码但没有 `contentLanguage` 时仍按 `zh` 理解，旧中文历史、收藏、进度及本机来源设置保留原语义。

| 正文语言 | 注册的搜索来源 |
|---|---|
| `zh` | 原图库、动漫屋、读漫屋、如漫画、漫本、漫画柜及咚漫 `dongman` |
| `zh-TW` | 暂无；明确显示无经过验证的来源 |
| `ja` | `tonarinoyj`、`ganganonline`、`ganma` |
| `en`、`fr`、`ru` | `mangaplus`，分别过滤实际英文、法文、俄文作品 |

`eligibleSearchSources` 和客户端许可同时检查全局开关、本机开关、用户选择、正文语言及实际搜索适配器。界面繁简转换不修改正文语言。语言进入缓存与正在进行的请求键、搜索协议、URL、历史、返回位置及作品身份；旧 `zh` 身份键保持兼容。切换正文语言取消旧会话、重置分页，序列检查拒绝迟到响应。

新增 `createSearchOnlyMangaAdapters()` 使用同源 `POST /api/manga/search`，运行在 Next 的 Node 服务端；仅接受固定五个渠道和 `search`。服务端自行构造官网请求，不接收目标 URL。入口校验同源和全局权限，限制 4 个并发、每进程每分钟 120 个请求、15 秒整体期限、2 MiB 上游文档及 512 KiB 搜索结果；域名、路径、重定向、MIME、请求与响应字段均受限。入口在多进程部署中还应由现有反向代理统一施加流量限制，进程内限额不是集群限额。

搜索协议为 `freeanime-manga-search/v3`。原六个中文来源继续通过 `/api/manga/search-document` 及 `MANGA_NODE_URL` / `MANGA_NODE_KEY` 使用固定节点。该网关验证 v3 中文请求后转换到旧 `freeanime-manga-access/v2`，再将旧节点响应规范化到 v3；详情和图片节点协议仍为 v2。新增五源不要求专用节点 Key，`MANGA_SITE_ORIGIN` 沿用部署的公开 Origin；缺失旧节点配置不会阻止新渠道搜索。

咚漫仅解析真实搜索区域；となり以系列身份而非章节身份作为作品 ID，原站第 1 话是可用的源站入口。ガンガン对公开索引匹配，索引缓存 10 分钟；MANGA Plus 对三个官方书库分类建立每语言索引，缓存 5 分钟。索引按标题精确、前缀、包含、作者匹配排序后每页 24 部，数量不硬编码。GANMA 从公开 Next Flight 数据取首批结果，后续游标使用同版本官方 `searchByKeyword` Server Action；动态发现 Action ID，不执行上游脚本。宽泛匹配保留并提示，整页没有标题或作者直接匹配时报告匹配未验证。

MANGA Plus 的 Protobuf 错误分支单独处理。HTTP 200 + `Error.action=3` 显示 `region_unavailable / GEOIP_BLOCKING`；维护、限流、网络和解析错误分别显示，失败不会缓存成空书库。本轮出口三种语言均地区受限，实网未通过；成功分支只经过明确标记的受控契约测试。更换实际部署地区后应重跑官网实网验证，不使用镜像或代理绕过限制。

原六来源完整版本 1 配置和本机完整六来源顺序在读取时追加新渠道，原开关和顺序不改写；损坏或不完整配置继续拒绝。新渠道在注册、适配器、详情路由、节点操作校验和能力诊断中均无站内阅读、图片字节或 ZIP 能力。搜索卡片只提供源站作品入口，搜索通过不能解锁阅读和下载。

本轮行为测试与真实响应解析位于 `tests/manga/{multilingual,new-providers,restricted-search}.test.ts`；脱敏官网样本位于 `tests/manga/fixtures/multilingual/`。运行 `npm run test:manga`，并执行类型、受影响 ESLint 和生产构建。具体命中、无匹配、CORS、项目 API、浏览器、分页与环境限制见[交付报告](../../../../../outputs/manga-multilingual-20261122-swkn7emu/交付报告.md)，历史六源的先前验收不作为本轮实网成功的替代。
