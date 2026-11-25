# AI 额度设置

四类 AI 功能共享每个账号的额度：任意连续 60 秒最多 5 次、北京时间每天最多 50 次。
日额度在 Asia/Shanghai 时区零点重置，分钟限制跨午夜继续有效。
服务端验证本人身份后，先在 Supabase 事务中预留一次额度，再进入 AI 处理逻辑。已获准的请求即使材料错误、AI 失败或用户取消，也不退还次数；未登录、非本人和已超限的请求不计数。

## 一次性设置

1. 打开 Supabase 项目，左侧进入 SQL Editor，选择 New query。
2. 打开项目文件 `supabase/migrations/20261125_ai_quota.sql`，复制全部内容到编辑器。
3. 点击 Run，确认执行成功。脚本可重复执行，不会清空已有计数。无需修改或提供数据库密码、Secret Key 或 service_role。
4. 回到网站发起一次 AI 请求。若开发服务没有自动加载变更，重新启动。

数据库保存的只有用户 UID、日期、当日次数和最近一分钟的请求时间，不保存文章、聊天或 DeepSeek 密钥。
`ai_request_quota` 表开启 RLS，浏览器角色不能读写计数。`consume_ai_quota()` 只允许 authenticated 调用，通过 `auth.uid()` 确定本人，不接受用户 ID、限额或时间参数。
数据库按用户行加锁，在单个事务中检查并更新计数，Vercel 多实例及本地开发共用同一额度。
登录用户也可以直接调用函数消耗自己的额度，但不能修改计数、重置额度或消耗其他用户的额度；AI 接口仍另外限制为所有者 UID。

## 返回提示

- 分钟超限：429，提示每分钟最多 5 次。
- 每日超限：429，提示北京时间次日零点后再试。
- 响应带 Retry-After 秒数；计数不会因超限继续增加。
- 建表脚本未执行、网络异常、额度返回格式异常：503，暂停 AI 请求，不放行到 DeepSeek。

无需新增环境变量或其他平台账号。部署正式网站后沿用同一数据库和额度设置。

## 验证

- `pnpm test` 包含四类入口超额拦截及额度服务异常拦截测试，模拟服务响应，不消耗 DeepSeek 余额。
- `verification/quota-database.mjs` 使用隔离的 PGlite PostgreSQL 引擎执行原始迁移，检查 5/60 秒、50/天、跨日、突发请求、权限和重复执行。辅助依赖位于已忽略的 `.sites-runtime/quota-tests`，不参与生产部署。
- 线上数据库脚本执行及实际请求还需在 Supabase 后台完成后验证。

参考：https://supabase.com/docs/guides/database/functions
