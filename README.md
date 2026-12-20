# LabelsKit

辅料定制平台（LabelsKit.com）— Phase 1 首页样式库。

单 Cloudflare Worker：Vite + React 19 SPA + Hono API，绑定 D1 / R2 / KV。

## 技术栈

| 层 | 选型 |
|----|------|
| 运行时 | Cloudflare Workers（staging / production 隔离） |
| 前端 | React 19 + TypeScript + Vite + React Router + Tailwind |
| API | Hono |
| 数据 | D1 + Drizzle ORM（项目/用户）；样式库 Phase 1 为 mock API |
| 文件 | R2（`FILES`） |
| 缓存/会话 | KV |
| 可观测性 | Workers Logs + Traces |

产品需求以 [`docs/pdr.md`](docs/pdr.md)（**PDR v1.1**，2026-12-07）为准。视觉基线为 PDR **Visual C**（纺织工作室编辑型），色值见 `src/react-app/styles/tokens.css`。

## Phase 1 范围

- 首页：分类、风格/服装筛选、样式卡、套装卡、参考价、MOQ
- CTA「用此样式定制」进入 `/products/:slug` 详情路由壳
- 数据来自 `GET /api/catalog`（seed mock），不写死在组件内
- MVP 物料：主唛、码标、洗水唛、基本款吊牌（见 PDR v1.1）

## 模板、工作台与工厂稿

首页可选固定套装，也可以分别选主唛、码标和洗水标，一次创建一个项目。已有单件项目可在画布左侧从模板补缺件；移动整标只改变工作区摆放，不改成品规格或标内图文坐标。

确认保存后，在「预览生产工单」按件下载 SVG，与工单一起交付。SVG 是按毫米输出的成品正面，不是展开刀版；折叠件需由工厂确认展开、背面和折回版位。文字未转曲也未嵌入字体，需确认字体与换行。支持的 PNG/JPEG 会内嵌；缺失或不兼容素材以导出提示为准。若模板参数无法确认正面可印区，只暂停该件 SVG，既有 JSON 导出和人工确认流程仍可使用。

## 本地开发

要求：Node 22+ 或 [Bun](https://bun.sh)；Cloudflare 账号仅在远程部署时需要。

```bash
bun install          # 或 npm install
bun run db:migrate:local
bun run dev          # http://localhost:5173
```

本地由 `@cloudflare/vite-plugin` 在 Workers 运行时中同时跑 SPA 与 API，并模拟 D1 / R2 / KV。

冒烟检查：

- 页面：`/`、筛选 `/?category=care_label&style=minimal`、`/products/eu-us-bilingual-minimal-care`
- API：`GET /api/health`、`GET /api/meta`、`GET /api/catalog`、`GET /api/catalog/meta`

```bash
bun run build
bun run check        # tsc + build + wrangler dry-run
bun run test         # 单元测试与 Miniflare D1/R2 回归
bun run test:browser # 使用已安装的 Chrome；可用 CHROME_PATH 指定，不启动预览
```

## 目录

```
src/
  shared/        # 前后端共享类型
  react-app/     # SPA（首页样式库 + Visual C）
  worker/        # Hono API + catalog mock + Drizzle
wrangler.jsonc   # Workers 绑定与 env 隔离
```

## 许可

Private — LabelsKit / leon yam.
