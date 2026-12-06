# TerpRally progress

## Stage 3

- Quick Rally retains Bucket Blitz, Clutch Time, the championship reveal and the existing 74-second schedule.
- Full Halftime Rally adds Terp Takes and finishes on a 242-second schedule. Its local prompt bank, phases, shot opportunities and memory plays are frozen per session.
- Terp Takes accepts one screened short response, assigns anonymous comparisons, persists one vote per matchup, and recalculates coverage after a presenter hides a response. The stadium shares only the prompt and aggregates.
- Championship scoring applies the configured normalized components, coverage fallback, objective and game-specific tiebreakers, and transactional exact-tie resolution. The champion has a private reward screen. The presenter can record distribution once.
- Display names and takes are screened locally. The presenter sees accepted takes and a rejection count without the rejected text.

## Verified locally

- Quick Rally production smoke and three-browser rehearsal passed. The browser walkthrough reached the reveal in 74.4 seconds.
- Full Halftime Rally production API runs completed with 3, 4 and 30 distinct players and zero unexpected failures. The 30-player cohort saved 30 takes and 150 votes. Full exposure and latency results are in `docs/SYSTEM_DESIGN.md`.
- Unit and database tests cover text filtering, small and large allocations, hidden comparisons, scoring, tie order, fallback and stable reward persistence.

- Full Rally browser rehearsal completed in 242.3 seconds with three profiles. It verified a rejected draft followed by a successful take, anonymous voting, objective gameplay, and winner-only reward visibility. The dedicated reward page was separately checked with winning, losing and anonymous browser identities.

## Remaining rehearsal work

- Public HTTPS hosting, shared PostgreSQL and physical phones still need rehearsal.
- Local keyword screening cannot understand all harassment or inappropriate contextual humor. A live giveaway needs staffed moderation, approved terms, and stronger participant verification.
