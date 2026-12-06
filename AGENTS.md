# TerpRally agent instructions

- Check Git status and branch ownership before editing. Preserve existing changes. Use a separate worktree for concurrent agent work.
- On `feat/frontend`, own UI and screens. On `feat/backend`, own API routes, server logic, the competition engine, and SQL. Coordinate shared contracts, dependencies, and config changes with the other developer.
- Use strict TypeScript and the shared types in `src/competition/contracts.ts`. Keep server-only modules under `src/server/`. Keep deadlines, scoring, answer keys, and reward authorization on the server.
- Read [docs/PRODUCT.md](docs/PRODUCT.md) for product decisions and [PROGRESS.md](PROGRESS.md) before resuming work. A mobile-first player, read-only board, and protected presenter share one database-backed session engine.
- Favor a reliable, clearly fictional demo with real participation and suspense. Use database deadlines, transactionally lock selected content at start, and withhold answer keys, future clues, correctness, and scores before reveal. Final championship ties use persisted secure random ordering only after the scoring criteria are exhausted.
- Use PGlite for single-process local development and shared PostgreSQL for deployed instances. Keep configuration and content changeable without modifying active sessions.
- Document meaningful HTTP changes in `postman/specs/terprally.yaml`. Add database changes as ordered migrations and keep demo seed data fictional.
- Commit focused changes and check formatting, lint, types, tests, and the production build. Keep credentials and local environment files out of Git.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
