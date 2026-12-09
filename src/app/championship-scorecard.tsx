import type { ArcadeResult, ArcadeSessionState } from "@/competition/contracts";

export function ChampionshipScorecard({
  rally,
  player,
}: {
  rally: ArcadeSessionState;
  player: ArcadeResult;
}) {
  const basketballBase =
    rally.bucket?.totalAttempts ??
    (rally.results ?? []).reduce(
      (best, result) => (result.rank ? Math.max(best, result.baskets) : best),
      0,
    );
  const basketballShare = basketballBase
    ? Math.round((player.baskets / basketballBase) * 100)
    : 0;

  return (
    <section
      className="championship-scorecard"
      aria-label="Your championship result"
    >
      <div className="scorecard-summary">
        <p>
          <span>Your placement</span>
          <strong>{player.rank ? `#${player.rank}` : "Unranked"}</strong>
        </p>
        <p>
          <span>Rally score</span>
          <strong>
            {player.performance === undefined
              ? "—"
              : `${(player.performance * 100).toFixed(1)}%`}
          </strong>
        </p>
      </div>
      {player.rank === undefined && (
        <p className="rules">
          An overall rally score requires qualifying participation.
        </p>
      )}
      <dl className="scorecard-games">
        <div>
          <dt>Bucket Blitz</dt>
          <dd>
            {player.baskets} {player.baskets === 1 ? "basket" : "baskets"}
            {player.rank && (
              <small>
                {basketballBase > 0 && player.baskets === basketballBase
                  ? "Top shooter (100%)"
                  : `${basketballShare}% of top shooter`}
              </small>
            )}
          </dd>
        </div>
        {player.clutch && (
          <div>
            <dt>Clutch Time</dt>
            <dd>
              {player.clutch.correctPositions}/{rally.clutchTotalPositions}{" "}
              passes
              {rally.clutchTotalPositions ? (
                <small>
                  {Math.round(
                    (player.clutch.correctPositions /
                      rally.clutchTotalPositions) *
                      100,
                  )}
                  % accuracy
                </small>
              ) : null}
            </dd>
          </div>
        )}
        {rally.fullRally && (
          <div>
            <dt>Terp Takes</dt>
            <dd>
              {rally.championship?.creativeScored
                ? player.creativePerformance === undefined
                  ? "—"
                  : `${(player.creativePerformance * 100).toFixed(1)}% crowd win rate`
                : "Unscored"}
            </dd>
          </div>
        )}
      </dl>
      <p className="scorecard-explainer">
        Rally score combines your Bucket Blitz pace (vs. top shooter), Clutch
        Time pass accuracy
        {rally.fullRally ? ", and Terp Takes crowd win rate." : "."}
      </p>
    </section>
  );
}
