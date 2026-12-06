# TerpRally progress

## Hackathon rehearsal build

- Accelerated sessions now run a synchronized opening, five Bucket Blitz shot windows, a six-second handoff, two Clutch Time plays, and a championship reveal. Existing sessions keep their frozen plan and scoring rules.
- Bucket Blitz acknowledges identical championship-shot retries, recovers lost responses with a bounded retry and state read, and rejects changed or expired inputs. The court shows personalized make and miss feedback. Clutch Time animates four-pass and six-pass plays on a Maryland-themed playbook.
- The database finalizes eligible rankings, resolves exact ties once, and assigns one example reward. The winner's browser and the authorized presenter can read its private reference. The operator can cancel an unfinished session and start a new event.
- Added the system design, judge Q&A, demo runbook and repeatable concurrent workload. See `docs/SYSTEM_DESIGN.md` for timings and latency.

## Verified locally

- Passed formatting, ESLint, TypeScript, 12 unit tests, production build and Postman OpenAPI syntax validation.
- Production workloads completed with 10, 30 and 45 independent simulated players and zero unexpected HTTP or polling failures. At 30 players state p95 was 71 ms and accepted gameplay totals were 58 shots and 58 plays. Results were available about 70 seconds after Start.
- Isolated Chrome rehearsal covered two phone-sized touch viewports and desktop, a deliberately dropped shot response, refresh recovery, all five shot windows, watch and reproduce, and reward-reference privacy. Start through the post-reveal presenter check took 74.4 seconds. The complete podium fit in a 1280×720 viewport. A separate empty demo assigned no winner or reward.

## Remaining rehearsal work

- Public deployment needs an authorized hosting project and a populated shared PostgreSQL connection. Rehearse the public HTTPS QR and mobile cookies over cellular.
- Real-device group testing and difficulty calibration remain open. Scripted input verifies gameplay and server outcomes. It cannot establish how quickly first-time players understand or master the games.
- The reference supports the controlled example reward. A live giveaway needs approved terms and stronger participant verification.
