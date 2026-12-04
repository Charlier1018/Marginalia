# 测试期 AI 登录

使用 Supabase 默认邮件链接，不配置 SMTP，不修改邮件模板。测试阶段服务端只允许 `AI_ALLOWED_USER_ID` 指定的账号。

## Supabase 后台

1. Authentication → URL Configuration：本地测试的 Site URL 填 `http://127.0.0.1:5173/`，Redirect URLs 添加同一个完整地址。如需本地生产预览，再添加 `http://127.0.0.1:4173/`。
2. 正式部署后，Site URL 改为正式 HTTPS 网址，并在 Redirect URLs 中添加它的根地址（以 `/` 结尾）。不要添加任意域名通配符。
3. 保留默认 Magic Link 邮件模板、关闭自定义 SMTP。默认邮件仅发送到项目团队成员邮箱，并受 Supabase 发信频率限制。
4. Authentication → Users 中保留已创建的本人账号，关闭 Allow new users to sign up。网页发信也设置 `shouldCreateUser: false`。

## 配置

在项目根目录 `.env.local` 配置项目 URL、公开 Publishable Key、所有者 UID 和服务端 DeepSeek 密钥；变量名见下表。不要提交环境文件或在文档中记录真实密钥。
重新启动 `pnpm dev` 后，在左下角账号入口输入已有账号邮箱；在同一个浏览器打开邮件链接后返回网站。

环境变量如下；Cloudflare 的构建与运行时配置位置见 [Cloudflare 部署说明](cloudflare-deployment.md)，Vercel 在项目环境变量中配置后重新部署：

```text
VITE_SUPABASE_URL=https://你的项目.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=你的公开PublishableKey
AI_ALLOWED_USER_ID=你的本人账号UID
APP_ALLOWED_ORIGINS=https://你的正式网址
DEEPSEEK_API_KEY=你的DeepSeek密钥
```

仅两个 `VITE_SUPABASE_*` 值可进入浏览器。UID 白名单和 DeepSeek 密钥仅用于服务器。无需 Supabase Secret Key 或 service_role。
每次 AI 请求携带访问令牌；服务器通过 Supabase `getUser(token)` 验证身份，校验 UID 后才处理材料和调用 DeepSeek。缺少登录返回 401，其他账号返回 403，配置缺失返回 503。
本地 Vite、预览和四个线上函数均执行相同权限检查。邮件回调在应用哈希路由初始化前处理。

文章继续保存在浏览器 IndexedDB，登录不提供云同步。已接入 AI 限流与每日额度，需要按 [AI 额度设置](ai-quota.md) 执行一次数据库脚本；未初始化时暂停 AI 调用。
自动化测试使用模拟身份响应，不发送真实邮件或消耗 AI 余额。真实邮件投递和回调需在实际配置环境验证，不能根据模拟测试推断已经可用。

参考：https://supabase.com/docs/reference/javascript/auth-getuser 和 https://supabase.com/docs/guides/auth/redirect-urls
