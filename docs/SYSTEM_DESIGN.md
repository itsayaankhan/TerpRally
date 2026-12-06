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

| Table                        | Role                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `rally.sessions`             | Event, reward, game plan, start, cancellation and finalization times             |
| `rally.session_participants` | Session membership and digested browser identity                                 |
| `rally.bucket_shots`         | One normalized input and server-computed outcome per participant and shot window |
| `rally.clutch_submissions`   | One submitted sequence and computed prefix per participant and play              |
| `rally.scores`               | Persisted basket totals                                                          |
| `rally.championship_results` | Eligible ranks, exact score fraction and unique reference for the winner         |

## Game rules and concurrency

Bucket Blitz maps the vertical component of a swipe to court depth and the horizontal component to lateral aim. The shared model moves a projected ball through a deterministic arc. At the descending rim-height crossing, the ball center must fit inside the rim ellipse after subtracting its projected radius and the rim stroke. Overlapping edge shots visibly rebound. Integer precision from 0 to 1000 measures distance within the remaining opening. Older frozen plans retain their original geometry. Each Quick Rally window lasts five seconds and each Full Rally window lasts twelve; both authorize one indexed configuration. The server checks the ordinal, identity-bound attempt digest and arrival time, then recomputes the outcome. Identical retries return success without adding another row. A changed payload for the same window is rejected. Pointer coordinates use the rendered SVG transform and each new shot window restores the ball automatically. Local animation responds immediately, while only accepted scores enter standings. A pending response for a previous window cannot lock the next one.

Clutch Time uses two 13-second slots (five and seven passes) in Quick Rally and three 16-second slots (five, seven and nine passes) in Full Halftime Rally. Each new slot schedules a one-second preparation, an 800 ms lead, 650 ms per pass and a 450 ms handoff into reproduction. Nonconsecutive repeats are allowed. Joined players receive the sequence during Watch, and the board shows aggregate activity. The database accepts an exact replay of an accepted sequence without amending its score, even after the deadline or finalization. A different sequence for that play is rejected. The first incorrect position ends scoring for that play.

### Terp Takes allocation and public safety

The server accepts up to 120 characters after Unicode normalization, invisibles removal, a local Obscenity match, and configurable phrase, contact and spam checks. Five attempts per eight seconds are allowed per participant. The database stores rejection counts without rejected bodies. Accepted responses remain private to the presenter until voting. During voting, each authenticated player sees only the text of the current assigned matchup. The board receives the prompt and aggregates.

One transaction freezes assignments as voting opens. In rooms with three or four accepted takes, each voter receives every pair that excludes their own response. For larger rooms, each voter receives up to five pairs. Each pick examines pairs among the eight least-exposed eligible responses, minimizes total assigned exposures, prefers less-used pairs, and avoids a pair already shown to that voter. Left and right positions are shuffled. For N responses, V voters, and K picks per voter, the allocator uses O(N² + VK) space and O(VK × (N log N + 8²)) time under sorting. It never builds a voter-by-every-pair matrix. The participant's next incomplete valid matchup is read from persisted assignments.

Hiding a take removes both sides of every affected comparison from scoring and coverage. Every remaining take must receive at least two completed exposures in a three- or four-response pool. Larger pools require the greater of two or half the take's valid assigned exposure, rounded up. Any failure makes creativity globally unscored. C uses `(W + 2) / (completed + 4)`.

### Finalization and fulfillment

The database serializes each participant's write and locks the session during finalization. Quick or fallback performance uses the exact objective fraction over the 0.70 weight. Full performance uses `0.40B + 0.30C + 0.30M`, rounded once at a billionth for comparisons. Eligibility requires objective attempts and, when creativity counts, an eligible response plus a vote if a valid comparison was available. Ranking then compares combined objective performance, basket rate, perfect plays, and made-shot precision before secure random resolution of exact ties. The persisted rank-one entry has the only reward reference. The operator or winning browser can read it. Only the protected operator action can mark distribution. Repeating it preserves the original timestamp.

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

The player and stadium retire expired game views using the last synchronized deadline and wait for a fresh authoritative snapshot. The final transition shows championship preparation while results are still unavailable. Polling stops after three consecutive failures and offers an explicit reconnect, preserving the browser identity and all accepted submissions. Request timeouts also apply during gameplay and to the presenter. Session failure logs include sanitized stack frames and SQLSTATE where the database supplies one.

## Gameplay refinement measurements

These production-build tests ran over loopback against single-process PGlite. The Quick Rally cohorts ran concurrently, each with one player skipping gameplay. They tested all five shot windows, including all-made, all-missed and mixed scoring, buzzer submissions, changed duplicates, post-deadline replays, result consistency, and reward privacy. The results observation includes concurrent client reads and their latency.

| Quick players | Shots / plays accepted | State median / p95 / max | Opening observed | Results observed |
| ------------- | ---------------------- | ------------------------ | ---------------- | ---------------- |
| 3             | 10 / 4                 | 63 / 208 / 629 ms        | 34 ms            | 60.130 s         |
| 30            | 145 / 58               | 54 / 302 / 639 ms        | 64 ms            | 60.838 s         |
| 45            | 220 / 88               | 83 / 276 / 640 ms        | 73 ms            | 60.633 s         |

The 30-player Full Rally completed 30 takes, 150 votes, and 90 memory submissions, with 10 completed exposures per take. Ordinary requests took 30 / 165 / 262 ms (median / p95 / maximum), memory submissions took 79 / 152 / 152 ms, and the concurrent final-read burst finished in 171 ms. All four reported cohorts had zero unexpected HTTP errors. This run does not establish hosted database, public network, or physical-device timings.
