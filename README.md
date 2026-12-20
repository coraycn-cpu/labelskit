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

## 后台空白标：实样图 AI 解析

在空白标草稿中上传并预览图片，点击「AI 自动解析」，核对建议及当前值后点「确认并填入草稿」。随后可编辑表单、手工填写未识别项、保存，并使用现有发布检查和发布按钮。新上传的草稿图在发布前需要管理员权限；曾发布的图可继续用于已有项目，旧版图片链接也保持兼容。印字、印刷成分及已有图标保存为运营参考，不会随模板变成客户画布或工厂稿的图文。

解析路由读取 Worker 绑定 `workersAi`。生产环境在 `wrangler.jsonc` 的 `env.production` 声明 `"ai": { "binding": "workersAi" }`，以便按仓库配置部署时保留 Dashboard 上的同名绑定。没有该绑定时解析仍返回未配置，手工上传不受影响。部署责任人确认当前 Cloudflare 账户的 Workers AI 权限、用量和费用政策，并接受 [Meta 模型条款](https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/) 后，才按既有发布流程部署。绑定变更后运行 `bun run cf-typegen`。无需外部密钥；不会自动接受模型条款，也不会自动回退到其他服务。Workers Free 和 Paid 都有每日免费分配，但 [Paid 超出额度可能计费](https://developers.cloudflare.com/workers-ai/platform/pricing/)，启用前需核实。隔离测试使用替身绑定验证接口，并不代表已完成真实调用。

当前使用 [Cloudflare 模型定义](https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/workers-ai-models/llama-3.2-11b-vision-instruct.json) 的原生同步 `Messages` 输入：用户消息的 `content` 包含文字和 `image_url.url`。后者只能是 Worker 从当前草稿已上传的 R2 字节生成的 data URL，不接收外部 HTTP(S) URL，也不回退到已弃用的顶层 `image`。只读取 [同步输出的 `response` 字符串](https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/sync-output.json)，不解析 OpenAI 兼容或 REST 响应包装。LabelsKit 解析仅接收一张 JPEG 或 PNG，文件最大 4 MiB；这是应用限制，不是该模型公布的图片上限。

实测前，账户所有者先读条款并按 [Cloudflare 官方接受步骤](https://developers.cloudflare.com/workers-ai/guides/tutorials/llama-vision-tutorial/#1-agree-to-metas-license)，在目标账户发送仅含 `{"prompt":"agree"}` 的独立请求。公开 Playground 不需要登录，不能用它确认目标账户的接受状态。接受后如已获准试跑，可用同一账户的 [Workers AI REST API](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) 只发一次原生消息请求，用一张非敏感、清晰的小样片，核对 REST 外层的 `result.response` 是否为可解析字符串。该试跑不需部署、不改商品，只验证模型契约，不代替部署后的绑定验收。

## 本地开发

要求：Node 22+ 或 [Bun](https://bun.sh)；Cloudflare 账号仅在远程部署时需要。

```bash
bun install          # 或 npm install
bun run db:migrate:local
bun run dev          # http://localhost:5173
```

本地由 `@cloudflare/vite-plugin` 在 Workers 运行时中同时跑 SPA 与 API，并模拟 D1 / R2 / KV。

本地使用独立的模拟绑定；首次切换到新的本地 D1 标识时，运行上面的本地迁移命令（旧 `.wrangler/state` 不会被删除）。如需打开 `/admin`，在未纳入版本控制的 `.dev.vars` 中设置独立的本地 `ADMIN_TOKEN` 并重启本地进程；不要复用生产口令。没有口令时后台锁定，前台仍可使用。

冒烟检查：

- 页面：`/`、筛选 `/?category=care_label&style=minimal`、`/products/eu-us-bilingual-minimal-care`
- API：`GET /api/health`、`GET /api/meta`、`GET /api/catalog`、`GET /api/catalog/meta`

```bash
bun run build
bun run check        # 模拟 Workers Builds main，校验生产产物再 dry-run，不上传
bun run test         # 单元测试与 Miniflare D1/R2 回归
bun run test:browser # 使用已安装的 Chrome；可用 CHROME_PATH 指定，不启动预览
```

## 生产发布与后台口令

生产 Workers Builds 继续使用 `bun run build` → `npx wrangler deploy`，生产分支为 `main`，根目录为仓库根目录。构建脚本识别 Cloudflare 提供的 `WORKERS_CI=1` 和 `WORKERS_CI_BRANCH=main`，为 Vite 选择 `env.production`，并检查生成配置中的生产目标、D1/R2/KV 和 `workersAi`。后续 Wrangler 在同一工作目录自动使用 Vite 生成的 `dist/labelskit/wrangler.json`；不要跳过构建或传 `--config` 绕开它。本地默认构建仍使用开发配置；需要显式构建生产产物时可执行 `bun run build:production`。`bun run check:production-artifact` 检查已有产物再执行 Wrangler dry-run，会在调用 Wrangler 前拒绝开发产物或占位绑定。GitHub Actions 的 PR 检查不上传；Cloudflare 的分支预览是独立配置，不复制生产口令。

`ADMIN_TOKEN` 是 **Worker 运行时 Secret**，不在仓库 `vars`、GitHub 或 Cloudflare **Build variables and secrets** 中注入。经批准发布后，账户管理员在 **Workers & Pages → labelskit → Settings → Variables and Secrets** 选择 **Add → Secret**，名称填写 `ADMIN_TOKEN`，在本机密码管理器生成并保管高熵口令，只输入 Dashboard 的值栏。**Deploy** 会发布绑定变更，是独立的生产操作，不是只读设置；不要把口令放入聊天、截图、命令参数或日志。

如果所选 Worker 已有同名普通变量，不能直接并存：先让经批准的生产代码版本移除该普通绑定，再创建运行时 Secret。已有同名 Secret 则无需重置；后续 `main` 构建部署目标不变且不在 `vars` 中声明同名变量时，[Wrangler 会保留运行时 Secret](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy)，无需开启 `keep_vars`。`APP_ENV` 由仓库 production 配置管理，不在 Dashboard 手工覆盖。没有运行时 Secret 时，公开页面仍可发布和使用，后台读写返回 `503`。

无密钥值验收：在 Dashboard 的 **Deployments** 检查发布提交及活动版本，在 **Variables and Secrets** 核对名称和类型；用公开首页及 `GET /api/health` 验证前台和 `env: "production"`，再用公开 `GET /api/admin/auth-status` 确认 `required: true`、`configured: true`、`env: "production"`。密钥未加入时 `configured` 应为 `false`。状态接口不验证口令；登录流程由隔离测试覆盖，不用生产后台数据作为探针。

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
