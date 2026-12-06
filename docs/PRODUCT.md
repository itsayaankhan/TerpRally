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
| Bucket Blitz | Swipe or drag and release to shoot. Make as many baskets as possible in 60 seconds standard or 30 seconds accelerated. Hoop settings cycle in the same order for each player.             | 40%               |
| Terp Takes   | Submit a short answer to a Maryland-themed prompt and anonymously compare assigned pairs. Balance exposure, prevent self-votes and duplicate votes, and require adequate voting coverage. | 30%               |
| Clutch Time  | Remember and reproduce increasingly difficult sequences of court positions. The server generates and validates sequences.                                                                 | 30%               |

Bucket Blitz results rank by successful shots accepted before the deadline. A valid shot can score even if its animation finishes after the buzzer. Misses contribute zero. Championship normalization for the timed basket count will be defined in Stage 3. Record integer precision for successful shots separately for future tiebreaking. One legitimate attempt counts toward participation even if it misses. Stage 2 displays separate development results for Bucket Blitz and Clutch Time without assigning a reward.

## Current session flow

An operator starts once. The five-second opening countdown leads to Bucket Blitz, a five-second introduction, then Clutch Time and two-game results. Accelerated play lasts 69 seconds from the first round to results. Standard play lasts 125 seconds.

Bucket Blitz maps swipe direction and distance into a shared deterministic court model. Each session freezes the ordered hoop settings. Clutch Time uses plays of three and four spots in accelerated mode, and four, five, and six spots in standard mode. Memory performance M is total correct prefix positions divided by all configured positions. Unsubmitted plays contribute zero. Only joined players receive the active sequence during the watch window. Browser automation can still inspect or reproduce authorized input.

## Championship and reward

With normalized creative performance C and memory performance M, overall performance is `P = 0.40B + 0.30C + 0.30M`. If creative voting is globally unavailable or completed coverage is insufficient, use `P = (0.40B + 0.30M) / 0.70`.

Eligibility requires a legitimate shot, an eligible creative response and at least one assigned vote when voting is available, and a submitted memory sequence. Waive requirements for globally unavailable games. Incorrect or unsuccessful attempts qualify as participation. Everyone can finish.

Rank by normalized overall performance, combined weighted objective performance, basketball success rate, completely correct memory sequences, and valid basketball precision. Use consistent fixed-precision comparisons, then a secure random ordering only within exact ties. Publish the rules and persist ranking and reward assignment transactionally. The default awards one material prize. Additional podium places recognize performance. Use approved eligibility and contest terms before offering real sponsored rewards.

## Roadmap

1. Product pivot and Bucket Blitz.
2. Bucket Blitz overhaul, Clutch Time, and automatic multi-game progression.
3. Terp Takes, balanced voting, normalized championship scoring, exact-tie resolution, and reward assignment.
4. Premium mobile experience, stadium presentation, synchronized winner reveal, private reward screen, and polished operator controls.
5. Public deployment, hosted database verification, real-device testing, and presentation rehearsal.
