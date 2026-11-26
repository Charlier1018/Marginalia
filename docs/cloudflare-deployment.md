# Cloudflare Workers 部署

前端静态资源和四类 AI 接口部署在同一个 Worker；不是只上传 dist 的静态站点。
使用官方 `cloudflare:node` HTTP 适配复用已有 Node 请求处理、流式助手、来源白名单、Supabase 身份验证和数据库额度。兼容模式使 Worker 的运行时变量可由 `process.env` 读取，代码不将请求配置写入全局环境。

## 本地验证

- `pnpm test`：现有功能及接口测试。
- `pnpm build:cloudflare`：前端构建、Worker 类型检查及 Wrangler 打包预检，不发布。
- `node verification/cloudflare-runtime.mjs`：打包预检后，用真实 Workers 本地引擎和模拟上游验证文章整理、两类翻译与助手流式回答，不消耗余额。
- `pnpm preview:cloudflare`：启动本地 Workers 运行环境。内置开发来源增加本机 8787 端口；正式 HTTPS 域名仍需显式配置白名单。

本地 `.env.local` 由 Wrangler 加载，不能提交 Git。`.dev.vars`、`.wrangler` 也已忽略。

## 创建 Worker

1. 将本次代码更新推送至原 GitHub 仓库。
2. Cloudflare Workers & Pages → Create → 连接 GitHub 仓库，创建 Worker。
3. 根目录选择包含 package.json 和 wrangler.jsonc 的目录。
4. Worker 名称使用 `marginalia-reading`，与 wrangler.jsonc 一致；如需更改，两处保持一致。
5. Build command 填 `pnpm build`；Deploy command 填 `pnpm exec wrangler deploy`。
6. 构建环境必须设置 `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`，前端构建需要这两个公开值。
7. Worker 的 Settings → Variables and Secrets 中另外配置以下运行时变量。构建变量和运行时变量是不同设置，不能只填写其中一处。

| 运行时变量 | 内容 |
| --- | --- |
| VITE_SUPABASE_URL | 现有 Supabase 项目地址 |
| VITE_SUPABASE_PUBLISHABLE_KEY | 现有公开 Publishable Key |
| AI_ALLOWED_USER_ID | 本人 UID |
| APP_ALLOWED_ORIGINS | 正式 HTTPS 来源，多项用英文逗号分隔 |
| DEEPSEEK_API_KEY | 实际密钥，必须以 Secret 保存，不放在 wrangler.jsonc 或构建变量中 |

wrangler.jsonc 的 keep_vars 保留控制台配置的普通运行时变量，避免再次部署时被删除。Vercel 配置仍保留，可继续本地 Vite 开发。

## 绑定独立域名

初次部署可以先获得 workers.dev 地址。Worker → Settings → Domains & Routes 添加 Custom Domain；按 Cloudflare 要求完成域名 DNS 接入并等待证书生效。域名名称由用户提供后再填写，不在代码中猜测或硬编码。

将实际域名设置到 APP_ALLOWED_ORIGINS（例如 https://reading.example.com，不带路径）；Supabase Authentication → URL Configuration 的 Site URL 和 Redirect URLs 添加同一网址的根地址（末尾加 /）。更新运行时配置后按控制台要求部署生效。
默认邮件链接登录、本人 UID 和已执行的 Supabase 额度 SQL 继续使用，无需重新建库。每日 50 次、60 秒 5 次在本地与线上共享。

剪藏扩展还需根据实际域名更新 worker.js 和 manifest.json，本次不猜测地址。换域名后浏览器本地文章不会自动迁移，先导出再在正式站点恢复。

## 发布后验收

停止本地 Vite，检查网站、邮件回调、四类 AI 功能和流式回答；未登录返回 401、非本人返回 403、超限返回 429。未知 /api 路径应返回 JSON 404，而非网页 HTML。
未配置登录、来源或额度时 AI 拒绝请求。测试与打包成功不等于已发布，需实际部署后验证 Cloudflare 网络到 Supabase 和 DeepSeek 的连通性。

参考：
- https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/
- https://developers.cloudflare.com/workers/static-assets/binding/
- https://developers.cloudflare.com/workers/configuration/environment-variables/
