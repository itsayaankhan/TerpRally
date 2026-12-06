# Judge questions

| Question                                         | Answer                                                                                                                                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What problem are you solving?                    | Game-day giveaways are often passive. TerpRally makes participation a short social competition. Enjoyment and turnout effects are hypotheses.                                                        |
| Why Maryland?                                    | The event flow and court art are designed for a Maryland student section. Schools or sponsors can configure an event reward. This is an independent prototype.                                       |
| What happens when 30 people join?                | Each browser registers independently under the same code. The board shows a live aggregate. See the measured rehearsal results in SYSTEM_DESIGN.md.                                                  |
| How are devices synchronized?                    | The server stores one start time and one fixed game plan. Clients poll for authoritative phase state and animate between responses using those timestamps.                                           |
| How does a basket count?                         | The swipe gives a direction and strength. The server reconstructs the descending rim intersection from the frozen hoop and calculates both the made shot and precision.                              |
| How is memory scored?                            | Credit ends at the first wrong pass. The denominator includes every configured pass, including skipped plays.                                                                                        |
| How do you compare games?                        | Quick Rally weights normalized basketball and memory four to three. Full Halftime Rally weights basketball, creativity and memory 40%, 30% and 30%. Participation rules follow the games that count. |
| How do you choose a winner or break a tie?       | Compare exact performance, baskets, perfect plays, then precision. Only exact remaining ties use a secure draw. The database stores the order once.                                                  |
| Can a client edit its score or duplicate a shot? | The server derives scores from inputs. A unique participant-and-window key prevents duplicate scoring. Tools can still automate gestures or inspect sequences delivered to that browser.             |
| What happens on refresh?                         | The browser cookie identifies the participant and accepted attempts. The app reads the current phase and doesn't replay earlier phases.                                                              |
| What is the example reward reference?            | One database record links the winner to the configured example reward. The winning browser and operator can see its reference. A copied reference confers no access.                                 |
| What database do you use?                        | PGlite runs the local rehearsal. Shared PostgreSQL is the deployed architecture so multiple app instances see the same state.                                                                        |
| What about thousands of students?                | That requires further load testing. A larger rollout could use shared PostgreSQL pooling, cached or batched public reads, and measured fan-out.                                                      |
| What would a real Maryland pilot need?           | Public deployment and device rehearsal, an approved contest and sponsor workflow, stronger identity verification, and a measurement plan.                                                            |

## Terp Takes

**How do you choose who votes on what?** Small rooms receive every distinct eligible pairing they can compare, excluding their own work. Larger rooms receive five comparisons each. The allocator favors underexposed responses and less-used pairs. Assignments persist for refresh.

**Can someone put an offensive take on the projector?** The server filters responses and display names, and the presenter can hide a response. Only the approved prompt and aggregate counts appear on the stadium display. Local screening cannot recognize every contextual abuse.

**What if too few people vote?** The server checks completed exposures for every eligible response. If the threshold fails, creativity is globally unscored and the same objective-only weights apply to everyone.
