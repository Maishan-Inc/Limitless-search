# 无线搜索

**简体中文** | [繁體中文](README_zh-TW.md) | [English](README_en.md) | [日本語](README_ja.md) | [Русский](README_ru.md) | [Français](README_fr.md)

无线搜索 是一个高性能的开源网盘资源搜索工具，由Freeanime.org与Maishan Inc开发。

## 🌐 在线访问

**在线体验地址：** [https://search.freeanime.org](https://search.freeanime.org)

**新版本测试地址：** [https://search-bate.freeanime.org](https://search-bate.freeanime.org)

**2.0 版本新增功能：**
- 保留 Next.js 前端/管理端 + Go 搜索后端双服务架构
- 新增 PostgreSQL，用于保存安装状态、管理员账号、会话、排行榜草稿与全部业务配置
- 新增 `/install` 安装向导：开源协议确认、环境检查、管理员账号和自定义后台地址配置
- 新增管理员 Settings 配置中心，可视化配置 AI API、人机验证、提示词、排行榜自动任务和核心运行参数
- 业务配置不再依赖 `.env`，Docker 仅保留端口、数据库连接等基础设施配置

> limitless-search 2.0 版本后采用 BYCC4，版权归 Maishan Inc. 所有。

## 📸 界面预览

<table>
  <tr>
    <td><img src="img/1.jpg" alt="主页" width="400"/></td>
    <td><img src="img/2.jpg" alt="底部" width="400"/></td>
  </tr>
  <tr>
    <td><img src="img/3.jpg" alt="人机验证页面" width="400"/></td>
    <td><img src="img/4.jpg" alt="搜索中" width="400"/></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="img/5.jpg" alt="展示资源" width="400"/></td>
  </tr>
</table>

## 🆕 版本更新（2026-07-05）

- 根目录 Docker Compose 默认启动 PostgreSQL、主站和番茄独立全文服务
- 首次访问 `/install` 完成安装后，再进入自定义管理员后台地址
- AI、人机验证、提示词、排行榜和核心运行参数统一在后台 Settings 中配置
- 管理员登录页仅通过安装时设置的后台地址访问

## 漫画统一搜索

- 主页选择“漫画”后，同名作品合并为一张封面卡片，准确匹配和有封面的作品优先显示。
- 点击作品进入详情后选择线路，章节目录完整展示，章节入口仅显示名称。漫画搜索结果一次展示，取消结果分页。
- 管理员在 Settings 的漫画配置中设置“前台线路名称”，可填写“线路一”“学校”等；留空使用默认线路编号。前台隐藏实际来源名称、空渠道及渠道错误。
- 管理员后台新增“漫画搜索日志”，保存搜索词、实际渠道查询词、返回作品、耗时和失败原因。日志默认保留 7 天，支持设置 1–365 天，到期自动删除；修改期限同时应用于已有日志。

使用 Cloudflare Under Attack 或 HTTPS 反向代理时，在私有 `.env` 内设置 `MANGA_SITE_ORIGIN=https://search.example.org`，替换为浏览器实际访问的公开来源。网页与站内 API 必须同源。变更后重建主站容器。详见 [漫画统一搜索、Cloudflare 部署和故障排查](docs/manga-unified-search.md)。

## 番茄小说

在首页搜索类型中选择“番茄小说”，输入书名即可查看封面、作者、简介和章节目录。书名检索优先使用番茄公开搜索接口，过滤听书、短视频版本，接口失败时回退到必应公开索引。也可以粘贴番茄官网作品链接或作品 ID，直接读取作品。

选择章节后可在站内预览正文。下载 EPUB 时可选单章、章节范围或全书可读章节，生成期间可取消。文件内含目录和离线阅读所需的字体。官网仅开放片段的章节会标记为“官网试读片段”，没有公开正文的章节会列在导出文件的未收录清单中。

后台「设置 → 番茄小说」可启停渠道与全文服务，配置单机/异机全文 API 地址和令牌，令牌仅在服务端使用。管理员后台新增「番茄请求日志」，查看搜索、目录、章节、字体和配置请求的状态与耗时；不保存正文、密钥或完整 URL，默认保留 30 天。未配置全文服务时保留官网公开正文与试读模式。站内阅读和 CLI 整本下载共用正文适配器；命令行下载需在执行环境中配置 API 变量，支持逐章校验、断点续传和缺章重试，全部章节齐备后生成 TXT、EPUB。配置与下载见[小说来源与整本下载说明](docs/novel-sources.md)。

## 🌍 多语言支持

以下地区的语言实现 **100% 翻译**：

| 国家/地区 | 语言 | 文档 |
|-----------|------|------|
| 🇨🇳 中国 | 简体中文 | [README.md](README.md) |
| 🇹🇼 中国台湾 | 繁體中文 | [README_zh-TW.md](README_zh-TW.md) |
| 🇭🇰 中国香港 | 繁體中文 | [README_zh-TW.md](README_zh-TW.md) |
| 🇺🇸 美国 | English | [README_en.md](README_en.md) |
| 🇯🇵 日本 | 日本語 | [README_ja.md](README_ja.md) |
| 🇷🇺 俄罗斯 | Русский | [README_ru.md](README_ru.md) |
| 🇫🇷 法国 | Français | [README_fr.md](README_fr.md) |

> 需要更多语言？请提交 [Issues](https://github.com/Maishan-Inc/Limitless-search/issues)

## 🚀 快速部署

### 使用 Docker Compose（推荐）

1. 克隆项目文件

```bash
# HTTPS
git clone https://github.com/Maishan-Inc/Limitless-search.git

# SSH
git clone git@github.com:Maishan-Inc/Limitless-search.git

# GitHub CLI
gh repo clone Maishan-Inc/Limitless-search
```

2. 进入项目目录

```bash
cd Limitless-search
```

3. 启动完整版（默认）

```bash
docker compose up -d --pull always
docker compose ps
```

默认启动 `postgres`、`fanqie-fulltext` 和 `limitless-search`。主站和全文服务直接拉取 GHCR 预构建镜像，支持 `linux/amd64` 和 `linux/arm64`。全文服务自动生成内部密钥，主站通过容器网络连接，无需手动配置令牌或启用 profile。只需向用户开放主站端口 `3200`。

4. 打开安装向导

- 安装页面：http://localhost:3200/install
- Web 界面：http://localhost:3200
- Go 后端：默认仅在容器内部通过 `http://127.0.0.1:8888` 访问，不直接暴露到宿主机

首次安装会自动写入推荐搜索源配置：82 个 Telegram 频道和 53 个搜索插件。后续可在管理员后台 Settings 中可视化修改。

### 开启和关闭番茄全文服务

**临时关闭调用**时，在后台「设置 → 番茄小说」关闭「启用全文服务」并保存。主站立即改用官网公开正文和试读，搜索和目录仍可用。容器继续运行，重新开启开关即可恢复调用。

**关闭本机全文容器**时，使用下面的轻量版命令，只启动数据库和主站。需要 Docker Compose 2.24.4 或更新版本。若配置过远程服务且不再使用，请同时关闭后台全文开关或移除对应连接配置。

```bash
docker compose -f docker-compose.yml -f docker-compose.lite.yml up -d --pull always --remove-orphans
```

`--remove-orphans` 会移除同一 Compose 项目中未在当前编排定义的容器，保留数据卷。后续更新请沿用轻量版命令。若想一直使用轻量版，可在 Linux 或 macOS 的项目根目录 `.env` 中设置 `COMPOSE_FILE=docker-compose.yml:docker-compose.lite.yml`。Windows 将两个文件名之间的 `:` 换为 `;`。

**恢复完整版**时，移除上述 `COMPOSE_FILE` 设置和旧的全文环境变量，执行 `docker compose up -d --pull always`。确认后台的「启用番茄小说渠道」和「启用全文服务」均已开启。使用内置连接时，将后台 API 地址留空。

**改用远程服务**时，使用轻量版，在后台开启全文服务并填写远程 HTTPS 地址和配套令牌。也可通过部署平台向主站注入 `NOVEL_FULLTEXT_API_URL` 和 `NOVEL_FULLTEXT_API_TOKEN`。后台保存的地址优先。

详见[编排文件中的中文说明](docker-compose.yml)和[全文服务部署与检查](docs/novel-sources.md#docker-compose-部署)。能否读取完整章节取决于上游实际返回的内容。

### 查看日志和停止服务

```bash
docker compose logs -f
# 仅查看本机全文服务日志
docker compose logs -f fanqie-fulltext
# 停止服务并保留数据卷
docker compose down
```

### Docker 部署更新（推荐）

```bash
cd Limitless-search
git pull --ff-only
# 完整版。轻量版用户请沿用上方轻量版命令或配置 COMPOSE_FILE。
docker compose up -d --pull always
```

已有数据库中的后台开关会保留。旧版同机部署如需改用自动密钥，请在更新前同时移除原来的 `FQ_API_TOKENS`、`NOVEL_FULLTEXT_API_URL` 和 `NOVEL_FULLTEXT_API_TOKEN`。请勿执行 `docker compose down -v`，该命令会删除数据库及其他数据卷。

### GHCR 镜像和本地构建

| 服务 | 默认镜像 |
| --- | --- |
| 主站（Web 和 Go） | `ghcr.io/maishan-inc/limitless-search:latest` |
| 独立全文服务 | `ghcr.io/maishan-inc/limitless-search:fanqie-v0.2.0` |

推送到 `main` 会在两种架构的测试通过后更新 `latest` 和 `sha-<完整提交号>`。在已发布的主站提交上推送 `vX.Y.Z` 标签会为同一镜像添加 `X.Y.Z` 和 `vX.Y.Z` 标签。可在部署目录的 `.env` 中设置 `LIMITLESS_IMAGE_TAG` 固定主站版本。切换版本前先备份数据库。

[GHCR 包页面](https://github.com/orgs/Maishan-Inc/packages/container/package/limitless-search)由组织管理。首次创建包后如为私有，包管理员需在 Package settings 中将可见性设为 Public，后续推送沿用该设置。

独立全文服务使用 [fanqie-lite-api v0.2.0 对应源码](https://github.com/Maicy0609/fanqie-api-collection/tree/927806e35eaea8b44af5576a910414a8764e0e22)，采用 GPL-3.0。发布的全文镜像在 `/usr/share/doc/fqapi-server/` 下提供 LICENSE、NOTICE 和对应的源码归档 `source.tar.gz`。

需要本地开发、定制前端公开的 `NEXT_PUBLIC_SOLANA_RPC_URL` 或首次发布时，可在源码目录使用以下覆盖文件。公开的 RPC 地址请勿包含私密凭据。

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

## 🔧 2.0 配置方式

业务配置保存在 PostgreSQL，可在管理员后台 Settings 中维护。默认部署已自动连接同机全文服务，以下全文相关环境变量均为可选项。

| 环境变量 | 描述 | 默认值 |
|----------|------|--------|
| `DATABASE_URL` | PostgreSQL 连接串 | `postgres://limitless:limitless@postgres:5432/limitless_search?sslmode=disable` |
| `LIMITLESS_DB_PASSWORD` | Compose 共用的 PostgreSQL 密码。首次部署建议使用独立的随机十六进制值，旧库需先同步轮换数据库角色密码 | 兼容原配置 |
| `PROXY` | Telegram 和使用共享客户端的搜索插件的代理。后台非空配置优先 | 空 |
| `TELEGRAM_REQUEST_TIMEOUT_SECONDS` | Telegram 频道单次请求超时（1–60 秒） | 10 |
| `MANGA_SITE_ORIGIN` | 漫画、后台写入、登录及搜索验证使用的站点公开来源，例如 `https://search.example.org`，含非默认端口，不带路径 | 空 |
| `MANGA_PROXY` | 漫画 HTTP(S) 代理。显式设为空可让漫画直连 | 继承 `PROXY` 中的 HTTP(S) 代理 |
| `MANGA_NODE_URL`、`MANGA_NODE_KEY` | 可选的外部 HTTPS 漫画节点及其专用密钥。外接时一并配置 `MANGA_SITE_ORIGIN` | 内置回环节点，自动生成密钥 |
| `LIMITLESS_WEB_BIND` | 宿主机 Web 端口绑定地址 | `0.0.0.0` |
| `PORT` | Go 后端监听端口 | `8888` |
| `WEB_PORT` | Next.js 前端监听端口 | `3200` |
| `NEXT_PUBLIC_API_BASE` | 前端请求同容器 Go 后端的地址 | `http://127.0.0.1:8888` |
| `NOVEL_FULLTEXT_API_URL` | 全文服务地址，异机地址必须使用 HTTPS | 完整版 `http://fanqie-fulltext:18921`，轻量版留空 |
| `NOVEL_FULLTEXT_API_TOKEN` | 站点调用全文服务的 API 令牌 | 同机自动读取，远程需单独提供 |
| `FQ_API_TOKENS` | 本机全文服务接受的额外令牌，多个用逗号分隔 | 空 |
| `FQ_MAX_CONCURRENCY` | 本机全文服务并发请求上限 | `60` |

安装完成后进入管理员后台 Settings，可配置：

- 番茄小说：启停渠道/全文获取、配置全文 API 地址和密钥；在「番茄请求日志」检索请求状态、查询词与耗时，默认保留 30 天。
- AI API：OpenAI 兼容 Base URL、模型、API Key、搜索建议开关
- 人机验证：none、Cloudflare Turnstile、hCaptcha 的站点密钥与服务端密钥
- 提示词：AI 搜索建议、年度/月度/日榜、审核、打分、翻译、校验提示词
- 排行榜自动任务：启用开关、导航入口、运行时间、时区、启动时执行、同步 Token、数据目录
- 核心运行参数：TG 频道、启用插件、代理、缓存、异步插件参数、管理员后台地址

> 根目录 Compose 仅发布 Web 端口 `3200`。生产环境建议通过 HTTPS 反向代理访问，并限制外部对源站端口的直接访问。Go 后端、数据库及全文服务应保留在私有网络。

### 本地开发更新

```bash
cd Limitless-search

git pull
```

> 如果你修改过本地代码，请先备份或使用 git stash 保存改动。

## ⚙️ 配置说明

### 运行时环境变量

完整环境变量说明见上文「2.0 配置方式」。主站的全文 API 地址和令牌可由部署平台以 Secret 注入，也可在安装完成后由管理员从「设置 → 番茄小说」配置；不要把密钥提交到 Git。

### 搜索源配置

系统内置推荐搜索源，首次安装自动写入 PostgreSQL：

- 默认 TG 频道：82 个
- 默认搜索插件：53 个
- 后端在数据库尚未初始化时也会使用同一套默认源兜底，保证 `docker compose up -d --pull always` 后可直接完成安装和搜索

如需添加频道、禁用插件或配置代理，请进入管理员后台 Settings 的核心运行参数中修改。

### 代理配置（可选）

在「设置 → 核心运行参数 → 搜索代理地址」填写 HTTP、HTTPS 或 SOCKS5 地址，保存后重启主站。后台留空时使用 `PROXY`，两处均为空则直连。支持共用客户端的插件和 Telegram 会走此代理。配置 `MANGA_PROXY` 可单独控制漫画的代理。番茄正文和使用独立客户端的插件有各自的连接路径。

默认编排会启动番茄正文服务和内置漫画节点，并启用 11 个漫画搜索来源。六个传统漫画来源提供目录和阅读接口，其余五个来源按所支持的语言提供搜索。管理员可在漫画搜索日志查看真实响应，也可查询 `GET /api/admin/manga/health` 查看最近 24 小时内每个来源的观察状态。健康检查不会主动重复访问来源。

- 使用根目录完整版或轻量版 Compose 时，`127.0.0.1:7890`、`http://localhost:7890` 或 `socks5://[::1]:7890` 自动指向宿主机。省略协议时使用 HTTP。也可直接填写 `socks5://host.docker.internal:7890`。请根据实际协议和端口修改。
- Linux 宿主机上的代理应监听容器可达的网桥地址，防火墙仅对受信任的容器网段放行。只监听回环地址时，桥接容器通常无法连接。请勿将代理端口开放到公网。
- 非容器部署仍使用本机回环地址。明确填写的局域网 IP 和独立服务名保持原样。
- 首次升级需按当前使用的编排模式拉取镜像并重新创建主站容器，以应用宿主机映射。之后只改后台地址可执行 `docker compose restart limitless-search`。修改环境变量需重新创建容器。

### 人机验证和部署安全

在「设置 → 人机验证」选择 Cloudflare Turnstile 或 hCaptcha，并配置同一站点的公开密钥和服务端密钥。请先在验证服务商处登记实际域名。保持 `none` 时搜索和管理员登录不弹验证。会员快捷登录继续使用 OAuth 提供方的验证策略。

启用后，网盘、漫画和番茄小说每次提交搜索先验证一次。验证成功后，站内签发有效期 5 分钟的凭证，绑定搜索类型、关键词及当前服务商和站点密钥，每个漫画来源只能使用一次。同次网盘搜索的 AI 建议在开启验证要求后单独计次。阅读和目录不重复弹窗。验证页所示 IP 和地区取决于接入层传入的信息，缺失时显示未知。

生产环境应由可信反向代理覆盖来访 IP 和地区头，按实际负载限制验证、搜索、登录和 AI 请求频率。部署在反向代理后时，确认漫画请求的公开来源与 `MANGA_SITE_ORIGIN` 一致。新装建议在根目录私有 `.env` 中设置随机的 `LIMITLESS_DB_PASSWORD`，使用十六进制字符可避免连接串中保留字符的解析问题。已有数据卷不会因修改这个变量而自动更换数据库密码，需先备份并安排同步轮换。限制数据库、配置、日志和备份的访问，定期检查搜索日志保留期限。

## 📁 项目结构

```
.
├── docker-compose.yml          # 默认完整版编排
├── docker-compose.lite.yml     # 关闭本机全文容器的轻量版覆盖文件
├── README.md                   # 项目说明文档
├── backend/
│   └── limitless_search/       # 后端服务
│       ├── Dockerfile
│       ├── main.go
│       ├── api/                # API 处理
│       ├── config/             # 配置管理
│       ├── model/              # 数据模型
│       ├── plugin/             # 搜索插件
│       └── docs/               # 文档
└── web/
    └── limitless_search_web/   # Web 前端
        ├── Dockerfile
        ├── .env.example        # 本地开发环境变量示例
        └── src/                # 源代码
```

## 🌐 支持的网盘类型

- 百度网盘 (`baidu`)
- 阿里云盘 (`aliyun`)
- 夸克网盘 (`quark`)
- 天翼云盘 (`tianyi`)
- UC网盘 (`uc`)
- 移动云盘 (`mobile`)
- 115网盘 (`115`)
- PikPak (`pikpak`)
- 迅雷网盘 (`xunlei`)
- 123网盘 (`123`)
- 谷歌云盘 (`google`)
- 磁力链接 (`magnet`)
- 电驴链接 (`ed2k`)

## 📖 API 文档

### 搜索接口

**POST /api/search**

```bash
curl -X POST http://localhost:8888/api/search \
  -H "Content-Type: application/json" \
  -d '{"kw": "xxxxx"}'
```

**GET /api/search**

```bash
curl "http://localhost:8888/api/search?kw=xxxxx"
```

### 健康检查

```bash
curl http://localhost:8888/api/health
```

## 🔧 常见问题

### 1. 如何添加新的 TG 频道？

进入管理员后台 Settings，修改核心运行参数中的 TG 频道列表并保存。保存后重启 `limitless-search` 容器让 Go 后端重新读取 PostgreSQL 配置。

### 2. 如何启用/禁用插件？

进入管理员后台 Settings，修改核心运行参数中的启用插件列表并保存。保存后重启 `limitless-search` 容器。

### 3. 搜索结果为空？

- 检查网络连接是否正常
- 如果在中国大陆，可能需要配置代理访问 Telegram
- 检查 TG 频道名称是否正确

### 4. 如何配置代理？

在「设置 → 核心运行参数」填写代理地址并保存，详见[代理配置](#代理配置可选)。

## 📄 许可证

[![CC BY-NC 4.0](https://licensebuttons.net/l/by-nc/4.0/88x31.png)](https://creativecommons.org/licenses/by-nc/4.0/)

本项目采用 [CC BY-NC 4.0 (署名-非商业性使用 4.0 国际)](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hans) 许可证。

您可以自由地：
- **分享** — 在任何媒介以任何形式复制、发行本作品
- **演绎** — 修改、转换或以本作品为基础进行创作

惟须遵守下列条件：
- **署名** — 您必须给出适当的署名，提供指向本许可证的链接，同时标明是否（对原始作品）作了修改
- **非商业性使用** — 您不得将本作品用于商业目的

## 🔗 相关链接

- [CMS 快捷登录、OAuth2/OIDC 接入与用户管理](docs/oauth-login.md)
- [后端详细文档](backend/limitless_search/docs/README.md)
- [插件开发指南](backend/limitless_search/docs/插件开发指南.md)
- [系统设计文档](backend/limitless_search/docs/系统开发设计文档.md)

---

Limitless Search 2.0 版本后采用 CC BY-NC 4.0 许可证，版权归 Maishan Inc. 所有。
