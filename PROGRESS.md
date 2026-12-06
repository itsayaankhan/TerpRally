# TerpRally progress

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
