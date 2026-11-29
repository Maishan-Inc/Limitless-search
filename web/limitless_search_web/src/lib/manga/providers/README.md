# 漫画适配器

沿用 `MangaAdapter` 的 `search / detail / catalog / chapterImages`，没有另建作品或章节模型。六个单源工厂及 `createMangaSourceAdapters()` 从 `@/lib/manga` 导出；联想用独立 `suggest()`，不会在完整搜索失败时调用联想或样本兜底。

```ts
import { createMangaSourceAdapters, createMangaNodeTransport, MangaSearchClient } from '@/lib/manga';
const adapters = createMangaSourceAdapters(); // 普通浏览器直接读取固定六源
const client = new MangaSearchClient({ adapters });
// 仅当调用方明确选择既有漫画节点：
const nodeSearchAdapters = createMangaSourceAdapters({ searchTransport: createMangaNodeTransport() });
// 节点目前只承担 search；detail/catalog/chapterImages 仍直接读取源站。
// 分别使用 operationAccessPaths，不能把节点搜索能力套用于章节或图片。
const provider = adapters[0];
const context = { signal: new AbortController().signal };
const result = await provider.search({ keyword: '史莱姆', pagination: { kind: 'page', page: 1 } }, context);
if (result.pagination.next) await provider.search({ keyword: '史莱姆', pagination: result.pagination.next }, context);
// itemId / chapterId 为原始规范路径，包含原站身份；不要只传标题。
const item = await provider.detail(result.items[0], context);
const catalog = await provider.catalog(item, { kind: 'page', page: 1 }, context);
const chapter = catalog.sections.flatMap(section => section.chapters)[0];
const pages = await provider.chapterImages(chapter, context);
```

`adapter.ts` 仅调度请求；`parsers.ts` 解析 HTML 数据树；`data.ts` 静态处理 JSON、压缩与加密数据；`normalize.ts` 规范化身份、地址、顺序和完整性。解析函数独立导出，可对保存响应验证。parse5 不创建浏览器文档，不加载资源；不执行 `eval`、源站脚本或事件属性，不把外部 HTML 插入页面。

分页返回实际链接构成的 cursor，适配器只接受本实例此前观察到、与关键词关联的链接。图库与动漫屋完整搜索参数保持既有协议；读漫屋使用 POST 表单 `k`，2–12 UTF-16 字符限制与源站 JS 一致，不截断。漫画柜联想复现旧 `escape()` 的 `%uXXXX`；它的空联想不影响完整搜索。漫画柜非空联想按原脚本明确的 t/u/s/a 字段解析；当前真实响应仍只有空数组，非空行为仅经过契约测试，不冒充实测通过。

五源详情和目录以及 18/4/57/7/13 页样本已解析验证。完整解析器计数为 **4/6**：图库、动漫屋、漫本、漫画柜。读漫屋只取得搜索真实样本，详情、加载更多和 XOR 解码为代码/契约实现，未通过真实样本验证；如漫画只有空搜索与错误样本，有结果搜索模板仍待验证。漫本完整搜索样本的 7 项均未直接匹配“史莱姆”，返回匹配未验证警告；联想过滤后为 0 项，不冒充精确命中。

图库与动漫屋签名地址标记 temporary，源站未声明的有效期保持未知。漫画柜按公开 config 声明的第一个 CDN 主机生成地址，保留 `sl` 参数及 `e` 有效期；不自动切换主机或入口域名。漫本按 PageIndex/Images 的双页批次保留原页序，只有 IsEnd 且页序连续时完整；PreloadImages 不当作正式页。读漫屋加载更多失败会抛出结构化错误，不把初始目录报告完整。如漫画 source_id=12 的相对加密图片字节尚不支持，明确 UNAVAILABLE。

`SOURCE_PARSER_EVIDENCE` 的 controlled_test 证据只描述解析；不能授予真实浏览器 capability。2026-11-15 本地 Chrome 156 从 `http://127.0.0.1:47826` 实测搜索和目录均 0/6 可读，**真实来源闭环 0/6**。详情、阅读与下载不能据此称为可用。

测试：在 Web 目录运行 `npm run test:manga`。真实样本、来源、哈希、日期及结果见仓库 `outputs/manga-adapters-20261115/`；合成错误样本只在测试中。样本目录不属于 public，不会被线上请求读取。

2026-11-16 续接：空结果只按搜索摘要判定，简介/推荐文字不能覆盖命中；章节分组跳过空白节点，保留单话、番外篇和单行本，跨作品目录或未知章节路径明确报错。文本流读取最多 2 MiB，超限立即取消；正文请求拒绝自动重定向。漫本“蓬莱仙诗”联想真实响应经匹配过滤为 1 项，原始 ID、Url 和 LastPart 字段已核验。漫画柜拼音查询 shilaimu 仍为 []，非空 t/u/s/a 使用原脚本契约测试。

## 2026-11-16 既有节点完整数据与历史验收

`createMangaSourceAdapters({ nodeTransport: createMangaNodeTransport() })` 使搜索、详情、目录、章节和 imageBytes 经同源入口/既有节点；`searchTransport` 保留只搜索的兼容用途。`adapter.imageBytes(image,context)` 只允许已获取章节中的页，节点自行从源解析地址，不接收客户端图片URL。可通过显式 mediaTransport 单独验证源CDN媒体路径，失败不会自动切换。解析器源码通过 node-backend.ts 构建进既有Docker节点，不另建模型。

当前：解析器5/6、真实来源闭环4/6。图库18页、动漫屋4页、读漫屋10页、漫画柜13页从搜索命中到目录、本站字节和全部解码通过。如漫画独立57页通过但搜索为空；漫本源图片节点403、浏览器直读失败。漫画柜源生成的第2页在源站浏览器也404，不宣称分页访问通过；图库/动漫屋第2页已实测，漫本新观察到page=2并已沿用原合同接入，尚未重跑真实第二页。所有实际证据见 outputs/manga-node-extension-20261116。


## 当前最终验收

解析器6/6、代表性真实来源闭环6/6（各origin单独记录），统一模型与四项操作未重建。固定www.rumanhua.org搜索请求仅需已验证的移动User-Agent即得到7条正结果；源站生成/search/{关键词}/{页码}，分页由此前观察的cursor驱动，第2页实际通过。没有替换到m域、执行源重定向代码、使用旧search.ashx或JSONP作为结果。

六源完整章分别18/4/10/57/80/13页，全部取得HTTP图片字节并成功浏览器解码。漫本和如漫画的当前闭环发生于本机普通Next网页，原Instabox既有失败不会因本机成功而被覆写。分页404、未知签名期限、未经验证的联想非空样本及ZIP产品状态独立记录。运行使用nodeTransport复用已批准节点；searchTransport仅搜索模式仍保持兼容。证据见outputs/manga-source-access-fixes-20261116/六源最终验收.md。

## 新增五个搜索来源（2026-11-22）

原 `createMangaSourceAdapters()` 仍返回原六个完整适配器。新增 `createSearchOnlyMangaAdapters()` 只提供搜索方法，浏览器经 `/api/manga/search` 读取受限服务端解析后的模型；`restricted-search-server.ts` 不从浏览器 barrel 导出。五个纯解析器分开保存在 `dongman.ts`、`tonarinoyj.ts`、`ganganonline.ts`、`ganma.ts`、`mangaplus.ts`。

- 咚漫：`/search?keyword=…`，只解析 `.card_wrap.search` 下的结果，忽略排行榜。`titleNo` / `title_no` 统一为稳定数字作品 ID，冲突 ID 拒绝。正文 `zh`。
- となり：`/search?q=…`，只解析搜索结果系列；封面内的系列 ID 与第一话 ID 分开。同名正篇、番外、原稿大全保留各自身份。真实无匹配页虽然 HTTP 404，只有关键词和无作品结构都一致时才认作空结果。正文 `ja`。
- ガンガン：`/search` 的公开 Next 数据是作品索引；当前 `keyword` 参数没有使该索引缩减，采用完整索引缓存及本地匹配。索引含真实作者时支持作者匹配，不猜测作者。正文 `ja`；缓存 10 分钟，筛选后 24 项分页，不依赖历史的 697 数量。
- GANMA：`/web/search?keyword=…` 的公开 Flight 搜索连接给出作品 UUID、alias、作者、封面、总数及游标。分页从该页官方 chunk 发现 `searchByKeyword` 的 Action 引用后 POST 同一搜索页。封面保留当前原签名 URL，缓存失效后重新请求；不做长期签名有效承诺。正文 `ja`，宽泛匹配说明及 `SEARCH_MATCH_UNVERIFIED` 沿用实际匹配规则。
- MANGA Plus：官方 `jumpg-webapi.tokyo-cdn.com/api/title_list/all_v3`，使用 `lang/clang=eng|fra|rus`，对应枚举 `0|2|5`。三个官方分类完整取得后才缓存；严格按作品 `language` 过滤。正文 `en/fr/ru`，不注册中文或日文。Protobuf HTTP 200 的地区错误与成功分支分开，本轮三语言实网均 `GEOIP_BLOCKING`。

全部作品、作者、封面及源站地址来自实际解析；缺失字段不补造。新来源的详情、站内阅读、章节图片和 ZIP 必须另行适配、遵守源站访问范围并逐项完成项目浏览器验证。真实样本来源、脱敏规则及哈希见 `tests/manga/fixtures/multilingual/README.md`；[本輪完整验收](../../../../../../outputs/manga-multilingual-20261122-swkn7emu/交付报告.md) 区分命令行、浏览器直读和项目同源访问。
