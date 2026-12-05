# LabelsKit

辅料定制平台（LabelsKit.com）— Phase 0 骨架。

单 Cloudflare Worker：Vite + React 19 SPA + Hono API，绑定 D1 / R2 / KV。**不要**在本仓库实现 Phase 1+（真实样式库、完整画板、报价、AI、支付）。

## 技术栈

| 层 | 选型 |
|----|------|
| 运行时 | Cloudflare Workers（staging / production 隔离） |
| 前端 | React 19 + TypeScript + Vite + React Router + Tailwind |
| API | Hono |
| 数据 | D1 + Drizzle ORM |
| 文件 | R2（`FILES`） |
| 缓存/会话 | KV |
| 可观测性 | Workers Logs + Traces |

视觉基线为 PDR **Visual C**（纺织工作室编辑型），色值见 `src/react-app/styles/tokens.css`。

## 本地开发

要求：Node 22+ 或 [Bun](https://bun.sh)；Cloudflare 账号仅在远程部署时需要。

```bash
bun install          # 或 npm install
bun run db:migrate:local
bun run dev          # http://localhost:5173
```

本地由 `@cloudflare/vite-plugin` 在 Workers 运行时中同时跑 SPA 与 API，并模拟 D1 / R2 / KV。

冒烟检查：

- 页面：`/`、`/products/demo`、`/canvas`、`/custom`、`/admin`
- API：`GET /api/health`、`GET /api/meta`、`GET /api/schema-smoke`（需先跑本地迁移）

```bash
bun run build
bun run check        # tsc + build + wrangler dry-run
```

## 环境隔离

`wrangler.jsonc` 顶层为本地/默认配置；`env.staging` 与 `env.production` 使用独立 Worker 名、D1、R2、KV。

| 环境 | Worker 名 | D1 | R2 | KV |
|------|-----------|----|----|----|
| local / default | `labelskit` | `labelskit-db` | `labelskit-files` | placeholder |
| staging | `labelskit-staging` | `labelskit-db-staging` | `labelskit-files-staging` | placeholder |
| production | `labelskit` | `labelskit-db` | `labelskit-files` | placeholder |

`vars.APP_ENV` / `APP_VERSION` 标记运行环境与版本。

### 首次远程部署（需 Cloudflare 账号）

占位 `database_id` / KV `id` 仅供本地。远程前请创建真实资源并写回 `wrangler.jsonc`：

```bash
bunx wrangler login
bunx wrangler d1 create labelskit-db-staging
bunx wrangler d1 create labelskit-db
bunx wrangler r2 bucket create labelskit-files-staging
bunx wrangler r2 bucket create labelskit-files
bunx wrangler kv namespace create labelskit-kv-staging
bunx wrangler kv namespace create labelskit-kv

bun run db:migrate:staging
bun run deploy:staging
# 测试确认后再：
bun run db:migrate:production
bun run deploy:production
```

可选：复制 `.dev.vars.example` → `.dev.vars`（Phase 0 无必填密钥）。

## 数据模型（占位）

Drizzle schema：`src/worker/db/schema.ts`

- `users` — 用户占位
- `templates` — 商品模板占位
- `projects` — 设计项目
- `design_items` — 项目内物料（DesignItem）
- `user_state` — 用户状态 KV 式占位

生成迁移：`bun run db:generate`  
应用本地：`bun run db:migrate:local`

## 目录

```
src/
  react-app/     # SPA（路由壳 + Visual C）
  worker/        # Hono API + Drizzle
wrangler.jsonc   # Workers 绑定与 env 隔离
```

## 许可

Private — LabelsKit / leon yam.
