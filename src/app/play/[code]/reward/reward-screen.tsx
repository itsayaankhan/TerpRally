"use client";

import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { SessionState } from "@/competition/contracts";
import { ChampionshipScorecard } from "@/app/championship-scorecard";
import { ArcadeShell } from "@/app/arcade-shell";
import { TestudoMascot } from "@/app/brand";
import { requestData } from "@/app/session-client";
import { WinnerConfetti } from "@/app/winner-confetti";

export function RewardScreen({ code }: { code: string }) {
  const [state, setState] = useState<SessionState | null>();
  const [error, setError] = useState("");
  const [claimQr, setClaimQr] = useState("");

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

  const rally = state?.format === "arcade" ? state : undefined;
  const championship = rally?.championship;
  const player = rally?.results?.find((result) => result.yours);
  const visible =
    rally &&
    player?.rank === 1 &&
    championship?.rewardReference &&
    rally.serverNow >= championship.revealAt;

  useEffect(() => {
    if (!visible || !championship?.rewardReference) return;
    let active = true;
    const payload = `terprally:claim:${code}:${championship.rewardReference}`;
    void QRCode.toDataURL(payload, { width: 220, margin: 1 })
      .then((url) => {
        if (active) setClaimQr(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [championship?.rewardReference, code, visible]);

  return (
    <ArcadeShell
      title="Champion reward"
      seconds={null}
      board={false}
      players={0}
    >
      <section className="champion-reveal">
        {visible && <WinnerConfetti />}
        {visible ? (
          <>
            <TestudoMascot size={64} className="champion-testudo" />
            <p className="show-kicker">FIRST PLACE · MARYLAND HALFTIME</p>
            <h3>{championship.winner}</h3>
            <ChampionshipScorecard rally={rally} player={player} />
            <div className="reward-prize-box">
              <strong>{rally.session.event.reward}</strong>
              <small>{rally.session.event.rewardNote}</small>
            </div>
            <span
              className={
                championship.distributedAt
                  ? "claim-status-pill claimed"
                  : "claim-status-pill"
              }
            >
              {championship.distributedAt ? "REWARD CLAIMED" : "READY TO CLAIM"}
            </span>
            {claimQr && !championship.distributedAt && (
              <div className="qr-card reward-qr">
                <Image
                  src={claimQr}
                  alt="Winner reward claim QR code"
                  width={220}
                  height={220}
                  unoptimized
                />
                <span>SHOW TO THE PRESENTER</span>
              </div>
            )}
            <p className="reward-ref-block">
              <strong>Private reward reference</strong>
              <br />
              <code>{championship.rewardReference}</code>
            </p>
            <p className="rules">
              {championship.distributedAt
                ? "The presenter marked this example reward distributed."
                : "Show your QR code or private reference to the presenter to verify the example reward."}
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
      <p className="notice">
        <Link href={`/play/${code}`}>Back to the rally</Link>
      </p>
    </ArcadeShell>
  );
}
