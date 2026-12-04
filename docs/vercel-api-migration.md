# Vercel AI 接口与来源白名单

本文说明 Vercel 部署配置；Cloudflare Workers 配置见 [Cloudflare 部署说明](cloudflare-deployment.md)。Vercel 方案由 GitHub 保存源代码，Vercel 托管 Vite 前端和 Node.js 服务端函数。
目标为测试阶段仅允许本人调用 AI，后期再开放给登录用户。目前已迁移接口并实现来源白名单及本人 UID 身份校验，配置见 [Supabase 登录说明](supabase-login.md)。

## 接口

| 地址 | 功能 | 返回格式 |
| --- | --- | --- |
| `/api/import-article` | 文章 AI 整理 | JSON `{ plan }`；请求 NDJSON 时返回流式事件 |
| `/api/translate-article` | 翻译缺失段落 | JSON `{ translations }` |
| `/api/translate-selection` | 划词翻译 | JSON `{ translation }` |
| `/api/assistant-chat` | 阅读助手 | NDJSON：`delta`、`done` 或 `error` |

`api/` 中四个入口复用 `server/` 的校验、提示词和 DeepSeek 调用；运行时只从 `process.env.DEEPSEEK_API_KEY` 读取密钥，不加载本地 `.env.local`，也不依赖 Vite。
`server/vitePlugin.ts` 单独保留本地开发和预览入口；`pnpm dev`、`pnpm preview` 仍使用本地环境配置。
请求正文同时支持 Vercel 的已解析 JSON 和本地 Node.js 请求流，保留长度限制与错误响应。

`vercel.json` 设置 Vite 构建及函数最长 120 秒；DeepSeek 调用保留现有 90 秒超时。
部署时需确认所选套餐和项目的函数时限允许 120 秒。生产构建包括对 `api/` 和所依赖服务端代码的 TypeScript 检查。

## 验证

- `pnpm exec vitest run server verification/serverless-api.test.ts`：使用模拟 DeepSeek 验证四个真实函数入口、请求正文适配、缺失密钥、方法、来源及长度校验，不消耗余额。
- `pnpm test`：完整回归。
- `pnpm build`：类型检查和生产前端构建。注意：此命令不等于 Vercel 已构建或部署函数。

## 来源白名单配置

四类接口共用 `server/requestOrigin.ts`，按协议、域名和端口精确匹配，不信任 Host 或转发头来自动放行。
内置本地开发地址 `http://127.0.0.1:5173`、`http://localhost:5173`，以及本地预览的同主机 4173 端口。
在 Vercel 的服务端环境变量中设置正式网站地址后重新部署：

```text
APP_ALLOWED_ORIGINS=https://your-project.vercel.app
```

地址必须为完整 HTTPS 来源，可带末尾 `/`，不能带页面路径、查询参数、片段或用户名密码；多个地址用英文逗号分隔。
配置为空时只保留内置本地地址；无效配置项不会放行任何额外来源。未列入的预览域名不会自动放行。
本地也可在 `.env.local` 配置这个变量并重启服务。无需填写真实密钥来测试来源规则。

缺少 Origin、`Origin: null`、未授权来源及不正确的 Content-Type 返回 403，不调用 DeepSeek。
前端与 API 使用同一域名，不额外开启跨域 CORS。来源校验不是身份验证，直接请求仍可伪造 Origin。

## 部署验收

新手指引已实现，支持首次使用提示、分章节查看及随时退出，规则见[新手指引说明](onboarding-requirements.md)。部署后检查账号菜单入口与首次触发。

限流和每日额度已接入，需按 [AI 额度设置](ai-quota.md) 初始化数据库。扩展已连接 `https://marginalia.icu/`；更换域名时需同步更新扩展地址与权限。身份配置缺失或额度检查不可用时，AI 接口拒绝请求。
本地测试或构建不能证明线上部署成功。验收时停止本地 Vite，对正式站点的邮件登录、四类 AI 功能、流式回答、权限与额度拦截逐项验证，并确认扩展 ZIP 可下载、安装后可将文章送回正式网站。

参考：
- https://vercel.com/docs/frameworks/frontend/vite
- https://vercel.com/docs/functions/runtimes/node-js
- https://vercel.com/docs/functions/configuring-functions/duration
