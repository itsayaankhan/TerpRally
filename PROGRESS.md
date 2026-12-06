# TerpRally progress

## Development checkpoint

Stage 1 is complete on `feat/phase-1-multiplayer`. The implementation baseline is commit `79eea3c`.

## Stage 1

- Recovered the session migration and shared contracts on `feat/phase-1-multiplayer`.
- Wired protected creation and start, shareable code and QR, persistent browser identity, synchronized trivia, and persistent scoring.
- Added a presenter at `/presenter`, player links at `/play/[code]`, and a read-only board at `/board/[code]`.
- Stage 1 uses shared placements for ties. The product specification defines the later championship tiebreaker.

## Stage 2 entry points

- `src/server/sessions.ts`, `src/competition/contracts.ts`, and `src/competition/timeline.ts` drive session snapshots and progression.
- `supabase/migrations/202612050002_sessions.sql` owns current state transitions and persistence.
- `postman/specs/terprally.yaml` documents the API. `docs/PRODUCT.md` defines content and scoring requirements.
- Remaining work includes multi-question trivia, creative submissions and balanced voting, protected clue reveals, persisted championship tie ordering, and prize presentation.

## Verification

- Passed formatting, ESLint, Next.js route type generation and TypeScript, unit tests, and the production build.
- Passed `npm run test:lobby` against the local production build with PGlite. It verifies three independent identities, presenter authorization, answer privacy, duplicate and late answer rejection, and fresh-session isolation.
- Passed a Chrome smoke test with three isolated browser contexts, the presenter and board, code entry, QR rendering and barcode decoding, answer locking, refresh, and stable results.
- Postman’s OpenAPI syntax check passed.

## Known gaps

Standalone PostgreSQL and hosted deployment remain unverified.
