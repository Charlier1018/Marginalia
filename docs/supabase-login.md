# 邮箱登录、注册与 AI 访问

所有通过服务端身份验证的登录账号均可使用 AI。前端采用邮件验证链接登录；首次使用的邮箱在后台允许注册时自动创建账号。不再读取或限制 AI_ALLOWED_USER_ID。未登录访问 AI 仍返回 401，不能把开放注册理解成匿名无限调用。

## Supabase 后台准备

1. Authentication 的用户注册配置中开启 Allow new users to sign up。保留邮箱验证，不开启匿名登录；网页调用 signInWithOtp 的 shouldCreateUser 为 true。
2. Authentication 的邮件/SMTP 设置中配置自定义 SMTP，并完成发件域名验证。默认邮件服务只允许向项目团队邮箱发信，不足以支持普通用户注册。
3. URL Configuration：正式 Site URL 为 `https://marginalia.icu/`，Redirect URLs 添加该完整根地址。仅本地开发时额外添加 `http://127.0.0.1:5173/` 或预览端口，不添加任意域名通配符。
4. 确认新账号收到注册验证邮件，点击链接后回到同一个浏览器；已有账号收到登录邮件。邮件模板需保留有效的 ConfirmationURL 链接。

代码允许注册不等于 SMTP 与后台注册开关已生效。邮箱发送失败时先看 Supabase Auth 日志和 SMTP 配置，不用更换 AI 密钥。

## Cloudflare 配置

| 变量 | 构建环境 | Worker 运行时 |
|---|---|---|
| VITE_SUPABASE_URL | 必需 | 必需，普通变量 |
| VITE_SUPABASE_PUBLISHABLE_KEY | 必需 | 必需，普通变量；使用公开 Publishable Key |
| APP_ALLOWED_ORIGINS | 不需要 | 必需，包含 https://marginalia.icu |
| DEEPSEEK_API_KEY | 不需要 | 必需，Secret |

AI_ALLOWED_USER_ID 已不再使用，旧配置留着也不会限制其他账号，可稍后删除。不要用埋点的 Supabase Secret key 替换 Publishable Key。AI 登录和额度仍使用用户自己的访问令牌，不使用管理员密钥代替用户身份。

如果提示缺少服务端变量，按错误中的变量名补充 Worker Runtime 配置并部署；Build 中有同名值不代表 Runtime 中也有。现有登录会话无需因移除 UID 白名单而退出。

本地使用被忽略的 `.env.local` 配置；Vercel 设置同样的服务端变量及前端构建变量。详细位置见 [Cloudflare 部署](cloudflare-deployment.md)。

## 每账号额度

沿用 [AI 额度 SQL](ai-quota.md)，不修改已有表或限额。每个账号在 Supabase 中独立计数：连续 60 秒 5 次、北京时间每天 50 次；首次调用时自动创建该账号的额度行。多个浏览器登录同一账号共用额度，不同账号互不占用。公开注册后的总费用会随活跃账号数量增加，这不是全站每天只允许 50 次。

## 验收

- 未登录或伪造令牌：401；来源不允许：403；超额：429；配置或额度服务异常：503。
- 两个不同的有效账号都能通过身份验证并检查各自额度；不再返回“仅网站所有者”。
- 真实非团队邮箱完成首次注册、邮件回调、重新登录和退出；必须实际测试邮件可达性，模拟测试不证明 SMTP 可用。
- 登录不提供云同步，文章、批注和收藏仍保存在当前浏览器，同一浏览器切换账号仍共享本地阅读空间；助手对话仍仅暂留在文章会话。

参考：[公开注册配置](https://supabase.com/docs/guides/auth/general-configuration)、[自定义 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)、[邮件链接 API](https://supabase.com/docs/reference/javascript/auth-signinwithotp)。
