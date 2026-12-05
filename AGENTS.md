# LabelsKit agent notes

- Stack: single Cloudflare Worker (Vite React SPA + Hono), D1/Drizzle, R2, KV. No Next.js/vinext for v1.
- Environments: edit `wrangler.jsonc` `env.staging` / `env.production` separately; never share D1/R2/KV across them.
- After changing bindings: `bun run cf-typegen`.
- Schema changes: edit `src/worker/db/schema.ts` → `bun run db:generate` → migrate local/staging/production.
- Visual C CSS tokens live in `src/react-app/styles/tokens.css` (PDR freeze). Do not introduce purple/glow SaaS themes.
- Phase 0 only: no real catalog, canvas editor, quote engine, AI, or payment.
