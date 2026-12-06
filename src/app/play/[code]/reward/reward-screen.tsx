"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SessionState } from "@/competition/contracts";
import { ArcadeShell } from "@/app/arcade-shell";
import { requestData } from "@/app/session-client";

export function RewardScreen({ code }: { code: string }) {
  const [state, setState] = useState<SessionState | null>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void requestData<SessionState>(
      `/api/sessions/${encodeURIComponent(code)}`,
      {
        signal: controller.signal,
      },
    )
      .then(setState)
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Reward details could not be loaded.",
          );
          setState(null);
        }
      });
    return () => controller.abort();
  }, [code]);

  const championship =
    state?.format === "arcade" ? state.championship : undefined;
  const performance =
    state?.format === "arcade"
      ? state.results?.find((result) => result.yours)?.performance
      : undefined;
  const visible =
    state &&
    championship?.rewardReference &&
    state.serverNow >= championship.revealAt;
  return (
    <ArcadeShell
      title="Champion reward"
      seconds={null}
      board={false}
      players={0}
    >
      <section className="champion-reveal">
        {visible ? (
          <>
            <p className="show-kicker">FIRST PLACE</p>
            <h3>{championship.winner}</h3>
            {performance !== undefined && (
              <p className="reward-performance">
                {(performance * 100).toFixed(1)}% championship score
              </p>
            )}
            <p>{state.session.event.reward}</p>
            <p>{state.session.event.rewardNote}</p>
            <p>
              <strong>Private reward reference</strong>
              <br />
              <code>{championship.rewardReference}</code>
            </p>
            <p>
              {championship.distributedAt
                ? "The presenter marked this reward distributed."
                : "Show this screen in your winning browser to the presenter to collect the example reward."}
            </p>
          </>
        ) : (
          <p role="status">
            {error ||
              (state === undefined
                ? "Loading reward…"
                : "This browser has no revealed reward for this rally.")}
          </p>
        )}
      </section>
      <Link href={`/play/${code}`}>Back to the rally</Link>
    </ArcadeShell>
  );
}
