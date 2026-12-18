# 产品行为埋点：首版实现与实践教程

## 1. 我们到底在测什么

Cloudflare Web Analytics 回答“网站有没有被访问”；行为事件回答“访客有没有尝试导入、读起来、留下批注或收藏”。两套数据目的和去重方式不同，不要直接拼成同一个漏斗或把 Visits 当作我们的匿名访客数。

这一版的目标不是把每次点击都存下来，而是先验证核心流程。代码与本地测试已完成。线上启用需要在开发者后台执行数据库迁移、配置 Secret 并部署，再通过真实浏览器事件核验；用户已反馈完成建表与配置，尚待部署后验收。模拟数据只用于验证计算，不是真实用户指标。

```mermaid
flowchart LR
  A[真实操作成功] --> B[浏览器构造白名单事件]
  B --> C[同站采集接口]
  C --> D[来源/结构/长度/时间校验]
  D --> E[Supabase 私有事件表]
  E --> F[按北京时间汇总的 SQL 视图]
  F --> G[发现问题并设计下一轮验证]
```

## 2. 先定指标，再定事件

| 事件名 | 触发条件 | 去重与边界 |
|---|---|---|
| app_opened | 本地数据加载完成且已进入阅读空间 | 每个标签页 session 一次；刷新延续。不是 Cloudflare 的 Visit 定义 |
| import_started | 非空材料首次提交整理/预览 | 同一窗口、同一输入沿用 import_id；AI/基础规则重试不新建。改输入或关闭后重开会成为新尝试 |
| import_saved | 新文章的保存回调成功返回 | 与开始共用 import_id；预览、保存失败、重新整理已有文章参考、备份恢复都不算新导入 |
| reading_active | 在文章页首次真实交互后，前台有焦点累计 30 秒 | 挂起、隐藏、失焦、打开对话框不计；交互后空闲超过 60 秒暂停，每次文章页挂载最多一次。不是掌握程度 |
| annotation_saved | 新建或修改非空个人批注成功，或在整理页成功保存批注编辑 | 高亮/加粗/删除不算；修改讲解仅调整原文参考的编辑路径不算个人批注。按保存动作计数，不等于独立批注条数 |
| collection_saved | 一条批注成功收藏/合并到知识库 | 取消收藏、调整篮子归属、必填校验失败不算；合并增加来源也算一次成功动作 |

初版不记录展开弹窗、移动鼠标等细碎事件，也没有 AI 生成成功率的事件。以后真有问题要回答，再增加相关字段和事件。

### 指标口径

- **进入产品的访客数**：当天出现 app_opened 的 distinct visitor_id。
- **产品 DAU**：当天出现 import_saved、reading_active、annotation_saved、collection_saved 中至少一种的 distinct visitor_id。阅读满 30 秒是一个判断条件，直接成功保存批注也属于有价值活动。
- **阅读日活**：当天出现 reading_active 的 distinct visitor_id，单独查看，避免与产品 DAU 混用。
- **导入完成率**：以 import_started 的开始日期和来源为分组，24 小时内同 visitor/session/import_id 的 import_saved 次数 ÷ 开始次数。23:50 开始、次日 00:10 保存，仍归开始日。cohort_settled=false 时还没观察满窗口，不应直接说这组表现差。
- **D1/D7 留存**：以首次观测到“活跃事件”的日期为 cohort，恰好在第 1/7 天再次活跃的访客比例；不是七日内任意回来一次。目标日还没完整结束时返回 NULL，不是假装 0%。
- “有效阅读者的批注转化率”是同日阅读访客与批注访客的交集比例，不是 annotation_visitors / reading_visitors 的简单相除。见下方交集查询。

**分子、分母、去重单位、日期、窗口要一起写清楚。** 每日 import_saves / import_starts 可能受跨日影响，不用它代替导入 cohort 视图。

## 3. 一条事件长什么样

```json
{
  "id": "事件 UUID（重试时不变）",
  "visitor_id": "浏览器 UUID",
  "session_id": "标签页 session UUID",
  "name": "import_started",
  "occurred_at": "客户端 ISO 时间",
  "is_test": true,
  "import_id": "本次导入 UUID",
  "method": "paste"
}
```

仅导入事件带 import_id/method（paste、manual、extension）。其他事件不能带这两个字段。服务端拒绝额外字段，避免以后不小心把正文或批注加进去。

visitor_id 是当前站点 localStorage 中的随机编号，不是邮箱、账号或指纹。session_id 在 sessionStorage；刷新会延续，关闭标签页后的恢复行为取决于浏览器。新标签页可能复制初始 sessionStorage，因此不要将 session_id 当作严格的访问会话指标。

编号只代表浏览器，清理存储或跨设备无法关联；看板应写“匿名访客”。也不能根据这些编号声称真实注册人数。客户端事件可以被伪造或被插件阻挡，因此是产品分析信号，不是计费凭据。

received_at 由数据库记录，正式视图按它划北京时间自然日；occurred_at 保留作诊断，并拒绝超过一天或超前五分钟的客户端时间。没有补采过去历史记录。

## 4. 代码做了哪些工作

1. `src/productAnalytics.ts`：生成匿名标识和事件，异步发往同站接口；失败最多重试一次，重试使用同一个事件 ID。最多 5 秒的等待只发生在异步请求中，页面操作不等它。没有持久化离线队列，断网、关闭页面、拦截仍可能漏报。
2. `src/useProductAnalytics.ts`：进入产品和阅读时长。只有可信操作开启计时，计时用单调时钟；长时间挂起不补算。
3. `ImportDialog.tsx`、`AnnotatedReader.tsx`、`KnowledgeWorkspace.tsx`：在真实保存成功处触发事件。没有把数据库种子、自动生成的参考注释、恢复备份算成用户新增动作。
4. `api/product-events.ts` / `server/productAnalytics.ts`：入口与验证。与 AI 额度隔离，游客也能记录行为；不需要登录，不消耗 AI 次数。仅允许配置的来源和 JSON，单次最多 2 KB，验证事件白名单、UUID、时间与导入上下文。
5. `supabase/migrations/202612_product_analytics.sql`：私有事件表、仅后端可调用的写入函数、三个管理员指标视图。事件 ID 和导入业务键去重；每匿名访客每分钟最多 60 次写入，防止意外循环，不能防住伪造新 UUID 的机器人。来源白名单也不能替代身份或反作弊。
6. `AnalyticsPreference.tsx`：启用后，用户在「本地存储与备份」可关闭行为统计。关闭后停止新事件及待重试事件；已进入网络请求的事件无法撤销，也不会删除已收集的历史。此开关不控制 Cloudflare 独立的基础访问统计。

所有埋点接口失败都不影响原操作的成功与失败提示。表启用 RLS，anon/authenticated 不能读取或直接写入，只有后端 Secret 对应的 service_role 可执行采集函数；不要给网页用户读取权限。

## 5. 上线步骤（按这个顺序）

### A. 在 Supabase 建表

进入同一个 Supabase 项目 → SQL Editor → New query，粘贴 `supabase/migrations/202612_product_analytics.sql` 全文并运行。SQL 可重复执行，不清空已有记录。随后只读检查：

```sql
select * from public.product_analytics_daily order by day desc limit 30;
```

开始时为空是正常的，尚未启用采集。

### B. 配置后端与构建环境

| 配置项 | 放在哪里 | 内容 |
|---|---|---|
| VITE_PRODUCT_ANALYTICS_ENABLED | Cloudflare 构建变量 | true；控制前端是否发事件 |
| PRODUCT_ANALYTICS_ENABLED | Worker 运行时变量 | true；控制接口是否写入 |
| ANALYTICS_SUPABASE_SECRET_KEY | Worker 运行时 Secret | 该 Supabase 项目的 Secret key 或旧 service_role key |
| VITE_SUPABASE_URL | 已有构建/运行时配置 | 沿用现有项目地址 |
| APP_ALLOWED_ORIGINS | 已有服务端配置 | 包含 https://marginalia.icu |

**Secret 的权限较高，必须只保存在 Worker Secret 中。不要用 VITE_ 前缀，不放 GitHub、不写 README、不发聊天。** 不要用公开 Publishable Key 填这个 Secret；普通网页角色没有写入权限，这是刻意设计的。

构建变量变更需重新构建；只设置运行时变量不会改变已生成的前端。开发时可在被忽略的 .env.local 中设置，线上自动部署时无需上传 .env.local。

### C. 先以测试身份验收

在准备测试的浏览器中打开正式网站，开发者工具 Console 执行，然后刷新：

```js
localStorage.setItem('marginalia:analytics:mode', 'test');
location.reload();
```

这只改变当前浏览器，以后该浏览器的事件 is_test=true，正式指标默认排除。Console 会输出事件名与匿名编号；Network 中查 `/api/product-events`，204 表示已处理。400 是格式问题、403 是来源问题、429 是频率限制、503 是配置/数据库未就绪。关闭开关时 204 也不代表已入库，必须再查表。

1. 进入阅读空间：观察 app_opened；刷新不重复创建同 session 的打开事件。
2. 提交一篇非空材料：观察 import_started。返回后相同输入再次预览，import_id 保持不变。
3. 核对后保存：观察 import_saved，与上一步的 import_id 一致。
4. 在文章页点击或滚动后前台阅读 30 秒：观察 reading_active；切到后台不计时。
5. 新写一条批注，收藏它：分别观察 annotation_saved、collection_saved。不要只点按钮就认为保存成功。
6. 在备份面板关闭匿名统计：再次操作不应产生新采集请求。它不影响基础访问脚本。

管理员 SQL Editor 中检查测试事件：

```sql
select received_at, name, visitor_id, session_id, import_id, method, is_test
from public.product_events where is_test
order by received_at desc limit 50;
```

### D. 开始观察正式流量

保留你的日常测试浏览器为 test 模式。用另一个独立浏览器环境进行正式流量抽样，或执行以下命令恢复当前浏览器的默认模式：

```js
localStorage.removeItem('marginalia:analytics:mode');
location.reload();
```

localhost 和 workers.dev 来源会由服务端强制标记为测试，无法混入正式指标。自己的真实生产访问如果不标记 test，依然会计入数据。空 sessionStorage 或禁用存储会影响去重和可采集性。

## 6. 去哪里看数字

第一版直接在 Supabase SQL Editor 查看，权限只属于项目开发者。没有开放一个可被所有人访问的数据看板。

```sql
-- 每日产品活跃、有效阅读、导入和收藏数据
select * from public.product_analytics_daily order by day desc limit 30;
-- 24 小时导入完成率，按开始日和导入来源区分
select * from public.product_analytics_import_funnel order by day desc, method limit 90;
-- 首次活跃 cohort 的次日/第七日留存；NULL 表示观察时间不足
select * from public.product_analytics_retention order by first_day desc limit 30;
```

同日阅读到批注/收藏的交集比例：

```sql
with visitors as (
  select (received_at at time zone 'Asia/Shanghai')::date as day, visitor_id,
    bool_or(name='reading_active') as read,
    bool_or(name='annotation_saved') as annotated,
    bool_or(name='collection_saved') as collected
  from public.product_events where not is_test group by 1,2
)
select day, count(*) filter(where read) as readers,
  round(count(*) filter(where read and annotated)::numeric/nullif(count(*) filter(where read),0),4) as annotation_rate,
  round(count(*) filter(where read and collected)::numeric/nullif(count(*) filter(where read),0),4) as collection_rate
from visitors group by day order by day desc;
```

SQL 的 count 是动作次数，count(distinct visitor_id) 是浏览器去重数，两者别混用。比例结果 0.5 表示 50%。没有事件的日期不产生行，不代表查询故障。需要日历补零时再增加日期序列。

## 7. 用模拟数据理解指标（不是实际使用成果）

隔离 PostgreSQL 测试生成了三位演示访客：A 阅读并导入成功，C 尝试导入但没保存、写了一条批注，B 只进入产品。A 又在第 1 天和第 7 天回来阅读。额外测试事件不进入正式视图。

结果应为：进入访客 3，首日产品 DAU 2，首日阅读访客 1；导入 2 次、24 小时内完成 1 次，完成率 50%；首次活跃 cohort 2 人，D1/D7 留存均为 50%。A 的导入跨午夜，因此首日原始 import_saves 是 0，但 cohort 完成数是 1。这正是不能直接用每日保存/开始次数计算完成率的例子。

这些数字是验证计算正确的固定测试，不能写进简历作为真实用户效果。真实效果要等正式收集、排除本人测试并明确观察期之后再描述。

## 8. 实践与验证步骤

1. 找问题：先想知道用户在哪一步停住，再决定埋点。
2. 写事件字典：触发条件、次数/人数、重复规则和时间窗口。
3. 找成功位置：按钮点击、接口返回和本地写入成功是三个不同阶段。
4. 做传输与存储：采集失败不阻断功能，数据库不暴露给访客。
5. 验证数据：测试事件独立、重试不重复、跨日不失真、无数据不硬填结果。
6. 上线抽样：先跑测试流程，核对 Network、明细表、聚合指标三层是否一致。
7. 再做分析：看分母大小和观察窗口。导入完成率低只能提示一个问题，不能直接推断是 AI 质量差；还需观察错误提示和访谈具体案例。

本地检查命令：

```sh
pnpm exec vitest run src/productAnalytics.test.ts server/productAnalytics.test.ts src/ImportDialog.test.tsx
node verification/product-analytics-database.mjs
pnpm build:cloudflare
```

数据库测试使用已有隔离目录 `.sites-runtime/quota-tests` 的 PGlite，不连线上，不读环境密钥；生产构建不依赖 PGlite。新克隆仓库未安装此辅助工具时，可在项目根目录运行以下命令准备隔离依赖（它不属于主项目依赖）：

```sh
pnpm --dir .sites-runtime/quota-tests add @electric-sql/pglite@0.6.3 --ignore-workspace
```

当前限制：事件是尽力上报，无持久离线队列；匿名浏览器不跨设备归一；没有自动清理历史或用户自助删除机制，开始正式收集前应明确保留周期和删除流程；仅有限流而不是反作弊；没有新建可视化 BI 看板；留存取首次观测活跃，不是注册日期。排障时不能把这些限制误写成已实现能力。

参考：[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)、[数据库函数权限](https://supabase.com/docs/guides/database/functions)。
