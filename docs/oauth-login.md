# CMS 快捷登录与用户管理

Limitless-search 已接入标准 OAuth2 Authorization Code + PKCE S256 / OIDC。用户点击快捷登录后在 MXAnime-CMS 查看授权字段、选择是否分享资料，认证成功后获得本站账户。

## 两端配置

1. 在 CMS 部署环境配置认证站的 `PUBLIC_SITE_URL` 和已有 `STORAGE_CREDENTIALS_KEY`。后者用于加密持久化 OIDC 签名私钥，更新容器时保留原值。
2. CMS 后台进入「系统 → 提供第三方登录」，创建 Limitless Search 应用。填写应用主页、描述、图标 URL，登记精确回调地址，选择可获取字段，启用应用并按实际核验情况授予认证牌。
3. 保存 Client ID，以及创建时一次性显示的 Client Secret。
4. Limitless 后台进入「第三方登录」，填写下表配置，点击「检查接入」，然后启用并保存。

| 配置 | 说明 / 示例 |
| --- | --- |
| 认证站名称 | 登录按钮显示名称，例如 `FREEANIME.ORG` |
| 本站公开地址 | 用户实际访问的 HTTPS 地址，例如 `https://search.example.com` |
| Issuer | CMS 的公开地址，例如 `https://freeanime.org` |
| Client ID | CMS 应用接入信息中的 Client ID |
| Client Secret | 创建或重置时生成的密钥；仅应用服务器使用 |
| 申请字段 | 必需 `openid`，按需选择 `profile email groups level` |

示例回调：

```text
https://search.example.com/api/auth/oauth/callback
```

本站公开地址须与登记的回调来源一致，经过反向代理时也填写用户实际访问的地址。该配置不依赖 Next 内部监听端口。公共地址必须 HTTPS；本机开发支持 HTTP 回环地址，两个站点都须使用浏览器和应用服务器能访问的地址。

配置页会显示 callback、OIDC Discovery，并在检查通过后展示 Authorization、Token、UserInfo 和 JWKS 端点。端点通过 discovery 获取。保存时留空 Client Secret 会保留原密钥，配置页面和 API 均不返回已保存的密钥。

CMS 开发者也可申请应用：正常社区开发者达到 Lv.5 后，在 `/user/apps` 提交，管理员审核通过才启用。认证牌由 CMS 管理员创建和授予。

## 快捷登录与授权确认验证

CMS 后台「系统 → 人机验证」（`/admin/settings?group=captcha`）新增两列，可按语言分别配置：**第三方快捷登录**控制本站点击登录后的弹窗，**第三方应用授权**控制 CMS 点击「同意并继续」后的弹窗。未单独设置时继承 CMS 对应语言的会员登录策略；选择关闭可独立关闭。支持 Turnstile、hCaptcha、reCAPTCHA、GeeTest v4，验证码 Secret/Captcha Key 仅保留在 CMS。

共享验证码 Site Key/Captcha ID 时，请在验证码平台同时登记 **CMS 域名和 Limitless 域名**，否则接入站的验证组件无法使用。

本站点击快捷登录时先读取最新公开配置；开启时弹出验证，完成后才跳转认证站。可关闭弹窗，验证失败、过期和加载失败可重试；更换页面语言会废弃旧请求。CMS 授权页顶部简体中文、English、日本語可即时切换，保留此次授权请求和勾选资料，不刷新网页。

CMS 在 OIDC discovery 中声明可选的 `human_verification_config_endpoint` 和 `human_verification_endpoint`。本站服务端使用 Client ID/Secret 将证明交给 CMS 校验，再生成标准 OAuth2 state/nonce/PKCE。Proof 只经请求正文和服务端请求头传递，不放进授权 URL；配置失败和验证失败不创建登录请求。直接 GET `/api/auth/oauth/start` 也必须满足当前策略。仅提供标准 OIDC、没有这两个扩展的认证站沿用原登录流程。

此轮更新复用现有设置、限流和日志表，无新增数据库版本或安装影响。

## 入口与账户行为

| 入口 | 地址 |
| --- | --- |
| 用户快捷登录 | `/login`，首页导航也提供入口 |
| 我的账户 | `/account` |
| 管理员用户管理 | `/admin/users` |
| 管理员第三方登录配置 | `/admin/oauth` |
| OAuth 回调 | `/api/auth/oauth/callback` |
| 认证站应用与授权 | CMS 的 `/user/apps` |

如果设置了自定义后台路径，用户管理和配置跟随该路径，例如 `/console/users`、`/console/oauth`。

首次登录创建本站 **Lv.1 / 普通会员** 账户。CMS 的开发者等级和会员组单独保存为认证站资料；本站管理员可以在「用户管理」搜索用户，修改本站显示名、Lv.1–6、会员组和启用/封禁状态。认证站的邮箱、会员组或等级不会授予本站管理员权限。管理员账户继续沿用原有管理员登录。

用户在 CMS 授权页取消勾选的字段不会进入本站。例如取消邮箱后，账户页显示「未授权或未提供」。再次登录只更新本次同意的认证站资料，之前保存但此次没有同意的字段会清空；本站等级、会员组和显示名保留。

本地身份按校验后的 **issuer + subject** 匹配，不根据相同邮箱合并账户。本站会话有效期 7 天；退出登录、本站封禁或修改 OAuth 连接配置会使相应本地会话失效。用户管理操作记录审计日志，删除用户同时删除其会话，审计记录保留。

CMS 撤回授权会阻止提供方 Token / UserInfo 继续使用，但不会自动注销已建立的 Limitless 本地会话。当前没有 back-channel logout；用户仍可在本站退出，管理员也可在本站封禁。

## 协议校验

授权请求状态在服务器端保存，绑定浏览器和本次配置，10 分钟内只能消费一次。服务端验证 PKCE、state、nonce、RS256 签名、Issuer、Audience、过期时间、`at_hash` 和 UserInfo subject。Token 只在服务端用于完成登录，验证后不保留；浏览器只获得 HttpOnly、SameSite=Lax 的本站会话 Cookie，HTTPS 时同时启用 Secure。

OAuth 配置变动时，进行中的登录失效；更新配置发生在远程兑换过程中也会取消旧配置的登录。配置异常、用户拒绝、过期状态和封禁均提供登录页反馈，错误回调保持在本站公开来源。

## 数据升级与验证

复用项目的 PostgreSQL 连接 `DATABASE_URL`。新增 schema version 2 会在原有数据库初始化锁内增量执行，创建用户、会话、OAuth 请求、限流和审计表，并登记版本。原管理员、安装状态、设置和榜单继续保留，无需重新安装。

在 `web/limitless_search_web` 执行：

```bash
npx tsc --noEmit
npm run test:oauth
npm run build
```

默认 OAuth 单元测试无需数据库。完整集成验证需给 `OAUTH_TEST_DATABASE_URL`（也支持 `LOGS_V2_TEST_DATABASE_URL`）设置专用 PostgreSQL 控制数据库，测试会创建并删除独立数据库，并启动本机模拟认证站验证真实 HTTP 流程。该变量未配置时，数据库集成部分明确跳过，不应将业务数据库用于此验证。

两端完整浏览器联调已覆盖登录、取消授权、可选邮箱拒绝、等级区别、管理员用户管理、开发者申请/审核和桌面/手机黑白授权页。CMS 端配置、协议端点及 migration 说明见其仓库 `docs/oauth-provider.md`。
