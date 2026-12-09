# Demo runbook

## Pin the public rehearsal release

Use `itsayaankhan/TerpRally`, branch `main`, commit `e8ce67d9b47eb97c9bcfe1623a15632da55171a8`. It contains all three games, Showcase, the frozen championship weights, and all 14 migrations. The following fresh checkout leaves the existing working copy alone.

```sh
git clone --branch main --single-branch \
  https://github.com/itsayaankhan/TerpRally.git terprally-rehearsal
cd terprally-rehearsal
git switch --detach e8ce67d9b47eb97c9bcfe1623a15632da55171a8
git rev-parse HEAD
git status --short
```

### Supabase

1. Create or select a **dedicated, empty rehearsal project**. Use its project reference from the dashboard. Keep the database password in a password manager. Leave the `rally` schema out of the Data API's exposed schemas.
2. From the pinned checkout, run the official Supabase CLI in a temporary migration directory so its project link and generated config stay out of the deployment source. Enter any requested password in the private CLI prompt. Check the project reference and all 14 files in the dry run before confirming the push prompt. The final list should match local and remote versions through `202612060014`. The fictional legacy seed is optional for Showcase, which creates a fresh session through the presenter. [Supabase CLI migration workflow](https://supabase.com/docs/guides/local-development/local-and-hosted-projects)

   ```sh
   (
     set -e
     migration_dir=$(mktemp -d)
     mkdir -p "$migration_dir/supabase"
     cp -R supabase/migrations "$migration_dir/supabase/"
     cd "$migration_dir"
     supabase login
     supabase init
     supabase link --project-ref REHEARSAL_PROJECT_REF
     supabase db push --remote --dry-run
     supabase db push --remote
     supabase migration list --remote
   )
   ```

3. In the same project, open **Connect → Transaction pooler** and copy its URI for Vercel. Insert the URL-encoded database password. Preserve the supplied username, hostname, port and database. Set `sslmode=require`, using `&sslmode=require` if another query parameter is already present. The shared pooler URL takes this form. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

   ```text
   postgresql://postgres.REHEARSAL_PROJECT_REF:URL_ENCODED_PASSWORD@POOLER_HOST:6543/postgres?sslmode=require
   ```

### Vercel

1. From the pinned checkout use `vercel link` and select or create a **dedicated rehearsal project**. Use the Next.js preset, repository root, and Node.js **24.x**. Place the Functions region near the Supabase region. For Git-connected deployments, set **Settings → Environments → Production → Branch Tracking** to `main` before serving the project domain. Use the pinned CLI upload to deploy the exact rehearsal revision. [Vercel Git branch tracking](https://vercel.com/docs/git#production-branch) · [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
2. Under **Settings → Environment Variables**, add the following server-only variables to **Production**. Paste values into the dashboard or private CLI prompts, and keep them out of Git, chat, URLs, and shell history. Generate the presenter token privately with `openssl rand -hex 32`.

   | Variable              | Value                                                                            |
   | --------------------- | -------------------------------------------------------------------------------- |
   | `DATABASE_URL`        | TLS-enabled transaction-pooler URI from the rehearsal Supabase project           |
   | `DEMO_OPERATOR_TOKEN` | Private 64-character hex token. The app accepts at least 32 URL-safe characters. |

3. Confirm the checkout still reports the pinned SHA, the working tree is clean, and the link points to the rehearsal project, then run `vercel deploy --prod`. Check that the deployment becomes **Ready** and open the rehearsal project’s public production domain over HTTPS. Deployment protection on generated deployment or preview URLs can require a Vercel login. Use the project's public production domain for the demo and keep the application’s presenter login enabled. [Vercel CLI deploy](https://vercel.com/docs/cli/deploy) · [Deployment protection](https://vercel.com/docs/deployment-protection)

### Verify access and run one rehearsal

1. On the public domain, open `/presenter` and sign in. Create an unstarted **Showcase Rally** for access checks, then open the board. The app generates a QR from the board’s current origin and `/play/<code>`. From an incognito browser and a second phone on cellular, verify the QR leads to the same HTTPS origin and code, both clients can join independently, and the projector count becomes two. Refresh both clients and check that each identity persists. Confirm an unauthenticated browser cannot create a session or access the operator view.
2. Run the workload once from Node 24 against that same public domain. It creates a separate event with 30 automated identities. Begin with an accurate system clock. Enter the presenter token when the terminal prompts. The shell block is for Bash.

   ```bash
   npm ci
   (
     set +x
     export TERPRALLY_TEST_URL='https://YOUR-REHEARSAL-DOMAIN'
     read -r -s -p 'Rehearsal presenter token: ' DEMO_OPERATOR_TOKEN
     printf '\n'
     export DEMO_OPERATOR_TOKEN
     TERPRALLY_SHOWCASE=1 npm run test:load:full -- 30
   )
   ```

3. Save the JSON output. Expect 30 registrations, 300 shots, 30 memory plays, 30 takes, and 90 votes across the three comparisons per player. Record min/max completed exposures, median/p95/max latency by request type, finalization and final-read burst timings, scheduled and observed reveal time, and unexpected failures. The workload asserts moderation, phase restrictions, reward privacy, a stable champion across player and board reads, and idempotent reward distribution. Hosted evidence requires a successful run on the public URL.

## Run of show

1. On the public domain, unlock `/presenter`, choose **Showcase Rally** and **Create new event** with a fictional example reward. Open the fresh board full-screen and keep presenter controls in a separate window. Register the room before starting the two-minute presentation.
2. Press **Start halftime** once. Cue the games at 0:05 for Bucket Blitz, 0:30 for the single eight-pass Clutch Time play, 0:47 for the Terp Takes introduction, 0:50 for writing, and 1:15 for voting. Ask players to finish every anonymous comparison.
3. The voting buzzer is at 1:40, the final reveal begins at 1:42, and the champion and podium appear at 1:46. Explain that Bucket Blitz, Clutch Time and Terp Takes count for 45%, 10% and 45% when voting coverage qualifies. Have the winner open their own private reward QR and verify it against the presenter.
4. For a fresh run, create a new event. If an active event breaks, use **Cancel session**, confirm, and create a new event with a new QR.

**LAN backup.** With Node 24 and an isolated local checkout, run `npm ci`, set only the local presenter token in `.env.local`, and run `npm run dev -- --hostname 0.0.0.0`. Open `http://<reachable-LAN-IP>:3000/presenter` and the board on the same origin. One server process owns that PGlite database. Test the backup network before the event.

## If something goes wrong

- QR opens localhost or the wrong host. Reopen the board from the public HTTPS or validated LAN origin and rescan.
- A phone disconnects. Reopen the same link in the same browser. Accepted attempts and the live timeline are restored. The connection retries automatically with backoff. Tap **Reconnect** to check immediately.
- The projector refreshes. Its board link resumes the shared phase. Do the same on the presenter browser to restore its current session.
- No eligible player. The board shows that outcome, and the demo assigns no reward.
- Internet unavailable. Use a validated hotspot with the local production build and a small number of emulated or physical players. If the hotspot also fails, use a prerecorded rehearsal and label it as recorded. Neither fallback is evidence of a successful live 30-phone event.

## Full Halftime Rally

Select **Full Halftime Rally** and allow 3 minutes 50 seconds from Start. Play continuous Bucket Blitz, then the 5-, 7-, and 9-pass Clutch Time plays. After the memory buzzer, Terp Takes introduces the prompt, accepts screened responses, and serves anonymous cards as voting opens. Rooms with one or two responses can continue with objective scoring. The protected presenter view can hide accepted takes and shows a rejection count. At the reveal, have the champion open the private reward screen, verify it in the presenter, and record distribution.

## Local verification

Run the checks in the repository and start the production build for the HTTP suites. Set `TERPRALLY_TEST_URL` and `DEMO_OPERATOR_TOKEN` in the test shell. Run `npm run test:load -- 1 3 30 45 3` and `npm run test:load:full -- 3 30`.

For the browser recovery regression, run an isolated Chromium profile with the remote debugging port bound to loopback and background throttling disabled. Set `CHROME_DEBUG_URL` to the debugging origin, then run `node tests/quick-rally.browser.mjs`. Use a dedicated local test session. The script drops one accepted shot response and one accepted play response, then returns three temporary errors to one player only during the results transition.

To increase the Quick workload to roughly two shots per player per second, run `TERPRALLY_SHOT_BURSTS=25 npm run test:load -- 30`. The browser regression measures consecutive touch releases under delayed responses.

Run `RALLY_BROWSER_PLAYERS=3 node tests/full-rally.browser.mjs` with the test server and isolated Chrome running. Use `TERPRALLY_SCREENSHOTS` to save representative views. Repeat with 1, 2, 4, and 5 to verify the complete Clutch Time to Terp Takes boundary and small-room voting fallback. The Chrome debugging port defaults to 19223.
