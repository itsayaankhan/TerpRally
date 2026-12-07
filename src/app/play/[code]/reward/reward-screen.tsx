"use client";

import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { SessionState } from "@/competition/contracts";
import { ArcadeShell } from "@/app/arcade-shell";
import { requestData } from "@/app/session-client";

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
        {visible ? (
          <>
            <p className="show-kicker">FIRST PLACE · MARYLAND HALFTIME</p>
            <h3>{championship.winner}</h3>
            {performance !== undefined && (
              <p className="reward-performance">
                {(performance * 100).toFixed(1)}% championship score
              </p>
            )}
            <div className="reward-prize-box">
              <strong>{state.session.event.reward}</strong>
              <small>{state.session.event.rewardNote}</small>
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
                <span>SHOW AT REWARDS TABLE</span>
              </div>
            )}
            <p className="reward-ref-block">
              <strong>Private reward reference</strong>
              <br />
              <code>{championship.rewardReference}</code>
            </p>
            <p className="rules">
              {championship.distributedAt
                ? "Maryland Athletics staff marked this reward distributed."
                : "Present this winning browser screen to the presenter or Maryland Athletics Rewards table to verify and claim your prize."}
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
