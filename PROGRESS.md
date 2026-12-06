# TerpRally progress

## Stage 2 checkpoint before Stage 2.1

- Bucket Blitz uses a court-first phone layout, immediate local flight, server-confirmed shot feedback, and shared perspective geometry for rendering and scoring. The opening basket uses a forgiving straight swipe. Later shots vary distance, angle, and tolerance. Retry resends the same attempt.
- The synchronized session runs the opening countdown, Bucket Blitz, a five-second introduction, Clutch Time, and persisted development results. The presenter starts once. Prior sessions retain their original gameplay and results.
- Clutch Time freezes server-generated plays across nine court spots. Joined players receive the current sequence during the watch window. The board receives aggregate activity only. The server records one valid reproduction per play and scores its correct prefix.
- New sessions score unlimited Bucket Blitz shots against the existing countdown. Two-game results are ordered by basket count and also show remembered spots out of available positions. Championship scoring and rewards are scheduled for Stage 3.

## Verification

- Passed formatting, lint, TypeScript, ten unit tests, the production build, and OpenAPI syntax checking.
- Passed the three-identity PGlite production smoke test across both games. It verifies timing, duplicate and late requests, private play data, refresh recovery, and stable results. Verified archived trivia and Bucket Blitz-only results after migration.
- Verified Bucket Blitz in two touch-emulated phone widths and a desktop mouse browser. Inspected the original and redesigned courts and tested immediate flight with a delayed POST response.
- Played both games in three isolated Chrome profiles with 390 px and 360 px touch viewports and a desktop mouse. Verified the refresh and transition paths, visible memory cues and taps, an intentionally missed play, aggregate board updates, and final results. No uncaught browser exceptions were reported.
- Fixed a presenter form-reuse issue found during visual review. Verified that the operator test token did not enter the public event title.
- Timed Bucket Blitz browser verification covered five consecutive touch attempts, a miss, an accepted shot finishing after zero, no further submission at zero, the final score, and a fresh game with a reset timer and score.

## Known issues for Stage 2.1

- Bucket Blitz has reported intermittent shot submission failures. The local smoke tests cover normal, duplicate, and late submissions. The intermittent failure remains open.
- The synchronized round transition works, but its visual polish and pacing need more work before the demo.

## Stage 3 handoff

Insert Terp Takes between the objective games. Use the frozen phase plan and server-validated submissions to build championship scoring, persisted tie resolution, and reward assignment. See `docs/PRODUCT.md` for rules and `README.md` for manual testing.

Physical phones, hosted PostgreSQL, and public deployment remain unverified. Browser automation can inspect authorized sequences and generate valid input.
