# TerpRally Agent Instructions

## Product mission

TerpRally is a Maryland-themed, Jackbox-inspired multiplayer game show that improves traditional game-day giveaways through entertaining, skill-based competitions and automated reward distribution.

Our immediate goal is a polished, reliable UMD App Dev Club Hackathon demonstration involving approximately 30 simultaneous participants and a two-minute presentation.

Prioritize functionality, enjoyable gameplay, competitive fairness, mobile responsiveness, and presentation quality over additional features or architectural complexity.

## Current product direction

The complete competition consists of:

- Bucket Blitz: continuous basketball shooting against a moving hoop, unlimited shots within the round duration, immediate ball replenishment, and accurate server-validated scoring.
- Clutch Time: a short, progressively challenging basketball-themed sequence memory game.
- Terp Takes: a Jackbox-inspired creativity game with humorous Maryland prompts, moderated submissions, anonymous head-to-head voting, and balanced response exposure.

Bucket Blitz and Terp Takes are the flagship experiences. Clutch Time is a supporting game.

The proposed next championship weighting is 45% basketball, 10% memory, and 45% creativity. Implement this only when explicitly assigned, and update the product specification, scoring logic, and tests together.

Hide cumulative championship scores and rankings until the final reveal. Immediate personal gameplay feedback is permitted.

Preserve the existing competition modes. Do not add games, change scoring rules, or redesign the product without explicit instructions.

## Development discipline

- Read docs/PRODUCT.md and PROGRESS.md before beginning work.
- Inspect the actual implementation rather than assuming documentation is current.
- Check Git status, active branch, recent commits, and uncommitted changes before editing.
- Preserve existing working functionality and all unrelated changes.
- Treat every task as a focused assignment, not permission to overhaul the entire application.
- Prefer the smallest reliable implementation that accomplishes the requested objective.
- Do not introduce dependencies, infrastructure, architectural rewrites, or unrelated refactoring without a concrete justification.
- If requirements conflict or a significant unrelated defect is discovered, report it rather than silently expanding the task.

## Gameplay quality

- Games should feel like polished mobile arcade or party games, not ordinary web forms.
- Use responsive controls, predictable mechanics, purposeful animation, and immediate feedback.
- Ensure rendered gameplay and authoritative scoring agree.
- Preserve unlimited basketball shooting, moving-hoop behavior, and immediate ball replenishment.
- Difficulty should come from meaningful skill, not unreliable controls or confusing interfaces.
- Keep game transitions short, exciting, and synchronized.
- Prioritize strong Maryland-inspired branding, original graphics, athletic typography, and immersive mobile layouts.
- Do not sacrifice functionality or performance for decorative effects.

## Architecture and multiplayer

- Use strict TypeScript and shared types in src/competition/contracts.ts.
- Keep server-only modules under src/server/.
- The mobile player, read-only stadium board, and protected presenter share one database-backed session engine.
- Freeze each session's game plan, timing, scoring configuration, and content.
- Keep gameplay validation, authoritative deadlines, scoring, and reward authorization on the server.
- Preserve accepted submissions across refreshes, retries, and reconnections.
- Finalization and reward assignment must be atomic and idempotent.
- Use persisted secure random ordering only for exact championship ties after published skill-based tiebreakers.
- Use PGlite for single-process local development and shared PostgreSQL for deployed instances.
- Support approximately 30 simultaneous participants without unnecessary network requests or database operations.
- Never fabricate participants, gameplay, votes, winners, or verification results.

## Collaboration and Git safety

- On feat/frontend, own UI and screens.
- On feat/backend, own API routes, server logic, the competition engine, and SQL.
- Coordinate shared contracts, dependencies, and configuration changes with the other developer.
- Use a separate worktree for concurrent editing by multiple agents.
- Never overwrite, discard, stash, or reset another agent's unfinished changes without explicit authorization.
- Do not switch branches, merge into main, force-push, or push changes unless explicitly requested.
- Keep credentials, environment files, local databases, and generated artifacts out of Git.

## Testing and efficiency

- Run targeted tests relevant to the assigned changes.
- For gameplay changes, inspect actual rendered behavior and test representative interactions where possible.
- For bug fixes, identify the underlying cause and add focused regression coverage.
- Do not repeatedly rerun unrelated full competitions, production builds, or large load-test suites for minor changes.
- Reuse previous verification evidence when the relevant implementation has not changed.
- Run comprehensive checks before integration and release, or when changes materially affect shared infrastructure.
- Clearly distinguish application defects from failures in test automation.
- Never claim a test passed unless it was actually executed successfully.

## Documentation

- Update PROGRESS.md when meaningful functionality or verification status changes.
- Update docs/PRODUCT.md when explicitly approved product rules change.
- Document meaningful HTTP changes in postman/specs/terprally.yaml.
- Add database changes as ordered migrations.
- Keep demo seed data fictional.
- Keep documentation concise and consistent with the actual implementation.

## Completion

Once the assigned task is implemented and relevant verification is complete, stop.

Return a concise summary containing:

- Changes made.
- Files modified.
- Verification performed.
- Remaining limitations or issues.

Do not automatically proceed to another milestone.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
