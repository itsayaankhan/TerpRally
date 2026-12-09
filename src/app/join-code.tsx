"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isJoinCode, normalizeJoinCode } from "@/competition/codes";
import { Brand, TestudoMascot } from "./brand";

export default function JoinCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  return (
    <main className="shell entry-shell">
      <Brand />
      <div className="entry-layout">
        <section className="matchup entry-hero">
          <div className="entry-hero-top">
            <span className="eyebrow">MARYLAND BASKETBALL</span>
            <TestudoMascot size={58} className="entry-testudo" />
          </div>
          <h1>
            Win the
            <br /> halftime <span className="opponent">Maryland game show</span>
          </h1>
          <p>
            Drain moving-hoop buckets, nail the Clutch Time playbook, and win
            the Terp Takes crowd vote.
          </p>
          <div className="entry-court" aria-hidden="true">
            <i />
          </div>
        </section>
        <section className="lobby entry-join">
          <h2>Join the rally</h2>
          <p>Use the six-character code from the stadium screen.</p>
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
            <label htmlFor="code">Join code</label>
            <div className="join-fields">
              <input
                id="code"
                placeholder="ABC123"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase());
                  if (error) setError("");
                }}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={6}
                required
              />
              <button>Open lobby</button>
            </div>
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
          </form>
          <p className="notice">
            <Link href="/presenter">Presenter controls</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
