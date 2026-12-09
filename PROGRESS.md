# TerpRally progress

## Hosted PostgreSQL JSON binding

- Production event creation returned SQLSTATE 23514 after authentication succeeded. A read-only check against Supabase reproduced postgres.js binding a serialized game-plan array as a JSON string. Session creation and Clutch Time submission now bind serialized JSON as text before casting to JSONB. All 14 hosted migrations were confirmed present.

## Main branch integration

- Integrated the Maryland theme branch’s red browser theme color, lobby join-code banner, and projector podium cards. The podium uses persisted championship ranks, and the player scorecard, private QR, and three-game flows retain their existing behavior.

## Championship scoring and results

- New Full and Showcase plans freeze 45% Bucket Blitz, 10% Clutch Time, and 45% Terp Takes. When creativity is globally unscored, the objective games use the frozen 45:10 ratio. Earlier plans and Quick retain their original scoring.
- Final player screens show personal placement, overall score, and a game breakdown. The private winner screen retains the example reward reference and claim QR. The projector shows the champion and top three, and presenter and reward copy identify the event as a demo.
- Controlled PGlite fixtures verified both new scoring profiles, legacy scoring, coverage fallback, eligibility and stable winner assignment. Local HTTP and Chromium checks verified reward visibility by identity, personal scorecards at 375 px, and the projector podium.

## Showcase Rally

- The presenter can select Showcase Rally for a 106-second competition. The session freezes the phase lengths, one eight-position Clutch Time sequence, and a cap of three anonymous Terp Takes comparisons per participant. Migration 013 accepts the new mode and applies the stored cap, while legacy plans retain their existing allocation.
- One 30-player automated loopback run against Next.js and PGlite reached public results 106.454 seconds after the Start request. It accepted 300 shots, 30 memory plays, 30 takes, and all 90 assigned votes, with six completed appearances per take and zero unexpected HTTP failures. Creativity counted. Targeted database tests also verified objective fallback when Showcase voting coverage was insufficient.
- Rerun the workload with `TERPRALLY_SHOWCASE=1 npm run test:load:full -- 30` against a local server with `DEMO_OPERATOR_TOKEN` set for both processes. The run exercised the HTTP flow using automated clients.

## Moving-hoop and three-game finale

- In the original `8837H2` development session, the browser displayed Reconnect and the results GET returned HTTP 503. The log identified SQLSTATE `42703` for `championship.distributed_at`. The running embedded connection had schema migrations through 006 while hot-reloaded results code required 007. The frozen plan also identified this invitation as a two-game Quick Rally.
- Development now checks migration filenames on the existing PGlite connection and shares an in-flight migration check. The regression test reproduces the missing-column query on 006 and upgrades the same connection while retaining the session, accepted shot, and private reward. The original invitation returned 404 after Next reloaded against the existing database, so its original results could not be rechecked. The database was not reset.
- New Full Rallies run Bucket Blitz → Clutch Time → Terp Takes → championship. The four-second reveal interval withholds standings and reward ownership from both player and board snapshots. Earlier frozen sessions keep their original rules and order.
- Bucket Blitz uses a smaller, horizontally moving rim with synchronized acceleration and server-verified collision at the descending crossing. Browser touch verification observed consecutive releases 104 ms apart with both basketballs in flight and both responses pending.
- Clutch Time uses 5/7 passes in Quick and 5/7/9 passes in Full. Banked partial plays count only their correct prefix. Draft taps survive a same-tab refresh. A four-player rehearsal exposed missed early cues when Watch polling was late. The server now supplies only the current sequence during preparation and the browser starts rendering it on the scheduled cue timestamps.
- The revised landing, lobby, presenter panel, anonymous comparison cards and private reward screen were exercised in Chromium. Browser verification restored and banked a one-pass draft after a real reload. A 375×460 viewport kept the focused Terp Takes prompt, timer and submit action in view. The Full browser runs maintained moderation retry, anonymous voting, objective fallback for small rooms and authenticated winner-only rewards.
- Concurrent local production cohorts with 1, 2, 3, 10, 30, and 55 entrants completed with zero unexpected HTTP failures. The isolated final production tests with 30 and 55 entrants also completed. They accepted 720 and 1,320 shots respectively. A dedicated three-player run with zero accepted takes finalized using objective scoring. Reopening the load-test database after shutdown confirmed 2,609 persisted shots, nine finalized rewards and zero duplicate shot IDs or session rewards. See the system design for measurements.

## Continuous competition release

- New Quick and Full Rallies use continuous Bucket Blitz with immediate replenishment, independent ball flight and request handling, and server-scored gestures. The database deduplicates a participant's shot ID, rejects altered retries, and accepts new shots only before the authoritative deadline. Frozen sessions retain their original rules.
- Quick and Full keep the 64- and 230-second reveal schedules. Clutch Time submits automatically at the last tap and keeps the 5/7 and 5/7/9 progression. Terp Takes retains screened text, anonymous assignments, and persisted voting. A failed assignment due to invalid data falls back to objective scoring.
- Championship basketball is relative to the highest basket count among eligible players. When no eligible player scores, everyone receives zero basketball credit. Ties use average precision over made shots after the published skill comparisons. Final ranks and the single private reward are still transactional.
- The previous build returned HTTP 503 with SQLSTATE 22023 on a controlled archived-session fixture whose Clutch Time sequences were a JSON object. The current build returned HTTP 200 with final results and no champion for the invalid plan. The regression test runs both versions of finalization against the same fixture.
- The original reported 503 remains unconfirmed. A normal three-player replay on the prior build completed successfully, and an aggregate inspection of the existing local database found no malformed memory plans among 63 arcade sessions. Failure logs now record a request ID, operation, available session and phase context, SQLSTATE, and stack frames.
- In the Quick browser run, the second touch release followed the first by 100 ms with two active balls and requests pending. The run recovered a lost shot response, a lost memory response, and three temporary results errors automatically. It reached the reveal in 64.1 seconds.
- Production loopback on PGlite completed five consecutive Quick Rallies with 1, 3, 30, 45, and 3 entrants, and two overlapping Full Rallies with 3 and 30 entrants. The 30-player Full run accepted 720 shots, 90 plays, 30 takes, and 150 votes. A sustained 30-player Quick run accepted 1,451 shots with 107 ms submission p95. The Full browser reveal occurred at 230.2 seconds. The three-player development smoke, all 18 automated tests, formatting, lint, types, production build, and OpenAPI syntax passed. See the system design for latency.

## Fixed-window development checkpoint (historical)

- Quick Rally and Full Halftime Rally are playable from registration through scoring and private reward fulfillment. Bucket Blitz offers five synchronized shot windows, Clutch Time advances automatically, and Full Halftime Rally adds moderated Terp Takes and anonymous voting.
- Formatting, lint, TypeScript, all 17 automated tests, and the production build passed on the current implementation. The browser and local concurrency results below document the gameplay rehearsal.

## Gameplay refinement

- Reproduced the expired final Clutch Time court on the prior checkpoint by returning HTTP 503 on the player's result reads. A failed refresh preserved the last playable snapshot and displayed the fetch error inside the expired court. The unaffected stadium reached results. The original incident's upstream 503 has not reproduced on the local database without injection.
- Expired screens now leave gameplay at the synchronized deadline. After three consecutive read failures the app offers Reconnect, which restores the same player and server state. Clutch Time accepts identical retries even after finalization. Changed payloads still fail.
- Bucket Blitz automatically replenishes the ball at each of the five authoritative shot windows. Swipe coordinates follow the SVG view box, animation starts on release, and rendered rim clearance and edge rebounds use the same geometry as authoritative scoring. The imposed timing and frozen historical plans are preserved.
- New Quick Rally sessions use five- and seven-pass plays in 13-second slots and a 64-second reveal schedule. The final browser run reached the reveal in 64.0 seconds. Full Halftime Rally uses five-, seven-, and nine-pass plays in 16-second slots and a 230-second reveal schedule. The three-profile browser rehearsal reached the reveal in 230.2 seconds, including moderation retry, private voting, objective gameplay, and winner-only reward access.
- Local production Quick workloads with 3, 30, and 45 players passed with zero unexpected HTTP or polling failures and saved 10, 145, and 220 shots across all five windows. The 30-player Full workload saved 30 takes, 150 votes, and 90 memory plays with zero unexpected HTTP failures. See the system design for latency and limitations.

## Stage 3 baseline

- Quick Rally retains Bucket Blitz, Clutch Time, the championship reveal and the existing 74-second schedule.
- Full Halftime Rally adds Terp Takes and finishes on a 242-second schedule. Its local prompt bank, phases, shot opportunities and memory plays are frozen per session.
- Terp Takes accepts one screened short response, assigns anonymous comparisons, persists one vote per matchup, and recalculates coverage after a presenter hides a response. The stadium shares only the prompt and aggregates.
- Championship scoring applies the configured normalized components, coverage fallback, objective and game-specific tiebreakers, and transactional exact-tie resolution. The champion has a private reward screen. The presenter can record distribution once.
- Display names and takes are screened locally. The presenter sees accepted takes and a rejection count without the rejected text.

## Stage 3 baseline verification

- Quick Rally production smoke and three-browser rehearsal passed. The browser walkthrough reached the reveal in 74.4 seconds.
- Full Halftime Rally production API runs completed with 3, 4 and 30 distinct players and zero unexpected failures. The 30-player cohort saved 30 takes and 150 votes. Full exposure and latency results are in `docs/SYSTEM_DESIGN.md`.
- Unit and database tests cover text filtering, small and large allocations, hidden comparisons, scoring, tie order, fallback and stable reward persistence.

- Full Rally browser rehearsal completed in 242.3 seconds with three profiles. It verified a rejected draft followed by a successful take, anonymous voting, objective gameplay, and winner-only reward visibility. The dedicated reward page was separately checked with winning, losing and anonymous browser identities.

## Remaining rehearsal work

- Public HTTPS hosting, shared PostgreSQL and physical phones still need rehearsal.
- Local keyword screening cannot understand all harassment or inappropriate contextual humor. A live giveaway needs staffed moderation, approved terms, and stronger participant verification.
