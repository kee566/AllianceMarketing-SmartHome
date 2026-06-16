# 智能家居亚马逊联盟营销网站 — CMS 后台补充设计文档 V1.1

**SMART HOME AFFILIATE — NODE.JS CMS / ADMIN / JSON STORAGE LAYER**

本文档在《智能家居联盟营销网站设计文档 V1.0》基础上新增 **Node.js 后端 + JSON 存储 + Admin 后台** 这一技术层，与 V1.0 的前端/视觉/SEO 规范配合使用。

> **范围说明**
>
> V1.0 第 14 节推荐的是成熟 Headless CMS（Sanity / Strapi）+ 静态站。本项目改为 **自建 Node.js Headless CMS**（JSON 存储 + 自建 admin），适用于 MVP 阶段、文章量 < 50 篇、独立可控、内容即代码可 git 追溯的场景。当文章量增长到数百篇或需要多人协作时，应评估迁移到成熟 Headless CMS。

| 项目 | 说明 |
| --- | --- |
| 文档版本 | V1.1（CMS 后台补充） |
| 生成日期 | 2026-06-14 |
| 上游文档 | 智能家居联盟营销网站设计文档 V1.0 |
| 架构决策 | 前后分离：Node.js 当 Headless CMS，前端独立读取 JSON API |
| 锁定范围 | 基线（见 §1.3）+ 草稿/发布工作流 + 产品库管理 + 联盟链接集中管理 |
| 评审模式 | 选择性扩展（SELECTIVE EXPANSION） |

# 目录
- [1. 范围与架构决策](#1-范围与架构决策)
- [2. 系统架构](#2-系统架构)
- [3. 数据模型（JSON Schema）](#3-数据模型json-schema)
- [4. API 设计](#4-api-设计)
- [5. Admin 后台](#5-admin-后台)
- [6. 安全（威胁模型）](#6-安全威胁模型)
- [7. 数据完整性与并发](#7-数据完整性与并发)
- [8. 错误处理与可观测](#8-错误处理与可观测)
- [9. 部署与回滚](#9-部署与回滚)
- [10. 测试策略](#10-测试策略)
- [11. 失败模式与缓解表](#11-失败模式与缓解表)
- [12. MVP 实现顺序](#12-mvp-实现顺序)
- [13. 与 V1.0 的对齐说明](#13-与-v10-的对齐说明)

---

# 1. 范围与架构决策

## 1.1 本文档覆盖什么

只覆盖 **CMS 后端 + Admin 后台**这一层：
- Node.js 服务器（Express）
- JSON 文件存储 + 原子写入
- Admin 后台（登录、文章/产品/链接管理）
- 公开读 API（供前端消费）
- 图片上传、联盟披露注入、草稿/发布工作流

不覆盖前端页面视觉与组件（沿用 V1.0 第 5–10 节）。

## 1.2 架构决策：前后分离（Node 当 Headless CMS）

```
   前端（静态站 / V1.0 设计）            后端（本文档）
┌────────────────────────────┐      ┌─────────────────────────────────┐
│  首页 / 分类 / 榜单页        │      │  Express 单进程                  │
│  运行时 fetch /api/*        │ ────▶│  ├─ GET  /api/*      （公开读）   │
│  或构建时烤入 JSON          │      │  ├─ /admin/*         （后台 UI） │
└────────────────────────────┘      │  ├─ POST /admin/api/*（鉴权写）  │
                                    │  └─ /uploads/*       （图片）    │
                                    │                                  │
                                    │  data/*.json   ←─ 原子写 + Zod    │
                                    └─────────────────────────────────┘
```

**为什么选这个架构（而非全栈 SSR 或纯静态）：**
- 贴合 V1.0 第 14 节"静态内容站 + Headless CMS"思路，前端保持高性能（LCP < 2.5s 目标不破）。
- admin 改内容 → 前端立即读到（无需重建站点）。
- 前后解耦，前端可独立替换（HTML / Astro / 任意框架都行，只要按 §4 API 契约消费）。
- 单一 Node 进程，部署简单。

**部署形态（已替你决定，可推翻）：** Express 同进程同时托管 (a) `/api` JSON 接口 (b) `/admin` 后台 (c) `/uploads` 图片 (d) 前端构建产物（静态文件）。一个进程、一次部署。若日后想前端独立托管（如 Vercel + 后端单独服务器），改 nginx 路由即可，API 契约不变。

## 1.3 锁定范围

**基线（不可再减）：**
1. Express 服务器（公开读 API + admin 写 API + admin 页面）
2. JSON 存储 + **原子写入**（防并发损坏，见 §7）
3. Admin 登录鉴权（session + 密码 + CSRF，见 §6）—— 红线
4. 文章 CRUD（列表/新建/编辑/删除），套用 V1.0 Review Article schema
5. 公开读 API（GET articles / products / categories）
6. Markdown 正文 + 结构化字段（FAQ、产品引用 ID）
7. 联盟披露自动注入（admin 勾选 → 前端渲染时自动出披露条）
8. 图片上传到 `/uploads`

**扩展（已纳入）：**
- 草稿/发布工作流（`status: draft | published`）
- 产品库管理（共享产品库，文章用 ID 引用）
- 联盟链接集中管理（§3.4，一个页面维护所有产品链接）

**不在范围（NOT in scope）：**
- 自动 git 备份（建议至少 `git init` 手动版本，见 §9.3）
- Markdown 编辑器富 UI + 实时预览（基线用普通 textarea + 服务端渲染预览）
- 作者/审稿人独立管理、分类管理 UI、SEO 字段独立编辑界面、FAQ 结构化编辑器（字段都在文章表单里，不单独做页面）
- A/B 测试、Deal 调度、数据分析看板

---

# 2. 系统架构

## 2.1 目录结构

```
AllianceMarketing-SmartHome/
├── 智能家居联盟营销网站设计文档_V1.0.md          # 上游设计
├── 智能家居联盟营销网站_CMS后台设计文档_V1.1.md   # 本文档
│
├── server/                  # Node.js CMS 后端
│   ├── index.js             # Express 入口（路由挂载、静态托管）
│   ├── routes/
│   │   ├── api.js           # 公开读 API
│   │   └── admin.js         # admin 写 API + 页面路由
│   ├── lib/
│   │   ├── store.js         # JSON 原子读写（§7 核心）
│   │   ├── validate.js      # Zod schemas
│   │   ├── auth.js          # session + 密码 + CSRF
│   │   ├── markdown.js      # markdown-it + sanitize
│   │   └── images.js        # 图片上传 + 校验
│   ├── views/               # admin EJS 模板
│   ├── public/admin/        # admin 静态资源（CSS/JS）
│   └── .env                 # 密钥（gitignore）
│
├── data/                    # JSON 存储 —— 进 git（内容即代码）
│   ├── categories.json
│   ├── products.json
│   └── articles.json
│
├── uploads/                 # 产品/文章图片 —— gitignore（或 LFS）
│
├── site/                    # 前端（独立，读 /api）
│   └── dist/                # 构建产物，由 Express 托管
│
├── tests/                   # Vitest 测试
├── package.json
└── .gitignore
```

## 2.2 技术栈选型

| 模块 | 选型 | 理由 / 替代 |
| --- | --- | --- |
| 运行时 | Node.js v24（已装） | ESM 原生支持 |
| Web 框架 | Express 4 | 最小依赖，文档最多 |
| 存储 | 原生 `fs/promises` + 自写原子写 helper（§7） | 不引 lowdb，< 50 文档无需查询引擎，全控可见 |
| 数据校验 | Zod | schema 即类型，写入和读出都校验 |
| Markdown | markdown-it + `markdown-it` 默认不输出原始 HTML | 防 XSS；如需更严配 DOMPurify |
| 鉴权 | express-session + cookie；密码来自 `.env` | 单 admin 够用；多用户再上 bcrypt |
| CSRF | 双提交 Cookie（double-submit） | 比 csurf 轻，state-changing 请求强制带 token |
| 模板 | EJS | admin 页面简单服务端渲染 |
| 进程管理 | pm2 或 systemd | 生产常驻 + 重启 |
| TLS | Caddy 或 nginx 反代 | Caddy 自动证书，推荐 |

> **已替你决定（可推翻，都是两-way door）：**
> - 端口：Express 监听 `PORT`（默认 3000），反代负责 443。
> - 无 lowdb / 无数据库依赖。若文章 > 100 篇或需要复杂筛选，再评估迁移 SQLite（better-sqlite3）。
> - 单 admin 密码（env），不做用户表。需要多人协作再加 bcrypt + users.json。

---

# 3. 数据模型（JSON Schema）

沿用 V1.0 第 12 节 schema，补充状态、引用关系、校验字段。

## 3.1 `data/categories.json`

```json
[
  {
    "id": "smart-home-security",
    "name_en": "Smart Home Security",
    "name_zh": "智能安防与门禁",
    "slug": "smart-home-security",
    "parent_id": null,
    "description": "Cameras, video doorbells, smart locks, and sensors for safer homes.",
    "icon": "shield"
  },
  {
    "id": "smart-locks",
    "name_en": "Smart Locks",
    "name_zh": "智能门锁",
    "slug": "smart-locks",
    "parent_id": "smart-home-security",
    "description": "Renter-friendly and permanent smart locks.",
    "icon": "lock"
  }
]
```

## 3.2 `data/products.json`（产品库 —— 共享，被文章引用）

```json
[
  {
    "id": "prod_yale-assure-2",
    "brand": "Yale",
    "name": "Yale Assure Lock 2",
    "slug": "yale-assure-lock-2",
    "category_id": "smart-locks",
    "image": "/uploads/yale-assure-2.webp",
    "affiliate_url": "https://www.amazon.com/dp/B0XXXXXXXX?tag=yourtag-20",
    "asin": "B0XXXXXXXX",
    "affiliate_disclosure_required": true,
    "last_checked": "2026-06-14",
    "rating_editorial": 8.7,
    "award": "Best Overall",
    "pros": ["Easy to install", "Works with major smart home platforms"],
    "cons": ["Some features require a subscription"],
    "price_note": "Mid-range",
    "specs": {
      "compatibility": "Alexa, Google Home, Matter",
      "power": "Battery",
      "installation": "Retrofit",
      "subscription": "Optional"
    }
  }
]
```

> `affiliate_url` + `asin` + `last_checked` 字段就是"联盟链接集中管理"的数据基础（§3.4 / §5.4）。**不需要单独的 affiliate-links.json**——链接是产品的属性，集中管理是一个 admin 视图，不是独立数据。这是避免不必要间接层的第一性原理决定。

## 3.3 `data/articles.json`（榜单文章，含草稿/发布状态）

```json
[
  {
    "id": "best-smart-locks-for-renters",
    "title": "Best Smart Locks for Renters of 2026",
    "slug": "best-smart-locks-for-renters",
    "category_id": "smart-locks",
    "status": "published",                       // draft | published
    "published_at": "2026-06-14T00:00:00.000Z",  // null 当 status=draft
    "updated_at": "2026-06-14T00:00:00.000Z",
    "author": "Author Name",
    "reviewer": "Editor Name",
    "has_affiliate_links": true,                 // true → 渲染时自动注入披露
    "seo": {
      "meta_title": "Best Smart Locks for Renters (2026) — No Drilling Needed",
      "meta_description": "We compared renter-friendly smart locks...",
      "canonical": "/best-smart-locks-for-renters/",
      "og_image": "/uploads/og-smart-locks.webp"
    },
    "intro": "We compared renter-friendly smart locks based on installation...",
    "top_picks": ["prod_yale-assure-2", "prod_xxx-2", "prod_xxx-3"],  // 引用 product.id
    "body_md": "## How we picked\n\n...Markdown 正文...",
    "buying_guide_sections": ["Compatibility", "Installation", "Subscription costs", "Battery life"],
    "faqs": [
      { "question": "Can renters install smart locks?", "answer": "Some retrofit smart locks are renter-friendly..." }
    ],
    "verdict": "Bottom line: ..."
  }
]
```

**关键约束：**
- `top_picks[]` 存的是 **product.id 引用**，不内联产品数据。改产品优缺点 → 所有引用它的文章自动同步（产品库管理的核心收益）。
- `status: draft` 的文章：公开 API **不返回**、不在 sitemap、前端若误访问需 noindex（见 §6.3）。
- `has_affiliate_links: true` → 前端在文章顶部自动渲染 V1.0 §8.3 披露条，不靠手动。

## 3.4 数据关系

```
article.top_picks[] ──id──▶ product.id
                               │
                               ├── affiliate_url  ──▶ Amazon（集中管理在此编辑）
                               ├── last_checked   ──▶ §5.4 过期提醒
                               └── category_id    ──▶ category.id

article.category_id ──id──▶ category.id
```

**解析规则（前端读 API 时）：** 服务端在返回 article 时**自动展开** `top_picks` 为完整 product 对象（前端不发起 N 次请求）。失效的 product 引用（id 找不到）→ 该项返回 `null` 并记日志（§8），不静默吞掉。

## 3.5 Zod 校验

每个 schema 一个 Zod 定义，**写入前必须通过**。这是 JSON 无 schema 约束的唯一防线。

```js
// server/lib/validate.js
import { z } from 'zod';

export const ProductSchema = z.object({
  id: z.string().regex(/^prod_[a-z0-9-]+$/),
  brand: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  category_id: z.string(),
  image: z.string().startsWith('/uploads/'),
  affiliate_url: z.string().url().startsWith('https://www.amazon.com/'),
  asin: z.string().regex(/^B[0-9A-Z]{9}$/),
  affiliate_disclosure_required: z.boolean(),
  last_checked: z.string().datetime(),
  rating_editorial: z.number().min(0).max(10),
  award: z.string().optional(),
  pros: z.array(z.string()).default([]),
  cons: z.array(z.array(z.string())).default([]) && z.array(z.string()).default([]),
  price_note: z.enum(['Budget', 'Mid-range', 'Premium', 'Price varies']).default('Price varies'),
  specs: z.record(z.string()).default({}),
});
// ArticleSchema / CategorySchema 同理
```

---

# 4. API 设计

## 4.1 公开读 API（前端用，无需鉴权）

| 方法 | 路径 | 返回 | 缓存 |
| --- | --- | --- | --- |
| GET | `/api/categories` | 全部分类树 | `Cache-Control: public, max-age=3600` |
| GET | `/api/categories/:slug` | 单分类 + 子分类 | `max-age=3600` |
| GET | `/api/articles?category=:slug&page=1` | 已发布文章列表（摘要） | `max-age=300, stale-while-revalidate=600` |
| GET | `/api/articles/:slug` | 单篇文章 + `top_picks` 已展开为完整 product | `max-age=300` |
| GET | `/api/products/:id` | 单产品 | `max-age=3600` |
| GET | `/api/products?category=:slug` | 该分类下产品 | `max-age=3600` |

**规则：**
- 所有公开端点**只返回 `status: published`** 的文章。草稿永远 404（即使猜到 slug）。
- `GET /api/articles/:slug` 返回时自动注入 `disclosure` 字段（当 `has_affiliate_links` 为 true）。
- 失效的产品引用 → `top_picks` 中该项为 `null`，响应头加 `X-Data-Warnings: stale-product-ref`。

## 4.2 Admin 写 API（需 session + CSRF）

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| POST | `/admin/login` | 登录（密码校验 → 建 session） |
| POST | `/admin/logout` | 登出 |
| GET | `/admin/api/articles` | 全部文章（含草稿） |
| POST | `/admin/api/articles` | 新建（草稿） |
| PUT | `/admin/api/articles/:id` | 更新（含 publish / unpublish 状态切换） |
| DELETE | `/admin/api/articles/:id` | 删除 |
| GET / POST / PUT / DELETE | `/admin/api/products[/:id]` | 产品库 CRUD |
| POST | `/admin/api/images` | 图片上传 |
| GET | `/admin/api/dashboard` | 计数 + 草稿列表 + 过期链接提醒 |

**缓存策略：** 所有 admin 写 API 响应（POST/PUT/DELETE）附加 `Cache-Control: no-cache` 头，确保 admin 保存后前端公开 API 不会因缓存滞后过久。配合 §4.1 公开 API 的 `stale-while-revalidate` 使用。

## 4.3 请求/响应示例

新建草稿：
```http
POST /admin/api/articles
Content-Type: application/json
X-CSRF-Token: <token>

{
  "title": "Best Smart Locks for Renters of 2026",
  "slug": "best-smart-locks-for-renters",
  "category_id": "smart-locks",
  "status": "draft"
}
```
响应 `201`：
```json
{ "id": "best-smart-locks-for-renters", "status": "draft", "created_at": "..." }
```

发布（状态切换）：
```http
PUT /admin/api/articles/best-smart-locks-for-renters
{ "status": "published" }
```

## 4.4 状态码与错误格式

统一错误体：
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "slug must match /^[a-z0-9-]+$/", "field": "slug" } }
```

| code | HTTP | 触发 |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Zod 校验失败 |
| `UNAUTHORIZED` | 401 | 未登录访问 admin 写 API |
| `FORBIDDEN` | 403 | CSRF token 缺失/不匹配 |
| `NOT_FOUND` | 404 | slug/id 不存在；草稿被公开 API 访问 |
| `CONFLICT` | 409 | slug 重复 |
| `STORE_ERROR` | 500 | JSON 读写失败（§7） |
| `RATE_LIMITED` | 429 | 登录失败次数过多 |

---

# 5. Admin 后台

## 5.1 页面与路由

```
/admin/login            登录页
/admin                  仪表盘（文章数、草稿数、过期链接数）
/admin/articles         文章列表（状态筛选：全部/草稿/已发布）
/admin/articles/new     新建文章
/admin/articles/:id     编辑文章
/admin/products         产品库列表
/admin/products/new     新建产品
/admin/products/:id     编辑产品
/admin/links            联盟链接集中管理（所有产品链接一览）
```

## 5.2 文章编辑器

表单字段（对应 §3.3 schema）：
- **基础**：title、slug（自动从 title 生成，可改）、category_id（下拉）、status（草稿/已发布按钮）
- **SEO**：meta_title、meta_description、canonical、og_image
- **SEO 预览面板**：编辑页显示 Google 搜索结果实时预览框（标题/描述/URL），meta_title 超 60 字符或 meta_description 超 160 字符时红色提示
- **正文**：`intro`（短文本）、`body_md`（textarea，Markdown）、`verdict`
- **结构化**：top_picks（产品选择器，从产品库多选拖排序）、buying_guide_sections（标签输入）、faqs（动态数组：question/answer 行）
- **合规**：`has_affiliate_links` 复选框（默认勾选，当 top_picks 非空）

> 编辑器使用 **EasyMDE**（或 ToastUI Editor）实现富文本 Markdown 编辑 + 实时预览。在保存前即可看到渲染效果。引入方式：前端加载 EasyMDE CSS/JS 库，将 `body_md` textarea 初始化为 EasyMDE 实例。确保配置不启用原始 HTML 输出（与 §6 Markdown XSS 缓解一致）。

## 5.3 产品库管理

完整 V1.0 Product schema 表单：brand、name、image（上传）、affiliate_url、asin、rating_editorial、award、pros[]、cons[]、price_note、specs{}。产品被文章引用时不允许直接删除（提示"被 N 篇文章引用"，改为归档）。

## 5.4 联盟链接集中管理（扩展）

`/admin/links` 页面：一张表，列出所有产品的 `affiliate_url` / `asin` / `last_checked`，可逐行编辑。
- **过期提醒**：`last_checked` 超过 90 天 → 行标黄 + 仪表盘计数。
- 编辑某行 = 更新该产品的 `affiliate_url` → 所有引用它的文章**立即**反映（因为文章只存 id 引用）。
- 这就是 V1.0 §13.2 "Amazon 链接会失效"的运维解法：一处改，处处新。

## 5.5 草稿/发布工作流（扩展）

- 新建默认 `status: draft`。
- "保存草稿"与"发布"两个按钮。发布时写 `published_at`。
- 可"取消发布"（published → draft），文章立即从公开 API 消失。
- 草稿不会被 sitemap 收录（sitemap 生成器过滤 status）。

## 5.6 图片上传

- `POST /admin/api/images`（multipart）→ 校验类型（webp/jpeg/png/avif）+ 大小（≤ 2MB）→ 存 `/uploads/<uuid>.<ext>` → 返回路径。
- 文件名用 uuid，**不用用户原始名**（防路径穿越、防中文/特殊字符问题，见 §6.4）。
- admin 在产品/文章表单里上传后，路径自动填入 `image` / `og_image` 字段。

---

# 6. 安全（威胁模型）

> V1.0 没有后端安全章节，这是本文档新增的强制内容。admin 暴露在公网，零鉴权 = 任何人可改文章 / 注入联盟链接 / 塞 XSS。以下是不可妥协项。

| 威胁 | 缓解 |
| --- | --- |
| 未授权 admin 写 | 所有 `/admin/api/*` 写方法挂 session 中间件；未登录 → 401。 |
| CSRF（跨站伪造写） | state-changing 请求强制 `X-CSRF-Token`（双提交 Cookie）。缺失/不匹配 → 403。 |
| Markdown XSS | markdown-it 默认不透传原始 HTML；若需开 HTML，配白名单 + DOMPurify。 |
| 草稿泄露 | 公开 API 只返回 published；草稿 slug → 404；前端预览路由加 `noindex`。 |
| 图片上传攻击 | 类型白名单 + 大小上限 + uuid 重命名 + 固定 `/uploads` 目录（无路径穿越）。 |
| 登录爆破 | 登录失败计数 + IP 限流（5 次/15 分钟 → 429）。 |
| 密钥泄露 | `.env` 进 `.gitignore`；`SESSION_SECRET` 与 `ADMIN_PASSWORD` 只从 env 读。 |
| 大请求体 DoS | `express.json({ limit: '1mb' })`；multipart 总大小限制。 |

**鉴权流程：**
```
登录: POST /admin/login {password}
  → 比对 process.env.ADMIN_PASSWORD（常量时间比较）
  → 成功: req.session.user = { role: 'admin' }; Set-Cookie sessionid (HttpOnly, Secure, SameSite=Lax)
  → 失败: 401 + 计数

后续写请求: cookie 带 sessionid + header 带 X-CSRF-Token（与 cookie 中 csrf 双提交）
  → 两道都过才放行
```

> 单 admin 密码够 MVP。需要多人协作时：`data/users.json` + bcrypt 哈希 + 角色（editor/admin），登录流程不变。

---

# 7. 数据完整性与并发

这是 JSON 存储最大的风险点，也是本文档的技术核心。

## 7.1 原子写实现

`server/lib/store.js` —— **两个机制叠加**：
1. **原子替换**：写临时文件 → `rename` 覆盖（rename 在同分区是原子的，要么全成要么全不成）。
2. **写串行化**：所有写操作进同一个 Promise 链，避免两个写交叉读到旧数据。

```js
// server/lib/store.js
import { writeFile, readFile, rename, mkdir } from 'node:fs/promises';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { dirname } from 'node:path';
import { ArticleSchema, ProductSchema, CategorySchema } from './validate.js';

// 串行化写：所有写排队执行，杜绝并发交叉
let writeChain = Promise.resolve();

export async function readJSON(file) {
  const raw = await readFile(file, 'utf8');     // 读失败 → 抛 STORE_ERROR，不返回 []
  return JSON.parse(raw);
}

export function writeJSON(file, data) {
  // 每个写挂在链尾，保证串行
  writeChain = writeChain.then(() => writeAtomic(file, data)).catch(e => { throw e; });
  return writeChain;
}

async function writeAtomic(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await rename(tmp, file);                       // 原子替换
}
```

## 7.2 写入流程（带校验）

```
admin PUT /admin/api/articles/:id
  → Zod 校验 payload（VALIDATION_ERROR 400）
  → 读 articles.json
  → 更新目标记录
  → Zod 校验整份 articles.json（防止脏数据落盘）
  → writeJSON(原子写) → 返回 200
  → 失败任一步: STORE_ERROR 500 + 日志（不静默）
```

## 7.3 备份

自动 git 备份未进范围，但**强推**至少做到：
```bash
git init
echo -e "node_modules/\nuploads/\nserver/.env" > .gitignore
git add data/   # data/*.json 进版本控制 —— 内容即代码
```
手动 `git commit` 即可回滚（JSON 文件 revert + 重启 = 瞬间回退到任意历史版本，这是 JSON 相对数据库的杀手锏）。若想要每次 admin 保存自动 commit，是一个 ~20 行的 post-write hook，后续可加。

---

# 8. 错误处理与可观测

**零静默失败原则：** 任何失败必须对系统（日志）和用户（错误响应）可见。

## 8.1 错误命名

| 错误类 | 何时抛 | 谁捕获 | 用户见 |
| --- | --- | --- | --- |
| `ValidationError` | Zod 失败 | admin 路由 | 400 + 字段 |
| `UnauthorizedError` | 未登录写 | auth 中间件 | 401 |
| `NotFoundError` | slug/id 不存在、草稿被公开访问 | 路由 | 404 |
| `ConflictError` | slug 重复 | 路由 | 409 |
| `StoreError` | JSON 读/写失败 | store.js | 500 |
| `RateLimitError` | 登录爆破 | 限流中间件 | 429 |

**禁止** `catch (e) {}` 吞错。所有 catch 必须记日志或重抛。

## 8.2 日志

```js
// 结构化日志（stdout，由 pm2/systemd 收集）
{ level: 'info',  ts, method, path, status, ms }
{ level: 'warn',  ts, msg: 'stale product ref', article, product }   // 失效引用
{ level: 'error', ts, msg: 'store write failed', file, err }          // 写失败
{ level: 'error', ts, msg: 'login failed', ip, count }                // 爆破
```

## 8.3 健康检查

`GET /health` →
```json
{ "ok": true, "data": { "articles": 12, "products": 34, "drafts": 3 } }
```
读不到 JSON → `{ "ok": false, "error": "STORE_ERROR" }` + 503。用于部署后验证 + 反代健康探测。

---

# 9. 部署与回滚

## 9.1 部署形态

```
Internet ──443──▶ Caddy（自动 TLS）──▶ Express:3000
                                         ├─ /            → site/dist（前端静态）
                                         ├─ /api/*       → 公开读
                                         ├─ /admin/*     → 后台
                                         └─ /uploads/*   → 图片
```
- 进程：`pm2 start server/index.js --name cms`
- 前端构建产物放 `site/dist/`，由 Express `express.static` 托管。

## 9.2 环境变量（`server/.env`）

```
PORT=3000
NODE_ENV=production
ADMIN_PASSWORD=<长随机串>
SESSION_SECRET=<长随机串>
DATA_DIR=../data
UPLOAD_DIR=../uploads
CSRF_SECRET=<长随机串>
```

## 9.3 回滚

JSON 存储 = 极简回滚：
```bash
git revert <commit> -- data/articles.json   # 或 data/ 整目录
pm2 restart cms
```
数据库要写迁移脚本才能回滚的事，这里一条 git 命令搞定。**前提：data/ 进了 git。**

---

# 10. 测试策略

> V1.0 偏好"宁可测试多"。以下是必测项。

| 层级 | 测试 | 优先级 |
| --- | --- | --- |
| 单元 | `writeJSON` 并发安全：50 个并发写，断言最终 JSON 合法且无损坏 | P0 |
| 单元 | Zod schema：合法/非法 payload 各覆盖 | P0 |
| 单元 | markdown sanitize：`<script>` 输入不出现在输出 | P0 |
| 集成 | 草稿不可被公开 API 访问（GET /api/articles/:draft-slug → 404） | P0 |
| 集成 | 未登录 POST /admin/api/articles → 401；缺 CSRF → 403 | P0 |
| 集成 | 产品引用解析：top_picks 含失效 id → 该项 null + 警告头 | P1 |
| 集成 | 联盟链接更新后，文章 API 返回新链接 | P1 |
| 集成 | slug 重复 → 409 | P1 |
| E2E | 登录 → 新建草稿 → 发布 → 公开 API 可见 → 取消发布 → 不可见 | P1 |

**并发写测试（P0，最关键）：** 这是 JSON 存储的命门，必须有测试钉死。

```js
// tests/store.concurrent.test.js
import { writeJSON, readJSON } from '../server/lib/store.js';

it('survives 50 concurrent writes without corruption', async () => {
  await Promise.all(Array.from({ length: 50 }, (_, i) =>
    writeJSON(file, { i, data: 'x'.repeat(1000) })));
  const final = await readJSON(file);          // 不抛 JSON.parse 错 = 没损坏
  expect(final).toBeDefined();
});
```

---

# 11. 失败模式与缓解表

| # | 失败模式 | 触发 | 检测 | 缓解 |
| --- | --- | --- | --- | --- |
| 1 | JSON 并发写损坏 | 两个 admin 同时保存 | 读时 JSON.parse 抛 | §7 原子写 + 串行化（P0 测试） |
| 2 | admin 未鉴权被攻破 | 零鉴权部署 | 401 日志 | §6 session + CSRF + 限流 |
| 3 | 草稿被 Google 索引 | 公开 API 返回了草稿 | sitemap 审计 | §4 只返回 published + noindex |
| 4 | Amazon 链接失效无人知 | 链接过期 | last_checked > 90 天 | §5.4 集中管理 + 过期提醒 |
| 5 | 联盟披露漏标 | 手动忘加 | has_affiliate_links 审计 | §3.3 自动注入，不靠手动 |
| 6 | 产品引用失效 | 删除了被引用产品 | X-Data-Warnings 头 | §3.4 不允许硬删，归档 |
| 7 | 图片上传 XSS/穿越 | 恶意文件名 | 上传日志 | §6.4 uuid + 白名单 + 大小限 |
| 8 | 误删 JSON 无备份 | 手滑 rm | — | §9.3 data/ 进 git |
| 9 | Express 崩溃全站挂 | 未捕获异常 | pm2 重启计数 | pm2 自动重启 + 健康检查 |
| 10 | 登录爆破 | 自动化撞库 | 失败计数日志 | §6 IP 限流 → 429 |

---

# 12. MVP 实现顺序

按依赖排序，每步可独立验证：

| 阶段 | 任务 | 产出 |
| --- | --- | --- |
| 1 | 项目骨架 + `git init` + `.gitignore` + `data/` 种子（categories/products/articles 各 1 条）+ Zod schemas | 可读的 JSON |
| 2 | `store.js` 原子写 + **并发测试**（P0） | 存储层可靠 |
| 3 | Express + 公开读 API（§4.1）+ `/health` | 前端可消费 |
| 4 | auth 中间件（session + 密码 + CSRF + 限流）+ 登录页 | 写 API 安全 |
| 5 | 产品库 CRUD（§5.3） | 产品库可用 |
| 6 | 文章 CRUD + 草稿/发布（§5.2/5.5）+ top_picks 引用解析 | 核心功能 |
| 7 | 联盟链接集中管理页（§5.4）+ 过期提醒 | 扩展完成 |
| 8 | 图片上传（§5.6） | 资产闭环 |
| 9 | 联盟披露自动注入（响应里加 disclosure 字段） | 合规闭环 |
| 10 | 集成测试（§10 P0/P1） | 质量门 |
| 11 | pm2 + Caddy 部署脚本 + 健康检查验证 | 可上线 |

---

# 13. 与 V1.0 的对齐说明

| V1.0 建议 | 本文档决策 | 说明 |
| --- | --- | --- |
| §14 推荐 Next.js/Astro/Nuxt + Headless CMS | 自建 Node Headless CMS + 前端独立 | 前端仍可继续用 Astro/Next，只是 CMS 从厂商换成本文 Node 层 |
| §14 CMS = Sanity/Strapi/WordPress | Express + JSON | MVP 阶段替代；> 100 篇文章或多人协作时评估迁移 |
| §12 CMS schema | 沿用并扩展（加 status/seo/has_affiliate_links） | 完全兼容，仅增字段 |
| §13 联盟合规 | `has_affiliate_links` 自动注入披露 | 把"手动记得披露"变成系统强制 |
| §13.2 价格/链接处理 | 联盟链接集中管理 + last_checked | 运维层解 V1.0 提的"链接失效"问题 |
| §14.1 性能目标（LCP<2.5s） | 前后分离 + API 缓存头 | 不因加后端而破性能目标 |
| §11 SEO schema | 文章 SEO 字段在 admin 可编辑 | 由前端渲染层落地 schema，本文档只供数据 |

> **下一步建议：** 文档已落地，可直接进入 §12 阶段 1（骨架 + 种子数据 + Zod）。需要我开工实现时说一声；想先 `/plan-eng-review` 做一轮工程架构再审，或先做前端 `/plan-design-review`，也可以。
