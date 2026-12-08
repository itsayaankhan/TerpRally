# TerpRally

TerpRally is a Jackbox-inspired multiplayer game show for Maryland sporting events. It turns a scan-and-wait giveaway into a short competition where students earn a chance at an advertised reward through skill, creativity, and participation. A better giveaway experience is the goal. Increased attendance and retention are hypotheses.

The hackathon demo uses actual players, gameplay, and results with a fictional event and clearly labeled example reward. It runs independently of live sports data, AI, official UMD integrations, and additional hardware. There is no official affiliation.

## Interfaces

- **Player:** Join from a phone by QR, link, or code. Enter a name, read the rules, and play every available game. See personal feedback and final results. Awarded players see a private reward screen.
- **Stadium:** Show the event, prize, QR, code, and total participants. During play, show the current game, clock, and aggregate activity. Reveal the actual champion or podium after play. Individual activity stays private while games are active.
- **Operator:** Securely configure an event and reward, select timing, copy the invitation, open the board, monitor participation, start, view results, restore the event after refresh, and explicitly create another event. The server advances play.

## Games

| Game         | Gameplay                                                                                                                                                                                  | New Full and Showcase weight |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Bucket Blitz | Swipe or drag to lead the moving hoop. Each release immediately leaves another ball ready.                                                                                                | 45%                          |
| Terp Takes   | Submit a short answer to a Maryland-themed prompt and anonymously compare assigned pairs. Balance exposure, prevent self-votes and duplicate votes, and require adequate voting coverage. | 45%                          |
| Clutch Time  | Remember and reproduce increasingly difficult sequences of court positions. The final tap submits automatically. Banked partial plays receive prefix credit.                              | 10%                          |

The server stores made shots and integer precision from 0 to 1000. Precision is used only as the final merit tiebreaker.

## Competition formats

- **Quick Rally** uses a five-second opening, 25 seconds of continuous Bucket Blitz, a four-second transition, two 13-second Clutch Time plays (five and seven passes), and a four-second reveal. The intended walkthrough is 64 seconds from Start, excluding manually managed registration.
- **Full Halftime Rally** opens for five seconds, then schedules 60 seconds of Bucket Blitz, a three-second transition, three 16-second Clutch Time plays (five, seven and nine passes), a two-second transition, a five-second Terp Takes introduction, 45 seconds to write, 55 seconds to vote, a three-second close, and a four-second reveal. The intended walkthrough is 230 seconds from Start.
- **Showcase Rally** runs for 106 seconds from Start: five seconds of countdown, 23 seconds of Bucket Blitz, a two-second transition, one 15-second eight-pass Clutch Time play, a two-second transition, a three-second Terp Takes introduction, 25 seconds to write, 25 seconds to vote, a two-second close, and a four-second reveal. Each participant receives up to three anonymous comparisons, with the same coverage requirement and objective fallback.

All formats use one server-owned timeline and retain their configuration for the life of the session.

## Championship and reward

For continuous Bucket Blitz, B is the player's made baskets divided by the highest basket count among championship-eligible players in that rally. If nobody eligible scores, B is zero. M is correct prefix passes divided by the configured passes. C is `(wins + 2) / (completed comparisons + 4)` for an eligible response.

New Full Halftime and Showcase Rallies freeze `P = 0.45B + 0.10M + 0.45C` at creation. If voting coverage is insufficient, everyone uses `(0.45B + 0.10M) / 0.55`. Quick Rally continues to use `(0.40B + 0.30M) / 0.70`. Earlier three-game plans retain `0.40B + 0.30M + 0.30C` and their original objective fallback. Eligibility applies to all games that count for the session, and missing individual games do not change the weights.

Eligibility requires an accepted shot and memory play. When creativity counts, submit an eligible take and vote at least once if you were assigned a valid comparison. Rank by score, combined objective performance using the session’s objective weights, made baskets, perfect plays, and average precision over made shots (zero with no makes). Secure random order applies only to any exact remaining ties. Finalization persists one example reward, visible to the winning browser and presenter. Only the presenter can record distribution. Player results show personal placement, overall score, and a game breakdown. The projector shows the champion and top three. The winning browser can open its private claim QR.

## Terp Takes and moderation

Eighteen local prompts supply a randomly selected, frozen prompt for each Full Halftime or Showcase Rally. Players write up to 120 characters and anonymously vote on assigned comparisons. There is no manual advance. The server normalizes text and checks it with the local Obscenity English dataset, configured phrase rules, and spam and contact filters. Rejected text remains private to the draft and can be revised. The operator can hide an accepted take until voting closes. Hiding a take invalidates every affected comparison and vote. The stadium only shows the prompt and aggregate counts.

Keyword screening cannot understand every harm or context. A real stadium deployment needs human moderation policies and stronger participant identity checks.

## Roadmap

1. Product pivot and Bucket Blitz.
2. Bucket Blitz overhaul, Clutch Time, and automatic multi-game progression.
3. Terp Takes, balanced voting, normalized championship scoring, exact-tie resolution, and reward assignment.
4. Premium mobile experience, stadium presentation, synchronized winner reveal, private reward screen, and polished operator controls.
5. Public deployment, hosted database verification, real-device testing, and presentation rehearsal.
