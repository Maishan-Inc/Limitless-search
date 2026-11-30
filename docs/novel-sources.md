# 番茄小说搜索、正文与整本下载

## 搜索

首页选择“番茄小说”后，书名优先查询番茄公开搜索接口 `novel.snssdk.com/api/novel/channel/homepage/search/search/v1/`。小说版与听书、短视频版本按 `genre` 区分，只展示小说书目，同一作品 ID 去重。搜索失败时使用必应 RSS 索引兜底；有效的空结果不触发重复检索。作品 ID 和番茄官网作品链接直接查询作品，不经过搜索引擎。

全部作品、章节 ID 始终以字符串处理，避免 19 位 ID 在 JavaScript 数字转换时失真。

## 后台渠道配置

后台「设置 → 番茄小说」提供四项配置，保存后立即作用于新请求，无需重启 Go 后端：

- **启用番茄小说渠道**：控制本站的小说搜索、目录、正文和下载。关闭后前台显示关闭提示，服务端所有小说来源操作返回 `403`。
- **启用全文服务**：有兼容服务时启用；关闭后明确使用官网公开正文，即使环境变量配置了 API 也不会调用它。
- **全文服务 API 地址**：留空时回退到 `NOVEL_FULLTEXT_API_URL`。自填地址时，应同时填写对应令牌；不会将环境变量中另一个服务的令牌发送到新地址。
- **全文服务 API 令牌**：服务端秘密设置，后台读取时隐藏，留空保存保留原值；审计日志只记录 `[secret]`。

数据库中保存的 `novel.*` 配置优先于环境变量；环境变量只用于没有保存对应地址/令牌时的回退。对已有数据库迁移到异机服务时，建议直接在管理员后台成对更新 HTTPS 地址和对应令牌。

`GET /api/novels/config` 仅返回 `enabled` 和 `fullTextConfigured`，不暴露服务地址或令牌。前台根据配置显示渠道状态；目录中的官网试读标记在已配置全文服务时不再用来断言实际正文只有试读，实际返回的片段仍会明确标记。小说 JSON 接口不使用浏览器缓存，以便新请求及时采用设置。读取配置失败或配置损坏时返回 `503`，不会绕过管理员开关继续访问上游。

后台设置保存在项目原有 PostgreSQL `app_settings` 表中，使用 `novel.*` 键，无需手工迁移或修改现有设置。浏览器保存请求需具有管理员会话并来自同一站点。

管理员后台新增「番茄请求日志」，记录每次小说接口请求（搜索、目录、章节、字体、配置）的操作类型、查询词、作品/章节 ID、HTTP 状态码、结果数、耗时和请求时间。日志不保存正文、API Key 或完整请求 URL，默认保留 30 天，并支持按关键词、操作类型、失败状态筛选和分页。该日志包含用户提交的搜索词，管理员应按内部隐私规范限制访问。

## 正文服务

未配置独立正文服务时，保留官网公开正文和试读片段，片段仍在阅读器与 EPUB 中明确标记。

可对接 [fanqie-lite-api](https://github.com/Maicy0609/fanqie-lite-api)。本次实测版本为 `v0.2.0`，源码提交 `6d884304ed07c58fa04b2079690320bd77c5b3f2`，适配的协议是：

```http
GET /api/v1/chapters/full?book_id=作品ID&item_ids=章节ID,章节ID
Authorization: Bearer 服务令牌
```

响应必须是 `code: 0`，章节位于 `data.item_infos[章节ID]`，正文为已解码的 `content`。原目录标题优先取 `novel_data.title`，不以可能是推广文案的顶层标题替代章节标题。响应中若有作品或章节 ID，必须与请求相同。错误章节、缺失正文、未解码的私有区文字或密文不会作为完整章节保存；响应明确标注的片段保留片段状态。

在运行 Next.js 服务的环境中设置：

```dotenv
NOVEL_FULLTEXT_API_URL=http://127.0.0.1:18921
NOVEL_FULLTEXT_API_TOKEN=你的服务端令牌
```

根目录 Compose 将本机 `fanqie-lite-api v0.2.0` 定义为 `fanqie-fulltext` profile，默认 `docker compose up -d --build` **不会构建或启动**该服务，主站仍可使用官网公开正文/试读。要在同一 Docker 网络启动全文服务，向主站和服务端注入同一个密钥并显式启用 profile：

```bash
export FQ_API_TOKENS='由部署 Secret 管理器提供的长随机令牌'
export NOVEL_FULLTEXT_API_URL='http://fanqie-fulltext:18921'
export NOVEL_FULLTEXT_API_TOKEN="$FQ_API_TOKENS"
docker compose --profile fanqie-fulltext up -d --build
```

服务只 expose 内部端口，不绑定宿主机。为了便于首次接入，服务启动日志会显示 API Key；这等同于凭证明文，需限制日志读取权限并妥善保管，泄露后轮换令牌。可用 `docker compose --profile fanqie-fulltext logs fanqie-fulltext` 查看。没有全文需求时不要启用该 profile；主站始终可通过后台设置关闭全文功能。已运行过本地全文服务时，关闭容器请执行：

```bash
docker compose --profile fanqie-fulltext stop fanqie-fulltext
docker compose --profile fanqie-fulltext rm -f fanqie-fulltext
```

这会保留 `fanqie-fulltext-data` 数据卷；后台关闭全文开关本身只阻止主站调用，不会停止容器。

若全文服务运行在另一台机器，不启用上述 profile；将主站的 `NOVEL_FULLTEXT_API_URL` 设为该服务的 HTTPS 地址、`NOVEL_FULLTEXT_API_TOKEN` 设为对应 API Key。也可在管理员后台「设置 → 番茄小说」填写这两项。由于已保存的数据库设置优先于环境变量，现有站点迁移时建议直接在管理员后台更新地址和密钥。修改 Compose 环境变量后需重建/重启主站容器；后台设置保存后立即生效。跨机器明文 HTTP 不允许。

令牌仅由服务端作为 Bearer 请求头发送，不进入浏览器、不写入查询参数或下载清单。跨机器地址要求 HTTPS；HTTP 只允许回环地址或 Compose 内部的 `fanqie-fulltext` 服务名。拒绝 URL 中的用户名、密码、查询串和片段，也不跟随重定向。每批最多 20 章，单次响应最多 8 MB，60 秒超时。运行环境如果需要系统代理，应在启动 Node 时配置其代理支持，例如 Node 24+ 的 `NODE_USE_ENV_PROXY=1`，同时确保 `NO_PROXY` 包含本地 API 地址。

`fanqie-lite-api` 可按其 README 使用 `cargo run -p fqapi-server` 或 Docker 启动。它是独立上游服务，不是本项目附带的公共内容中转。软件许可证不等于小说的站内展示授权；公开部署前需确认所用内容的展示许可。POf-L 下载器目前公开的仓库主要用于发布和问题受理，不能直接当作一个对外提供正文的 API。

## 整本下载与续传

在 `web/limitless_search_web` 目录执行：

```bash
npm run download:novel -- \
  --book 7205966785126861880 \
  --expect 2772
```

CLI 与网站使用同一正文协议适配器，但 CLI 只读取运行命令的环境变量，不读取网站数据库里的后台设置；使用 CLI 时仍需单独设置 `NOVEL_FULLTEXT_API_URL` 和 `NOVEL_FULLTEXT_API_TOKEN`。`--expect` 是本次验收要求的精确章节数，目录数量不同会立即报错。可用 `--out /指定目录` 修改保存位置。

默认保存到仓库的 `downloads/fanqie/7205966785126861880/`，该目录已加入 Git 忽略：

- `book.json`：原始章节目录与作品信息。
- `chapters/章节ID.json`：每章的作品 ID、正文、标题和 SHA-256。
- `manifest.json`：期望章节数、完成数、缺章清单、最终文件摘要与状态。
- 完成后生成整本 TXT 和 EPUB，EPUB 与网站共用打包实现。

下载先核验首章、中间章和末章，再以每批 20 章的串行请求继续，批次间至少间隔 1 秒。只重试缺章，最多三轮；成功内容逐章原子保存。重新执行同一命令会校验缓存的作品、章节、标题和摘要后续传。只有全部章节通过校验且 EPUB 没有遗漏时，才将清单标记为 `complete` 并导出整本文件。片段、缺章、错误书目或空正文不能满足完成条件。

## 验证

```bash
cd web/limitless_search_web
npm run test:novel
npm run test:manga
npx tsc --noEmit
```

`test:novel` 默认运行小说解析、正文连接隔离、渠道配置和 EPUB 测试。数据库集成测试需要显式提供 `NOVEL_TEST_DATABASE_URL`，其数据库名必须为 `logs_v2_test_control`，且连接用户需要创建和删除测试数据库的权限。测试会创建随机命名的独立数据库，验证配置落库、令牌脱敏、渠道开关、官网降级、正文与 EPUB，以及配置损坏和读取失败；结束后删除该随机数据库，不改动业务数据库。未提供该环境变量时，数据库集成测试明确标记为跳过。

