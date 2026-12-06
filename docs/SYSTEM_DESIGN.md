# TerpRally system design

```mermaid
flowchart LR
    Players[Player browsers] --> API[Next.js session routes]
    Stadium[Stadium display] --> API
    Operator[Protected presenter] --> API
    API --> Rules[Session timeline and game validation]
    Rules --> DB[(PostgreSQL / local PGlite)]
```

## Sessions and synchronization

The presenter creates a session with a code, event, reward and frozen JSON game plan. The stadium encodes its own origin and the player path in the QR. Each joining browser receives a random HTTP-only cookie. The database stores its digest against a participant record. Presenter access uses a separate signed HTTP-only session or operator bearer token.

The Start action sets one database timestamp. The server calculates phases and authoritative windows from that timestamp. Active player and board pages poll approximately once a second with jitter. Polling slows in hidden tabs and stops after results or cancellation. Clients render countdowns and animations locally. A refresh fetches the current phase and stored attempts. The board receives aggregates and no playable sequence. The app retains the existing session/participant indexes and uses a three-connection PostgreSQL pool per deployed instance with prepared statements disabled for transaction poolers.

| Table                        | Role                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `rally.sessions`             | Event, reward, game plan, start, cancellation and finalization times         |
| `rally.session_participants` | Session membership and digested browser identity                             |
| `rally.bucket_shots`         | One normalized input and server-computed outcome per participant and shot ID |
| `rally.clutch_submissions`   | One submitted sequence and computed prefix per participant and play          |
| `rally.scores`               | Persisted basket totals                                                      |
| `rally.championship_results` | Eligible ranks, exact score fraction and unique reference for the winner     |

## Game rules and concurrency

Bucket Blitz maps vertical swipe displacement to depth and horizontal displacement to aim. Shared deterministic physics compares the descending ball against the rim opening after accounting for projected ball radius and rim stroke. Edge hits rebound visibly, and shot precision measures proximity to the center.

New sessions allow continuous shots for 25 seconds in Quick Rally and 60 seconds in Full Rally. A new ball stays ready while the previous balls animate in a single SVG animation loop. Each release submits a random shot ID and normalized gesture independently. The server scores the shot, then accepts it only if the database write function receives it before the shared deadline. Identical retries return the original outcome and current totals, including after the buzzer. Conflicting retries return 409. Each participant can have up to eight accepted gestures per rolling second. The browser permits 16 outstanding submissions, retries a failed transport once, and reconciles with authoritative polling. This rate limit constrains flooding and cannot distinguish every form of automated input. Existing frozen plans retain their original rules and result formulas.

Clutch Time uses two 13-second slots (five and seven passes) in Quick Rally and three 16-second slots (five, seven and nine passes) in Full Halftime Rally. Each new slot schedules a one-second preparation, an 800 ms lead, 650 ms per pass and a 450 ms handoff into reproduction. Nonconsecutive repeats are allowed. Joined players receive the sequence during Watch, and the board shows aggregate activity. The database accepts an exact replay of an accepted sequence without amending its score, even after the deadline or finalization. A different sequence for that play is rejected. The final tap submits automatically. The first incorrect position ends scoring for that play.

### Terp Takes allocation and public safety

The server accepts up to 120 characters after Unicode normalization, invisibles removal, a local Obscenity match, and configurable phrase, contact and spam checks. Five attempts per eight seconds are allowed per participant. The database stores rejection counts without rejected bodies. Accepted responses remain private to the presenter until voting. During voting, each authenticated player sees only the text of the current assigned matchup. The board receives the prompt and aggregates.

One transaction freezes assignments as voting opens. In rooms with three or four accepted takes, each voter receives every pair that excludes their own response. For larger rooms, each voter receives up to five pairs. Each pick examines pairs among the eight least-exposed eligible responses, minimizes total assigned exposures, prefers less-used pairs, and avoids a pair already shown to that voter. Left and right positions are shuffled. For N responses, V voters, and K picks per voter, the allocator uses O(N² + VK) space and O(VK × (N log N + 8²)) time under sorting. It never builds a voter-by-every-pair matrix. The participant's next incomplete valid matchup is read from persisted assignments.

Hiding a take removes both sides of every affected comparison from scoring and coverage. Every remaining take must receive at least two completed exposures in a three- or four-response pool. Larger pools require the greater of two or half the take's valid assigned exposure, rounded up. Any failure makes creativity globally unscored. C uses `(W + 2) / (completed + 4)`.

### Finalization and fulfillment

The database serializes each participant's write and locks the session during finalization. New continuous sessions normalize baskets by the best eligible player's basket count, or use zero if nobody eligible scored. Quick or fallback performance uses the exact objective fraction over the 0.70 weight. Full performance uses `0.40B + 0.30C + 0.30M`, rounded once at a billionth for comparisons. Eligibility requires objective attempts and, when creativity counts, an eligible response plus a vote if a valid comparison was available. Ranking then compares combined objective performance, made baskets, perfect plays, and average made-shot precision before secure random resolution of exact ties. The persisted rank-one entry has the only reward reference. The operator or winning browser can read it. Only the protected operator action can mark distribution. Repeating it preserves the original timestamp.

## Measured Quick Rally workload (prior rehearsal)

Run `npm run test:load -- 10 30 45` against a locally running production build with matching `DEMO_OPERATOR_TOKEN` and `TERPRALLY_TEST_URL`. The script gives each player an independent cookie, polls around once per second, bursts near deadlines, tests retries, and checks the same result from all identities. One player per run intentionally sits out to test ineligibility. Expected 4xx responses do not count as failures.

| Players | Registered | Accepted shots / plays | Unexpected HTTP / polling failures | Opening phase observed | Stored results after Start |
| ------- | ---------- | ---------------------- | ---------------------------------- | ---------------------- | -------------------------- |
| 10      | 10/10      | 18 / 18                | 0 / 0                              | 28 ms                  | 70.156 s                   |
| 30      | 30/30      | 58 / 58                | 0 / 0                              | 47 ms                  | 70.223 s                   |
| 45      | 45/45      | 88 / 88                | 0 / 0                              | 49 ms                  | 70.351 s                   |

| Players | Registration ms | State ms      | Shot ms      | Memory ms     |
| ------- | --------------- | ------------- | ------------ | ------------- |
| 10      | 45 / 92 / 92    | 29 / 40 / 372 | 25 / 28 / 28 | 33 / 34 / 34  |
| 30      | 49 / 62 / 93    | 52 / 71 / 132 | 51 / 57 / 57 | 73 / 74 / 74  |
| 45      | 88 / 171 / 184  | 67 / 86 / 181 | 73 / 88 / 88 | 86 / 99 / 100 |

Latency columns report median, p95 and maximum on loopback with single-process PGlite. Phase observation measures the shared opening boundary in the scripted workload. Real phone polling adds its own delay. The player and board reveal includes a four-second presentation beat after stored results.

## Measured Full Rally workload (Stage 3 rehearsal)

Run `npm run test:load:full -- 3 4 30` against a loopback production build. The cohorts overlapped on the same PGlite process. Each voter used an independent cookie. Tests covered rejecting then correcting a response, anonymous assignment, matching refresh state, duplicate rejection, all three games, simultaneous final reads, reward privacy, and idempotent distribution.

| Players | Registered / accepted takes | Completed votes | Exposures per take | Completed exposures | Final result burst |
| ------- | --------------------------- | --------------- | ------------------ | ------------------- | ------------------ |
| 3       | 3 / 3                       | 3               | 2                  | 6                   | 46 ms              |
| 4       | 4 / 4                       | 12              | 6                  | 24                  | 64 ms              |
| 30      | 30 / 30                     | 150             | 10                 | 300                 | 185 ms             |

| Players | All ordinary requests median / p95 ms | Screen + submit median / p95 ms | Vote median / p95 ms |
| ------- | ------------------------------------- | ------------------------------- | -------------------- |
| 3       | 10 / 57                               | 48 / 49                         | 39 / 49              |
| 4       | 11 / 97                               | 51 / 51                         | 37 / 50              |
| 30      | 81 / 155                              | 50 / 51                         | 40 / 44              |

There were zero unexpected HTTP statuses. The screen + submit timings include the entire HTTP request and database write. The final burst measures the wall time for concurrent final reads, including finalization and client receipt. The reveal was scheduled at 242 seconds from Start for each full cohort.

Hosted PostgreSQL, HTTPS cookie behavior in the deployed environment, cellular access and real 30-phone participation still require rehearsal. For a larger deployment, measure query and connection pressure on shared PostgreSQL, then consider cached or batched aggregate reads and a lower-frequency public feed. Browser clients can automate valid gestures or inspect a sequence delivered to them.

## Deadline recovery

The player and stadium retire expired game views using the last synchronized deadline and wait for a fresh authoritative snapshot. The final transition shows championship preparation while results are still unavailable. After three consecutive failures players see Reconnect while automatic recovery continues with bounded backoff. Reconnecting preserves the browser identity and all accepted submissions. Request timeouts also apply during gameplay and to the presenter. Session failure logs include sanitized stack frames and SQLSTATE where the database supplies one.

## Fixed-window rehearsal measurements (historical)

These production-build tests ran over loopback against single-process PGlite. The Quick Rally cohorts ran concurrently, each with one player skipping gameplay. They tested all five shot windows, including all-made, all-missed and mixed scoring, buzzer submissions, changed duplicates, post-deadline replays, result consistency, and reward privacy. The results observation includes concurrent client reads and their latency.

| Quick players | Shots / plays accepted | State median / p95 / max | Opening observed | Results observed |
| ------------- | ---------------------- | ------------------------ | ---------------- | ---------------- |
| 3             | 10 / 4                 | 63 / 208 / 629 ms        | 34 ms            | 60.130 s         |
| 30            | 145 / 58               | 54 / 302 / 639 ms        | 64 ms            | 60.838 s         |
| 45            | 220 / 88               | 83 / 276 / 640 ms        | 73 ms            | 60.633 s         |

The 30-player Full Rally completed 30 takes, 150 votes, and 90 memory submissions, with 10 completed exposures per take. Ordinary requests took 30 / 165 / 262 ms (median / p95 / maximum), memory submissions took 79 / 152 / 152 ms, and the concurrent final-read burst finished in 171 ms. All four reported cohorts had zero unexpected HTTP errors. This run does not establish hosted database, public network, or physical-device timings.

## Continuous release rehearsal

The following runs used one production server and one PGlite database on loopback. The five Quick Rallies ran consecutively without a restart or reset, while the two Full Rallies overlapped. Each Quick cohort with multiple players included one player who sat out the objective games.

| Format | Entrants | Accepted shots | Shot median / p95 / max | Final result burst |
| ------ | -------- | -------------- | ----------------------- | ------------------ |
| Quick  | 1        | 21             | 8 / 16 / 16 ms          | 9 ms               |
| Quick  | 3        | 41             | 12 / 19 / 21 ms         | 14 ms              |
| Quick  | 30       | 581            | 65 / 88 / 90 ms         | 154 ms             |
| Quick  | 45       | 881            | 91 / 214 / 233 ms       | 258 ms             |
| Quick  | 3        | 41             | 8 / 33 / 36 ms          | 25 ms              |
| Full   | 3        | 72             | 18 / 31 / 33 ms         | 44 ms              |
| Full   | 30       | 720            | 66 / 115 / 142 ms       | 211 ms             |

No unexpected HTTP failures were recorded in those runs. Quick phase propagation ranged from 5 to 64 ms at the opening boundary. Thirty Full participants also saved 90 memory plays, 30 screened takes and 150 votes, with 10 completed exposures per take. The Chromium Quick run observed a 100 ms interval between touch releases with both shots in flight and both requests pending. Hosted PostgreSQL, public network behavior, and physical phones remain unverified.

A separate 30-player Quick run issued two shots per participant about once per second across the round, with one entrant sitting out. It accepted 1,451 shots, with 72 / 107 / 109 ms shot latency (median / p95 / maximum), a 35 ms opening phase observation, and a 240 ms final result burst. It recorded zero unexpected HTTP failures. The three-profile Full browser rehearsal reached the reveal at 230.2 seconds.
