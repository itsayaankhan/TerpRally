# Demo runbook

## Preflight

**Public rehearsal.** Provision a Next.js Node runtime and a shared PostgreSQL 15+ database. Apply the SQL files in `supabase/migrations/` in filename order using a migration runner that records applied files. Allocate a separate rehearsal database from any production competition data. Set `DATABASE_URL` to the pooled TLS connection and `DEMO_OPERATOR_TOKEN` to a private, URL-safe token of at least 32 characters. Build with Node 24 and `npm ci && npm run build`. Serve over HTTPS. Open the public site from a phone on cellular and verify QR origin, cookies, persistence, timings, and operator access. Run the load script against a dedicated rehearsal instance with the organizer's authorization.

**Local rehearsal.** Use Node 24, run `npm ci`, and put the operator token in `.env.local`. Keep `DATABASE_URL` empty for PGlite. Use one running process per embedded database directory and run separate development and production rehearsals in isolated directories. Run `npm run dev -- --hostname 0.0.0.0` and open `http://<reachable-LAN-IP>:3000/presenter`. Use a network that permits device-to-device connections. The board encodes the origin from which it was opened.

## Run of show

1. Unlock `/presenter`, select **Quick Rally**, enter the event and example reward, and choose **Create new event**. Open the board in its own tab. Use the browser's fullscreen command and keep presenter controls in a separate window.
2. Open registration before the timer if possible. On screen, ask players to scan, enter a display name, and join. Use the board count as confirmation. Allow about 20 seconds in the talk track, with actual join time dependent on the crowd.
3. Press **Start halftime** once. The engine schedules 5 seconds opening, 25 seconds Bucket Blitz, 4 seconds transition, and 26 seconds Clutch Time. Tell players to swipe toward the hoop and keep shooting until the buzzer. For Clutch Time, watch each pass, and tap the spots in order. The final tap submits the play.
4. The database finalizes around 60 seconds after Start. The stadium and player reveal follows the four-second final-whistle beat. Explain that basketball relative to the best eligible basket count and correct passes out of twelve are weighted four to three, and that players must submit in both games. Show the winner's own phone and compare its private reference with the authorized presenter record. Reserve the remaining presentation time for questions.
5. Create a new event for a fresh run. If a running event breaks, choose **Cancel session**, confirm, then create a new event and display its new QR.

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
