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
        <span className="eyebrow">MARYLAND BASKETBALL</span>
        <h1>
          HALFTIME<span className="opponent">COMPETITION</span>
        </h1>
      </section>
      <section className="lobby">
        <h2>Join a session</h2>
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
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoCapitalize="characters"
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
    </main>
  );
}
