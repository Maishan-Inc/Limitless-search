# 漫画统一搜索与日志

默认 Compose 主站内置漫画节点，绑定 `127.0.0.1:61912`，并在启动时生成专用密钥。节点端口和密钥仅在容器内使用。通过反向代理访问时，设置浏览器看到的 `MANGA_SITE_ORIGIN`（含非默认端口）。直接访问允许与请求地址相同的来源。使用独立节点时，配置 HTTPS 的 `MANGA_NODE_URL`、节点密钥 `MANGA_NODE_KEY` 和站点公开来源。

更新日期 2026-12-29。

## Cloudflare Under Attack 部署

可以保持 Under Attack 开启。用户先用启用 JavaScript 和 Cookie 的浏览器访问网站并完成验证。网页从同一协议、域名和端口请求 `/api/`，浏览器会自动附带适用的验证 Cookie。前端不读取或复制它，也不会把它传给漫画节点或第三方来源。站内 Turnstile / hCaptcha 仍按后台配置独立生效。

1. 在已有私有 `.env` 中设置 `MANGA_SITE_ORIGIN=https://search.example.org`。替换为地址栏中的实际公开来源，非默认端口也要写入，例如 `https://search.example.org:8443`。不要填容器地址、路径、查询参数或多个域名。多个入口请在页面加载前统一到主域名。后台写入、登录、OAuth 发起、退出及搜索验证也使用这项设置。
2. 源站证书有效时使用 Cloudflare 的 Full (strict)。反向代理保留浏览器的 `Origin`、发往本站的 Cookie 和响应的 `Set-Cookie`，在可信入口覆盖转发头。仅当反向代理运行在同一宿主机并能通过回环地址访问主站时，可设 `LIMITLESS_WEB_BIND=127.0.0.1`。将源站访问限制在可信入口。
3. 让缓存规则遵守动态 API 的 `no-store`，避免缓存后台、登录和验证响应。无需放行整个 API 或关闭 WAF。若之前强制缓存了站点 HTML 或漫画自检页，升级后清理对应的旧缓存。Cloudflare 可能在边缘消费 `Cloudflare-CDN-Cache-Control`，公网响应不一定显示它。
4. 先备份数据库和原配置，确认部署的是包含修复的镜像。已有 Compose 实例在原目录使用原项目名和覆盖文件重建主站。只执行 `docker compose restart` 不会更新镜像或环境变量。依赖已运行时，从当前源码构建可执行以下命令。轻量版需在两条命令中都把 `-f docker-compose.lite.yml` 放在最后一个 `-f` 参数后面。

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml build limitless-search
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --no-deps --no-build --pull never --force-recreate limitless-search
```

若用已导入的本地镜像，在 `.env` 设置 `LIMITLESS_IMAGE` 为该镜像的完整名称和标签，使用普通编排和原有轻量版设置执行 `docker compose up -d --no-deps --pull never --force-recreate limitless-search`。源码构建覆盖文件会固定镜像名，导入镜像时不要叠加该文件。升级和回滚均保留数据卷。

### 验证与排查

从公开域名进入首页，完成验证后依次检查漫画搜索、目录、翻页、ZIP 下载和后台保存。在浏览器网络面板查看状态、响应头和错误码即可，无需导出 Cookie。全部线路开启表示允许使用，实际请求数量受语言、支持的操作及并发限制影响。

| 现象 | 处理 |
| --- | --- |
| `cf-mitigated: challenge`，即使状态是 200 | 当前请求收到验证页。保留未保存内容，在本站顶层页面重新完成验证，再手动重试。中断的 ZIP 需重新提交。若反复出现，在 Cloudflare 安全事件中按时间和 Ray ID 核对规则。 |
| 403，JSON 含 `origin_rejected` | 检查公开协议、主机、端口与 `MANGA_SITE_ORIGIN` 是否一致，确认代理保留原始 Origin，修改后重建容器。 |
| `captcha_failed` 或 `captcha_unavailable` | 重新完成站内搜索验证，或核对验证服务商、域名和密钥配置。 |
| 普通 403、429 或来源异常 | 单凭状态码无法判断是 Cloudflare 验证。检查站内权限、限流和漫画搜索日志。请求若在边缘被拦截，源站可能没有对应日志。 |

参考 Cloudflare 的 [验证页识别](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/)、[Under Attack 模式](https://developers.cloudflare.com/fundamentals/reference/under-attack-mode/) 和 [验证有效期](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/challenge-passage/)。

## 读者使用

在主页搜索框选择“漫画”，输入作品名、部分书名或作者名。同一作品的不同线路合并为一张封面卡片。按相关度排序时，完整书名及已知别名优先，其次是书名包含搜索词的作品、已知同系列外传和作者匹配。番外、不同版本和作者冲突的结果保留独立卡片。

搜索按来源返回的下一页继续读取，按读者原始搜索词筛选后一次展示，页面计数为筛选并合并线路后的作品数。例如搜索《关于我转生变成史莱姆这档事》时，部分渠道会简查“史莱姆”，读者可看到本篇和《转生史莱姆日记》等关联作品。单独搜索“史莱姆”仍可找到其他同题材且书名含有该词的漫画。来源超时时保留已经取得的匹配项，原始返回和诊断可在后台日志中查看。

点击作品后，在“章节目录”旁的“选择线路”切换渠道。目录自动读取该线路的所有章节，章节入口只显示名称。刷新保留已选线路；阅读、收藏和下载继续使用该线路原有作品及章节身份。

## 管理员配置

通过安装时配置的后台地址登录，进入 Settings 的漫画配置。每个渠道有“前台线路名称”，可填“线路一”“学校”等，最多 40 个字符；留空使用默认线路编号。保存后读者的线路选择器使用该名称，实际来源仍在管理员界面显示。

后台导航中的“漫画搜索日志”位于 `/<后台地址>/manga-logs`。可按关键词、实际来源和状态筛选，再打开“查看返回结果”查看该渠道保存的全部作品及原始链接。每条记录包含同次搜索编号、用户搜索词、实际渠道查询词、读取页数、返回数量、耗时、创建和到期时间；无结果和失败记录也会保留。

“日志保留天数”可在 Settings 或日志页设置，默认 7 天，支持 1–365 天。保存后按创建时间重新计算已有日志的到期时间，并立即删除已过期记录。网站运行期间每分钟清理一次；写入和查看日志时也会清理。

已登录的管理员可调用 `GET /api/admin/manga/health`，查看每个来源近 24 小时的最近一次搜索状态、时间、耗时和异常类别。没有记录时显示 `unknown`。空结果表示来源响应可用且查询无匹配。容器健康检查只判断本机服务能否响应。

## 升级

更新并重新构建 Web 服务后，启动过程自动执行可重复的增量建表，创建 `manga_search_logs` 和 `manga_schema_migrations`。无需手工执行 SQL，已有安装状态、管理员及会员数据保留。更新前按项目现有流程备份 PostgreSQL；回退应用代码可保留新增表。
