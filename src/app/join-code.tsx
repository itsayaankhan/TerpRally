"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isJoinCode, normalizeJoinCode } from "@/competition/codes";
import { Brand } from "./brand";

export default function JoinCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  return (
    <main className="shell">
      <Brand />
      <section className="matchup">
        <div className="match-meta">
          <span className="eyebrow">MARYLAND TERRAPINS BASKETBALL</span>
          <span className="demo">XFINITY CENTER · HALFTIME</span>
        </div>
        <h1>
          TERP RALLY<span className="opponent">HALFTIME COMPETITION</span>
        </h1>
        <p className="game-time">
          Compete live from your seat for Maryland game-day rewards.
        </p>
        <div className="round-pills" aria-label="Competition rounds">
          <span className="round-pill">
            <strong>01</strong> Bucket Blitz
          </span>
          <span className="round-pill">
            <strong>02</strong> Clutch Time
          </span>
          <span className="round-pill">
            <strong>03</strong> Podium Reveal
          </span>
        </div>
      </section>
      <section className="lobby">
        <div className="lobby-heading">
          <h2>Join a live session</h2>
          <span className="count">6-CHARACTER CODE</span>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const normalized = normalizeJoinCode(code);
            if (!isJoinCode(normalized)) {
              setError(
                "Enter the six-character code from the presentation board.",
              );
              return;
            }
            router.push(`/play/${normalized}`);
          }}
        >
          <label htmlFor="code" className="field-label">
            Arena join code
          </label>
          <div className="join-fields">
            <input
              id="code"
              className="code-input"
              placeholder="e.g. TERP26"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={8}
              required
            />
            <button>Enter lobby</button>
          </div>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
        </form>
        <p className="notice presenter-link-row">
          Running the jumbotron?{" "}
          <Link href="/presenter">Open presenter controls</Link>
        </p>
      </section>
    </main>
  );
}
