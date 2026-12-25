# LabelsKit agent notes

- Stack: single Cloudflare Worker (Vite React SPA + Hono), D1/Drizzle, R2, KV. No Next.js/vinext for v1.
- Environments: edit `wrangler.jsonc` `env.staging` / `env.production` separately; never share D1/R2/KV across them.
- After changing bindings: `bun run cf-typegen`.
- Schema changes: edit `src/worker/db/schema.ts` → `bun run db:generate` → migrate local/staging/production.
- Visual C CSS tokens live in `src/react-app/styles/tokens.css` (PDR freeze). Do not introduce purple/glow SaaS themes.
- Phase 1: home style library from `/api/catalog` mock seed (`src/worker/catalog/seed.ts`). Do not hardcode catalog rows in React components.
- Shared catalog types: `src/shared/catalog.ts`.
- Out of scope until later phases: full detail editor, canvas, quote, AI, payment, Cloudflare remote deploy.

## Visual & Preview Verification Guardrails

- Single source of truth for sewing geometry: `src/shared/sew-guide-geometry.ts` + `src/react-app/components/SewGuideOverlaySvg.tsx`. Never duplicate ad-hoc CSS margin-offset line hacks across preview surfaces.
- Browser tests for UI or preview changes must assert `getBoundingClientRect()` geometric containment (strict inset where applicable), not only DOM `count()`, covering `/configure`, `/canvas`, and `/products/:slug`.
- Live E2E verification on `https://www.labelskit.com` must inspect close-up screenshots of every affected preview state (`实缝效果` default, `车缝位辅助` ON, `规格线稿`) before reporting complete.
