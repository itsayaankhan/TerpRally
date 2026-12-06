# TerpRally — System Design & Architecture Roadmap

This document builds on the **Stage 2** checkpoint (timed **Bucket Blitz** + **Clutch Time** synchronized multi-game progression) and specifies the **stadium-scale architecture** for supporting 2,000–4,000 concurrent students in XFINITY Center alongside **Maryland Athletics Rewards** fulfillment.

---

## 1. Current Baseline (Stage 2)

| Layer                  | Implemented Today                                                                                                                                                                                    | Key Files                                                                                                                                                                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stack**              | Next.js 16 (App Router), React 19, Tailwind v4, PostgreSQL (`postgres` + local `@electric-sql/pglite`)                                                                                               | [package.json](../package.json), [db.ts](../src/server/db.ts)                                                                                                                                                                                                         |
| **Game 1**             | **Bucket Blitz** — swipe-to-shoot basketball with shared perspective geometry, deterministic server-side physics (`evaluateShot`), integer `precision`, streak HUD, and timed scoring                | [bucket-blitz.ts](../src/competition/bucket-blitz.ts), [bucket-court.tsx](../src/app/bucket-court.tsx), [bucket.ts](../src/server/bucket.ts)                                                                                                                          |
| **Game 2**             | **Clutch Time** — server-generated 9-spot court memory sequences, synchronized watch/reproduce sub-phases, and prefix scoring                                                                        | [clutch-time.ts](../src/competition/clutch-time.ts), [clutch-court.tsx](../src/app/clutch-court.tsx), [clutch.ts](../src/server/clutch.ts)                                                                                                                            |
| **Session Engine**     | Frozen `game_plan` JSONB per session, server-clock `gamePhase()` timeline, 6-char join codes + QR, HTTP-only 64-hex `terprally_player` cookie (`identity_hash`)                                      | [game-plan.ts](../src/competition/game-plan.ts), [timeline.ts](../src/competition/timeline.ts), [sessions.ts](../src/server/sessions.ts)                                                                                                                              |
| **Database (`rally`)** | Strict RLS + `REVOKE ALL` from `public`/`anon`/`authenticated`, PL/pgSQL concurrency locks (`FOR SHARE` on session + `FOR UPDATE` on participant)                                                    | [202612050002_sessions.sql](../supabase/migrations/202612050002_sessions.sql), [202612060004_clutch_time.sql](../supabase/migrations/202612060004_clutch_time.sql), [202612060005_timed_bucket_blitz.sql](../supabase/migrations/202612060005_timed_bucket_blitz.sql) |
| **Branding**           | Official Maryland Athletics (`umterps.com`) palette (`#CE1126` Red, `#FFD520` Gold, `#09090B` Black, `#FFFFFF` White), Maryland flag ribbon, XFINITY Center hardwood courts, and Top-3 podium reveal | [globals.css](../src/app/globals.css), [brand.tsx](../src/app/brand.tsx)                                                                                                                                                                                              |

---

## 2. Stadium-Scale System Architecture (Stage 3–5 Target)

To handle **3,000+ concurrent players** on congested arena cellular networks, split **Public Broadcast State** (1-to-Many) from **Private Player Mutations** (Many-to-1):

```mermaid
flowchart TD
    subgraph Clients["Clients (XFINITY Center)"]
        P["Player Phones (2k-4k)\n/play/[code]"]
        B["Stadium Jumbotron\n/board/[code]"]
        O["Operator Console\n/presenter"]
        S["Athletics Rewards Staff\n/staff/redeem"]
    end

    subgraph Edge["Next.js App Router (Vercel / Node)"]
        API["REST API Routes\n(Auth, Join, Submit, Redeem)"]
        RT_PUB["Realtime Broadcaster\n(Phase Ticks & Aggregates)"]
    end

    subgraph Realtime["Hot State & Fan-Out Layer"]
        SUPA_RT["Supabase Realtime Broadcast\n(WebSocket Channel per Session)"]
        REDIS["Upstash Redis (Prod)\n(Rate Limits, Live Counters)"]
    end

    subgraph Data["Persistence Layer (Supabase PostgreSQL)"]
        POOL["PgBouncer\n(Transaction Pooling)"]
        PG[("PostgreSQL (rally schema)\nACID Writes, RLS, PL/pgSQL")]
    end

    P -->|"POST /shot, /play, /take, /vote\n(Idempotent Writes)"| API
    O -->|"POST /sessions, /start, /moderate"| API
    S -->|"POST /staff/redeem"| API

    API --> REDIS
    API --> POOL
    POOL --> PG

    API -->|"Publish throttled aggregate\n(every 1-2s)"| RT_PUB
    RT_PUB --> SUPA_RT

    SUPA_RT -->|"Push: phase, aggregates, podium"| P
    SUPA_RT -->|"Push: live totals, podium"| B
    SUPA_RT -->|"Push: participant count, health"| O
```

---

## 3. Stage 3 Database Extensions (`rally` Schema)

Extend the existing `rally` schema with:

1. **`rally.session_aggregates`** — O(1) live counters (`participant_count`, `bucket_attempts`, `bucket_makes`, `take_submissions`, `take_votes`, `clutch_submissions`) eliminating repeated `COUNT(*)` scans.
2. **`rally.take_submissions` & `rally.take_matchups`** — **Terp Takes** creative prompts + balanced anonymous pairwise voting (`exposures ASC, random()` with `FOR UPDATE SKIP LOCKED`, self-vote prevention, and operator moderation status).
3. **`rally.final_rankings`** — Fixed-precision basis-point (`0..10000`) normalized championship scores (`P = 0.40B + 0.30C + 0.30M`, or `(0.40B + 0.30M) / 0.70` fallback) and auditable tiebreak hash (`sha256(tiebreak_seed || ':' || participant_id)`).
4. **`rally.sponsors`, `rally.reward_campaigns`, `rally.reward_claims`** — Sponsor attribution, prize slot inventory, and single-use cryptographic QR claim verification for the **Maryland Athletics Rewards** table (`/staff/redeem`).

---

## 4. Maryland Athletics Rewards Claim Flow

```mermaid
sequenceDiagram
    actor Winner as Winning Student Phone
    participant API as Next.js API
    participant DB as PostgreSQL (rally)
    actor Staff as Athletics Rewards Staff (/staff/redeem)

    API->>DB: Transactional finalization -> insert reward_claims (sha256 hash only)
    Winner->>API: GET /api/sessions/[code]/reward (player cookie)
    API-->>Winner: Private Winner Screen + Signed Claim QR
    Staff->>Winner: Scans Winner QR at Fan Services Table
    Staff->>API: POST /api/staff/redeem (Bearer STAFF_TOKEN + QR payload)
    API->>DB: SELECT ... FROM rally.reward_claims FOR UPDATE
    alt status = 'issued' and not expired
        API->>DB: UPDATE status = 'redeemed', redeemed_at = now()
        API-->>Staff: 200 OK — VALID WINNER
    else already redeemed or invalid
        API-->>Staff: 409 Conflict — ALREADY REDEEMED
    end
```
