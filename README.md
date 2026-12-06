# TerpRally

TerpRally is a live halftime competition for Maryland basketball. Stage 1 supports independent demo sessions, a shared lobby and board, one synchronized trivia question, and persistent results.

## Local setup

Use Node.js 24 and npm. Open [localhost:3000](http://localhost:3000) after starting the app.

```sh
nvm use
npm ci
cp .env.example .env.local
npm run dev
```

The local lobby uses embedded PostgreSQL when `DATABASE_URL` is empty. For a shared Supabase environment, apply the files in `supabase/migrations/` in order, then apply `supabase/seed.sql` and set `DATABASE_URL` privately. Set `DEMO_OPERATOR_TOKEN` in `.env.local` before starting the app. Generate a value with `openssl rand -hex 32`.

Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before merging. The lobby smoke test, `npm run test:lobby`, requires a running app and the same operator token in both processes. It creates independent sessions each time.

## Run the demo

1. Open [presenter controls](http://localhost:3000/presenter), enter the operator token, choose a timing profile, and create a demo session.
2. Open the presentation board. Share its link or QR code, or enter the join code on the home page. For separate identities on one device, use separate browser profiles. For phones, open the board from a host address the phones can reach.
3. Join from each player browser, then select **Start halftime** in presenter controls. The countdown, question, and results advance automatically.
4. Create a new session from presenter controls whenever needed. Existing links keep their original results.

See [the product specification](docs/PRODUCT.md) and [stage progress](PROGRESS.md).

## Team workflow

| Branch          | Ownership                                                                     |
| --------------- | ----------------------------------------------------------------------------- |
| `main`          | Stable integration branch                                                     |
| `feat/frontend` | UI, lobby, and competition screens under `src/app/`                           |
| `feat/backend`  | API routes, server and competition logic, scoring, voting, and SQL migrations |

Each developer and their agent work on their assigned branch. Use a separate Git worktree when running another agent concurrently. Coordinate edits to `src/competition/contracts.ts`, dependency files, and configuration before changing them.

Pull your own branch with `git pull --ff-only`. Bring in stable updates with `git fetch origin` followed by `git merge origin/main`. Commit focused changes, push with `git push`, and open a PR into `main`. Have the other developer review it and use a merge commit to preserve the history shared with the two ongoing branches. Keep both feature branches for the sprint.
