# 用户反馈

侧栏底部「意见反馈」→选择类型、填写 5—2000 字内容→服务器验证邮箱登录→独立限频→Resend 邮件发送给开发者。回复邮箱自愿填写；不会自动发送账号邮箱、文章、批注、聊天记录或页面完整 URL。邮件包含账号 UUID 便于区分提交者；只有用户主动填写的内容会发送。

## 上线配置

1. Supabase SQL Editor 新建查询，运行 `supabase/migrations/202612_feedback_quota.sql`。保留已有 SQL 脚本。额度为每账号每分钟一次、北京时间每天五次，与 AI 额度独立。失败的发信尝试也占一次额度，避免邮件接口被反复调用。
2. Cloudflare → marginalia-reading → Settings → Runtime variables and secrets → Production 添加：
   - Secret `FEEDBACK_RESEND_API_KEY`：Resend 中具有 auth.marginalia.icu 发信权限的 API Key。不要加 VITE_ 前缀，也不要提交到 GitHub。
   - Variable `FEEDBACK_TO_EMAIL`：`997631668@qq.com`。
   现有 VITE_SUPABASE_URL、VITE_SUPABASE_PUBLISHABLE_KEY、APP_ALLOWED_ORIGINS 保留。
3. 部署新版代码；按 Cloudflare 提示让新增运行时配置生效。
4. 登录后提交一条标为「测试」的反馈，在 QQ 邮箱（含垃圾箱）和 Resend Logs 确认收件。测试前端、接口和邮件三段链路。

发信地址固定为已验证域名的 `Marginalia <no-reply@auth.marginalia.icu>`。邮件 Reply-To 为用户自愿提供的回复邮箱；不提供时不设置。收件地址只从服务端环境变量读取，浏览器无法指定任意收件人。

当前不保存反馈正文到数据库，可选传一张 PNG 或 JPG 截图（最大 5 MB），随邮件作为附件发送。邮件服务接受后才显示提交成功，但最终投递仍可能进入垃圾箱；请求超时无法确认是否已送达，重试可能重复收件。反馈与登录邮件共享 Resend 账户配额，需关注用量。数据库仅保存每账号计数与最近尝试时间。

API：POST /api/feedback；仅同源 JSON、非匿名登录用户；拒绝客户端额外字段。服务端与前端均设置超时；错误不返回密钥、邮件正文或第三方错误详情。

邮件接口依据：https://resend.com/docs/api-reference/emails/send-email
