# Demo runbook

## Preflight

**Public rehearsal.** Provision a Next.js Node runtime and a shared PostgreSQL 15+ database. Apply the SQL files in `supabase/migrations/` in filename order using a migration runner that records applied files. Allocate a separate rehearsal database from any production competition data. Set `DATABASE_URL` to the pooled TLS connection and `DEMO_OPERATOR_TOKEN` to a private, URL-safe token of at least 32 characters. Build with Node 24 and `npm ci && npm run build`. Serve over HTTPS. Open the public site from a phone on cellular and verify QR origin, cookies, persistence, timings, and operator access. Run the load script against a dedicated rehearsal instance with the organizer's authorization.

**Local rehearsal.** Use Node 24, run `npm ci`, and put the operator token in `.env.local`. Keep `DATABASE_URL` empty for PGlite. Run `npm run dev -- --hostname 0.0.0.0` and open `http://<reachable-LAN-IP>:3000/presenter`. Use a network that permits device-to-device connections. The board encodes the origin from which it was opened.

## Run of show

1. Unlock `/presenter`, select **Quick Rally**, enter the event and example reward, and choose **Create new event**. Open the board in its own tab. Use the browser's fullscreen command and keep presenter controls in a separate window.
2. Open registration before the timer if possible. On screen, ask players to scan, enter a display name, and join. Use the board count as confirmation. Allow about 20 seconds in the talk track, with actual join time dependent on the crowd.
3. Press **Start halftime** once. The engine schedules 5 seconds opening, 25 seconds Bucket Blitz, 6 seconds transition, and 34 seconds Clutch Time. Tell players to swipe toward the hoop and take one shot in each window. For Clutch Time, watch each pass, tap the spots in order, and press **Lock play**.
4. The database finalizes around 70 seconds after Start. The stadium and player reveal follows the four-second final-whistle beat. Explain that baskets out of five and correct passes out of ten are weighted four to three, and that players must submit in both games. Show the winner's own phone and compare its private reference with the authorized presenter record. Reserve the remaining presentation time for questions.
5. Create a new event for a fresh run. If a running event breaks, choose **Cancel session**, confirm, then create a new event and display its new QR.

## If something goes wrong

- QR opens localhost or the wrong host. Reopen the board from the public HTTPS or validated LAN origin and rescan.
- A phone disconnects. Reopen the same link in the same browser. Accepted attempts and the live timeline are restored.
- The projector refreshes. Its board link resumes the shared phase. Do the same on the presenter browser to restore its current session.
- No eligible player. The board shows that outcome, and the demo assigns no reward.
- Internet unavailable. Use a validated hotspot with the local production build and a small number of emulated or physical players. If the hotspot also fails, use a prerecorded rehearsal and label it as recorded. Neither fallback is evidence of a successful live 30-phone event.

## Full Halftime Rally

Select **Full Halftime Rally** and leave about four minutes after Start. After the 60-second basketball round, let players read the prompt, lock a short take, then vote on their assigned cards. The protected presenter view shows accepted responses and the rejection count. Hide a response there if necessary. The stadium displays only the prompt and aggregate counts. At the reveal, ask the champion to open their private reward screen, verify it against the operator record, then use **Mark distributed**.
