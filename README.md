# TerpRally

TerpRally is a multiplayer halftime game show for Maryland sporting events. Quick Rally runs Bucket Blitz and Clutch Time. Full Halftime Rally adds Terp Takes submissions and anonymous crowd voting. Both award a private example reward to the eligible champion.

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

1. Open [presenter controls](http://localhost:3000/presenter), unlock them, select **Quick Rally** or **Full Halftime Rally**, and create an event.
2. Open the presentation board in its own tab. Scan its QR or follow the join link in separate browser profiles. Confirm the real participant count.
3. Press **Start halftime** once. Swipe upward from the ball and lead the moving rim. A new ball is ready immediately after each release. Shoot until the buzzer (25 seconds in Quick Rally or 60 seconds in Full Halftime Rally).
4. When Clutch Time starts, watch each pass and tap the spots in order. The play submits automatically on the final tap. Quick Rally has five- and seven-pass plays. Full Halftime Rally adds a nine-pass play, then opens moderated Terp Takes and anonymous voting.
5. Compare the board’s winner with the presenter record. Only the winner’s player browser can view the private example reward reference.
6. Create another event to play again. Use **Cancel session** if the active event needs to end early.

See the [demonstration runbook](docs/DEMO.md) for public deployment and the backup plan.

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
