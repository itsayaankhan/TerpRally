# TerpRally product specification

TerpRally is a mobile-first, individual competition for halftime at University of Maryland basketball games. It gives students something to do together at halftime and a reason to stay. Its effect on attendance and retention is unvalidated. The hackathon demo uses clearly labeled fictional games and example rewards. Maryland Athletics and existing promotional sponsors are potential partners. No partnership is confirmed.

## Experience

Students see the upcoming matchup, venue, and announced example reward. They enter by link, QR code, or session code and wait in a shared lobby. The presenter starts halftime and the server advances the competition automatically. Standard play takes about six to seven minutes. An accelerated demo takes about two to three minutes. Everyone plays individually through the end. There are no teams, entry fees, wagers, or eliminations.

During the competition, show the current round, question number, deadline, genuine participation activity, confirmation of locked responses, and upcoming round information. Keep scores, placements, correctness, answer keys, and future clues server-side until their authorized reveal.

## Rounds and scoring

| Round            | Standard                                     | Demo                            | Maximum |
| ---------------- | -------------------------------------------- | ------------------------------- | ------- |
| Know the Terps   | Five multiple-choice questions               | Two questions                   | 400     |
| Crowd Takes      | One short response and anonymous pair voting | Same format with shorter timing | 200     |
| Who's That Terp? | Four player-identification questions         | Two questions                   | 400     |

**Know the Terps.** Draw from Maryland basketball history, players, campus culture, basketball knowledge, and game statistics when trustworthy data exists. Accept one answer per question. Response speed has no scoring effect.

**Crowd Takes.** Give everyone the same game-related prompt. Example prompts include describing the first half as a professor's grading comment, writing Testudo's halftime speech, or titling the first half as a movie. Accept one response of about 120 characters. After submissions close, assign anonymous pairs of other players' responses and adapt the number of comparisons to the eligible pool. Prevent self-votes and duplicate votes, and balance exposure. The proposed score is `200 × (wins + 2) / (wins + losses + 4)`. If completed voting coverage is insufficient, exclude creative scoring for everyone. Decide and document the coverage threshold before implementing this round.

**Who's That Terp?** Show one clue and let the player reveal up to two more before locking one multiple-choice answer. Correct answers earn 100, 70, or 40 points for one, two, or three clues respectively. Incorrect or unanswered questions earn zero. The server records clue usage and releases only authorized clues. Normalize demo scoring to preserve each round's weight.

## Championship

The nominal maximum is 1,000 points, or 800 if creative scoring is excluded. Sort by highest eligible total, highest combined objective score, then highest player-identification score. Use a secure random ordering only within groups still exactly tied on all three criteria. Generate and persist that ordering in the same transaction as finalization so refreshes preserve results. Disclose the tie policy before joining. There are no estimation questions, speed tiebreakers, or sudden-death rounds.

Reveal the actual top three, individual results, crowd favorite, and the champion's example reward. Leave unavailable placements empty. The MVP recognizes up to three placements and assigns one example grand prize. Sponsored prizes require approved eligibility and contest rules.

## Interfaces and deployment

- **Player:** Mobile-first join screen, lobby, rounds, and individual results.
- **Presentation board:** Read-only projector view of branding, matchup, example prize, join QR and code, participants, stage, countdown, aggregate submission activity, and final podium.
- **Presenter:** Protected actions to configure a simulated event, create an independent session, choose timing, open the board, and start halftime. Real sports-data-triggered halftime is a stretch feature.

Use one server-authoritative competition engine and shared persistent PostgreSQL for public or multi-instance deployment. PGlite supports single-process local development.

## Content handoff

Stage 1 uses typed fictional defaults in `src/competition/defaults.ts`, event overrides from the presenter form, and one trivia row in `supabase/migrations/202612050002_sessions.sql`. Start copies that row into the session transactionally. The Stage 1 timer consists of a five-second countdown and one timed question. Stage 1 awards shared placements for equal scores. Its scope omits all later rounds, championship tiebreaking, and prize fulfillment.

Teammates can prepare JSON using the field names below. This is the handoff format for the future importer. Stage 1 consumes event overrides and the SQL seed, so it does not import these files directly.

| Content               | Fields                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Event                 | `id`, `opponent`, `tipoffAt` (ISO 8601 with timezone), `venue`, `simulated`, optional example `marylandScore` and `opponentScore`, `rewardId` |
| Reward                | `id`, `title`, `note` that labels the reward as an example                                                                                    |
| Trivia                | `id`, `prompt`, `choices`, zero-based `correctIndex`, `points`                                                                                |
| Creative prompt       | `id`, `prompt`                                                                                                                                |
| Player identification | `id`, `clues` (three ordered strings), `choices`, zero-based `correctIndex`                                                                   |
| Timing and scoring    | `id`, round counts, countdown and phase durations in seconds, round maxima, clue point values                                                 |

Validate unique IDs, valid references, required nonblank fields, distinct nonblank choices, in-range answer indices, exactly three player clues, and positive timing values. Keep server-only content out of client bundles. Select and lock content and scoring configuration when the presenter starts a session.
