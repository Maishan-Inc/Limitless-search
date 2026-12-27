# 番茄小说搜索、正文与整本下载

## 搜索

首页选择“番茄小说”后，书名优先查询番茄公开搜索接口 `novel.snssdk.com/api/novel/channel/homepage/search/search/v1/`。小说版与听书、短视频版本按 `genre` 区分，只展示小说书目，同一作品 ID 去重。搜索失败时使用必应 RSS 索引兜底；有效的空结果不触发重复检索。作品 ID 和番茄官网作品链接直接查询作品，不经过搜索引擎。

全部作品、章节 ID 始终以字符串处理，避免 19 位 ID 在 JavaScript 数字转换时失真。

## 后台渠道配置

后台「设置 → 番茄小说」提供四项配置，保存后立即作用于新请求，无需重启 Go 后端：

- **启用番茄小说渠道**：控制本站的小说搜索、目录、正文和下载。关闭后前台显示关闭提示，服务端所有小说来源操作返回 `403`。
- **启用全文服务**：默认开启。关闭后只使用官网公开正文和试读，不再调用全文 API。
- **全文服务 API 地址**：留空时回退到 `NOVEL_FULLTEXT_API_URL`。自填地址时，应同时填写对应令牌；不会将环境变量中另一个服务的令牌发送到新地址。
- **全文服务 API 令牌**：服务端秘密设置，后台读取时隐藏，留空保存保留原值；审计日志只记录 `[secret]`。

后台保存的开关和自定义地址优先。迁移到异机服务时，请在后台成对更新 HTTPS 地址和对应令牌。切回内置服务时，清空后台地址即可恢复使用同机密钥，保留的远程令牌不会覆盖它。

`GET /api/novels/config` 仅返回 `enabled` 和 `fullTextConfigured`，不暴露服务地址或令牌。前台根据配置显示渠道状态；目录中的官网试读标记在已配置全文服务时不再用来断言实际正文只有试读，实际返回的片段仍会明确标记。小说 JSON 接口不使用浏览器缓存，以便新请求及时采用设置。读取配置失败或配置损坏时返回 `503`，不会绕过管理员开关继续访问上游。

后台设置保存在项目原有 PostgreSQL `app_settings` 表中，使用 `novel.*` 键，无需手工迁移或修改现有设置。浏览器保存请求需具有管理员会话并来自同一站点。

管理员后台新增「番茄请求日志」，记录每次小说接口请求（搜索、目录、章节、字体、配置）的操作类型、查询词、作品/章节 ID、HTTP 状态码、结果数、耗时和请求时间。日志不保存正文、API Key 或完整请求 URL，默认保留 30 天，并支持按关键词、操作类型、失败状态筛选和分页。该日志包含用户提交的搜索词，管理员应按内部隐私规范限制访问。

## 正文服务

未配置独立正文服务时，保留官网公开正文和试读片段，片段仍在阅读器与 EPUB 中明确标记。

默认编排从 GHCR 拉取基于 [fanqie-lite-api v0.2.0](https://github.com/Maicy0609/fanqie-api-collection/tree/927806e35eaea8b44af5576a910414a8764e0e22) 构建的独立服务镜像。主站通过以下接口获取正文。

```http
GET /api/v1/chapters/full?book_id=作品ID&item_ids=章节ID,章节ID
Authorization: Bearer 服务令牌
```

响应必须是 `code: 0`，章节位于 `data.item_infos[章节ID]`，正文为已解码的 `content`。原目录标题优先取 `novel_data.title`，不以可能是推广文案的顶层标题替代章节标题。响应中若有作品或章节 ID，必须与请求相同。错误章节、缺失正文、未解码的私有区文字或密文不会作为完整章节保存；响应明确标注的片段保留片段状态。

### Docker Compose 部署

在项目根目录执行以下命令即可启用本机全文服务。默认从 GHCR 拉取主站和独立全文服务镜像。

```bash
docker compose up -d --pull always
docker compose ps
curl -fsS http://localhost:3200/api/novels/config
```

默认有三个服务处于 `healthy` 状态。新站点的配置接口返回 `{"enabled":true,"fullTextConfigured":true}`。`fullTextConfigured` 表示主站已配置全文连接，容器的 `/healthz` 只检查进程是否响应。两者都不能保证上游能提供每一章的完整内容。

主站通过 `http://fanqie-fulltext:18921` 访问独立服务，宿主机无需开放端口 `18921`。全文容器首次启动时生成随机令牌，保存在 `fanqie-fulltext-auth` 卷中。主站只读挂载该卷，启动日志不输出令牌。全文服务的其他数据保存在 `fanqie-fulltext-data` 卷中。升级时请保留这些卷及数据库卷。

- **只关闭调用**时，在后台「设置 → 番茄小说」关闭「启用全文服务」并保存。再次启用同一开关即可恢复，容器始终运行。
- **停止并移除本机全文容器**时，使用下面的轻量版命令。需要 Docker Compose 2.24.4 或更新版本。若想仅使用官网公开正文，请移除旧的全文环境变量，并关闭后台全文开关或清空已保存的地址。

```bash
docker compose -f docker-compose.yml -f docker-compose.lite.yml up -d --pull always --remove-orphans
```

轻量版只启动数据库和主站。`--remove-orphans` 会移除本项目中未在合并后编排中定义的容器，保留数据卷。后续更新时继续使用这条命令，或按[主编排文件](../docker-compose.yml)的说明设置 `COMPOSE_FILE`。

**恢复本机服务**时，取消轻量版 `COMPOSE_FILE` 设置，移除旧版使用的 `NOVEL_FULLTEXT_API_URL`、`NOVEL_FULLTEXT_API_TOKEN` 和 `FQ_API_TOKENS`，再执行 `docker compose up -d --pull always`。在后台将 API 地址留空，打开小说渠道和全文服务两个开关并保存。数据库中曾关闭的开关不会被升级自动开启。

**使用异机服务**时，选择轻量版，保留全文开关，在后台成对设置远程 HTTPS 地址和令牌。也可将 `NOVEL_FULLTEXT_API_URL` 和 `NOVEL_FULLTEXT_API_TOKEN` 通过部署平台注入主站，后台地址留空，再执行轻量版启动命令。不要把令牌写入 Git。

### 独立运行 Next.js 或命令行工具

如果 Next.js 或命令行工具和独立 API 直接运行在同一宿主机上，可以在运行环境中设置以下两项。默认 Compose 只提供容器内网地址，宿主机无法直接使用下例访问该容器。

```dotenv
NOVEL_FULLTEXT_API_URL=http://127.0.0.1:18921
NOVEL_FULLTEXT_API_TOKEN=你的服务端令牌
```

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

