# TerpRally progress

## Stage 1 checkpoint

- Pivoted to a Maryland game-day reward competition. Bucket Blitz is the first live minigame.
- Preserved independent sessions, join codes, shareable links and QR, browser identities, synchronized countdowns, and prior session history.
- Bucket Blitz freezes an ordered game plan per session. Standard play gives five shots in 60 seconds. Accelerated play gives three in 30 seconds. Players aim by dragging, see personal outcomes, and resume at their saved attempt after refresh.
- The server validates and recomputes each shot, persists baskets and integer precision, and finalizes temporary round results. The board shows aggregate counts during play. No rewards are assigned in this stage.
- Presenter authentication and the active event survive refresh. The operator can create a new event without changing previous results.

## Verification

- Passed formatting, lint, route generation and TypeScript, six unit tests, production build, and OpenAPI syntax validation.
- Passed the saved three-identity production HTTP smoke test with local PGlite. It covers protection, identical shot configurations, shared deadlines, forged outcome fields, invalid and repeated attempts, late requests, aggregate activity, refresh, and independent sessions.
- Passed a three-profile Chrome run over the LAN origin with two 390 px touch viewports and one desktop mouse. Verified presenter restoration, board activity, the attempt cap, refresh, automatic results, and fresh-session isolation.
- Decoded the actual board QR to its LAN invitation URL. Verified a legacy trivia fixture retained all three archived results after migration.

## Stage 2 handoff

- Extend the ordered plan and phase clock in `src/competition/game-plan.ts` and `src/competition/timeline.ts`. Bucket Blitz reference logic lives in `src/competition/bucket-blitz.ts` and `src/server/bucket.ts`.
- The roadmap and final scoring rules live in `docs/PRODUCT.md`. Startup and LAN instructions are in `README.md`.
- Hosted PostgreSQL, public deployment, and physical phone testing remain unverified. Server validation protects scoring integrity against invalid submissions. Browser automation can still generate valid gestures.
