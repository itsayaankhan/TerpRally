# TerpRally

TerpRally is a Jackbox-inspired multiplayer game show for Maryland sporting events. It turns a scan-and-wait giveaway into a short competition where students earn a chance at an advertised reward through skill, creativity, and participation. A better giveaway experience is the goal. Increased attendance and retention are hypotheses.

The hackathon demo uses actual players, gameplay, and results with a fictional event and clearly labeled example reward. It runs independently of live sports data, AI, official UMD integrations, and additional hardware. There is no official affiliation.

## Interfaces

- **Player:** Join from a phone by QR, link, or code. Enter a name, read the rules, and play every available game. See personal feedback and final results. Awarded players see a private reward screen.
- **Stadium:** Show the event, prize, QR, code, and total participants. During play, show the current game, clock, and aggregate activity. Reveal the actual champion or podium after play. Individual activity stays private while games are active.
- **Operator:** Securely configure an event and reward, select timing, copy the invitation, open the board, monitor participation, start, view results, restore the event after refresh, and explicitly create another event. The server advances play.

## Games

| Game         | Gameplay                                                                                                                                                                                  | Normalized weight |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Bucket Blitz | Swipe or drag and release to shoot. Demo uses five shared five-second windows. Standard runs 60 seconds with cycling hoop settings.                                                       | 40%               |
| Terp Takes   | Submit a short answer to a Maryland-themed prompt and anonymously compare assigned pairs. Balance exposure, prevent self-votes and duplicate votes, and require adequate voting coverage. | 30%               |
| Clutch Time  | Remember and reproduce increasingly difficult sequences of court positions. The server generates and validates sequences.                                                                 | 30%               |

The server stores made shots and integer precision from 0 to 1000. Precision only breaks ties among participants with the same basket count.

## Current session flow

The accelerated demo opens with a five-second countdown, followed by five five-second Bucket Blitz windows, a six-second transition, and two 17-second Clutch Time plays. The server finalizes at about 70 seconds after Start, then players and the stadium see a four-second reveal. Registration and the winner handoff take place outside this engine clock. Standard sessions use the existing practice-style development results.

Bucket Blitz maps swipe direction and distance into one deterministic court model. A demo player can take one shot in each shared window and can skip windows. Each session freezes its goals and sequences. The opening memory play uses four spots. The second uses six. Only joined players receive the active sequence during its watch window.

## Championship and reward

For the demo, B is baskets divided by five and M is correct prefix positions divided by ten. Overall performance is `P = (0.40B + 0.30M) / 0.70`. Misses and skipped opportunities score zero. Eligibility requires one accepted attempt in each game.

Rank eligible participants by exact normalized performance, basket count, completely correct memory sequences, and made-shot precision. A secure draw orders exact remaining ties. The database persists the result and one example reward reference atomically. Only the winning browser and authorized operator can read the reference. No reward is assigned without an eligible participant.

A future competition with Terp Takes uses `P = 0.40B + 0.30C + 0.30M` and adds its published participation requirements. Use approved contest terms and stronger account verification before assigning real prizes.

## Roadmap

1. Product pivot and Bucket Blitz.
2. Bucket Blitz overhaul, Clutch Time, and automatic multi-game progression.
3. Terp Takes, balanced voting, normalized championship scoring, exact-tie resolution, and reward assignment.
4. Premium mobile experience, stadium presentation, synchronized winner reveal, private reward screen, and polished operator controls.
5. Public deployment, hosted database verification, real-device testing, and presentation rehearsal.
