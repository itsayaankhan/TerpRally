# TerpRally

TerpRally is a multiplayer halftime game show for Maryland sporting events. Stage 2 runs Bucket Blitz and Clutch Time with automatic progression and persistent two-game results.

## Local setup

Use Node.js 24 and npm. Open [localhost:3000](http://localhost:3000) after starting the app.

```sh
nvm use
npm ci
cp -n .env.example .env.local
# Set DEMO_OPERATOR_TOKEN in .env.local before starting.
npm run dev
```

The local lobby uses embedded PostgreSQL when `DATABASE_URL` is empty. For a shared Supabase environment, apply the files in `supabase/migrations/` in order, then apply `supabase/seed.sql` and set `DATABASE_URL` privately. Set `DEMO_OPERATOR_TOKEN` in `.env.local` before starting the app. Generate a value with `openssl rand -hex 32`.

Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before merging. The lobby smoke test, `npm run test:lobby`, requires a running app and the same operator token in both processes. It creates independent sessions each time.

## Run the demo

1. Open [presenter controls](http://localhost:3000/presenter), unlock them with the operator token, select a timing profile, and create an event.
2. Open the presentation board in its own tab. In three separate browser profiles or devices, open the player link or scan the QR, then join with distinct names. Confirm the board shows three joined.
3. Select **Start halftime** once. Swipe upward from the ball toward the rim. A short, straight swipe works for the opening basket. Accelerated mode gives players 30 seconds to make as many baskets as they can.
4. After the five-second transition, watch the highlighted spots. Tap them in order and select **Lock play**. Accelerated mode presents plays of three and four passes.
5. Watch the board update as shots and plays are accepted. Refresh during a game or transition to confirm the current phase and accepted attempts are restored.
6. Let both rounds finish and compare results. Create a new event and check that the previous board still shows its original results.

For phones on the same Wi-Fi, run `npm run dev -- --hostname 0.0.0.0` and open `http://<host-LAN-IP>:3000/presenter` on the presenter computer. On macOS, `ipconfig getifaddr en0` usually returns the Wi-Fi address. Use that same reachable origin for the presenter and board so their links and QR point to the LAN address. Networks with client isolation require another shared network or a hosted deployment.

See [the product specification](docs/PRODUCT.md), [the system design](docs/SYSTEM_DESIGN.md), and [stage progress](PROGRESS.md).

## Team workflow

| Branch          | Ownership                                                                     |
| --------------- | ----------------------------------------------------------------------------- |
| `main`          | Stable integration branch                                                     |
| `feat/frontend` | UI, lobby, and competition screens under `src/app/`                           |
| `feat/backend`  | API routes, server and competition logic, scoring, voting, and SQL migrations |

Each developer and their agent work on their assigned branch. Use a separate Git worktree when running another agent concurrently. Coordinate edits to `src/competition/contracts.ts`, dependency files, and configuration before changing them.

Pull your own branch with `git pull --ff-only`. Bring in stable updates with `git fetch origin` followed by `git merge origin/main`. Commit focused changes, push with `git push`, and open a PR into `main`. Have the other developer review it and use a merge commit to preserve the history shared with the two ongoing branches. Keep both feature branches for the sprint.
