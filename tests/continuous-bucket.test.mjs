import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { continuousBucketRound } from "../src/competition/game-plan.ts";

test("continuous SQL writes are idempotent, rate-limited, deadline-bound and normalized over eligible players", async () => {
  const db = new PGlite();
  const root = new URL("../supabase/migrations/", import.meta.url);
  try {
    const names = (await readdir(root)).sort();
    const latest = names.findIndex((name) => name.startsWith("202612060009"));
    for (const filename of names.slice(0, latest))
      await db.exec(await readFile(new URL(filename, root), "utf8"));
    const rows = async (sql, params) => (await db.query(sql, params)).rows;
    async function create(code, bucket, sequences, elapsed) {
      const plan = [bucket, { game: "clutchTime", seconds: 25, sequences }];
      const [session] = await rows(
        `insert into rally.sessions (join_code,opponent,tipoff_at,venue,mode,reward_title,reward_note,trivia_seconds,starts_at,game_plan)
         values ($1,'Away',now(),'Arena','accelerated','Example','Example',20,
           now()-make_interval(secs => $3),$2::jsonb) returning id`,
        [code, JSON.stringify(plan), elapsed],
      );
      return session.id;
    }
    const bad = await create(
      "BADCFG",
      {
        game: "bucketBlitz",
        scoring: "championship",
        seconds: 25,
        attempts: [1, 2, 3, 4, 5],
      },
      { length: 12 },
      120,
    );
    await assert.rejects(rows("select rally.finalize_bucket($1)", [bad]), {
      code: "22023",
    });
    for (const filename of names.slice(latest))
      await db.exec(await readFile(new URL(filename, root), "utf8"));
    assert.deepEqual(
      await Promise.all([
        rows("select rally.finalize_bucket($1) as ok", [bad]),
        rows("select rally.finalize_bucket($1) as ok", [bad]),
      ]),
      [[{ ok: true }], [{ ok: true }]],
    );

    const watch = [
      "left-corner",
      "right-corner",
      "left-corner",
      "right-corner",
      "left-corner",
    ];
    const id = await create(
      "CNTNUS",
      continuousBucketRound("accelerated"),
      [watch],
      1,
    );
    const identity = (index) => String(index).padStart(64, "0");
    const roster = await rows(
      `insert into rally.session_participants (session_id,identity_hash,display_name)
       select $1,lpad(i::text,64,'0'),'Player ' || i from generate_series(1,4) i
       returning id, identity_hash`,
      [id],
    );
    async function shoot(player, shotId, power = 0.6) {
      const [result] = await rows(
        "select * from rally.save_continuous_shot($1,$2,$3,0,1,$4,true,600)",
        [id, identity(player), shotId, power],
      );
      return result;
    }
    const replay = randomUUID();
    const concurrent = await Promise.all([shoot(1, replay), shoot(1, replay)]);
    assert.ok(
      concurrent.every(({ outcome, shots }) => outcome === "ok" && shots === 1),
    );
    assert.equal((await shoot(1, replay, 0.7)).outcome, "duplicate");
    const burst = await Promise.all(
      Array.from({ length: 8 }, () => shoot(1, randomUUID())),
    );
    assert.deepEqual(
      burst.map(({ outcome }) => outcome),
      ["ok", "ok", "ok", "ok", "ok", "ok", "ok", "limited"],
    );
    await rows(
      `insert into rally.bucket_shots (session_id,participant_id,ordinal,direction_x,direction_y,power,made,precision)
       select $1,p.id,g,0,1,0.6,true,case when p.identity_hash=$2 then 700 else 300 end
       from rally.session_participants p cross join generate_series(0,11) g
       where p.session_id=$1 and (p.identity_hash=$4 or (p.identity_hash in ($2,$3) and g < 4))`,
      [id, identity(2), identity(3), identity(4)],
    );
    for (const player of roster.filter(
      (player) => player.identity_hash !== identity(4),
    ))
      await rows(
        `insert into rally.clutch_submissions (session_id,participant_id,ordinal,positions,correct_prefix)
         values ($1,$2,0,$3::jsonb,2)`,
        [id, player.id, JSON.stringify(watch)],
      );
    await rows(
      "update rally.sessions set starts_at=clock_timestamp()-interval '2 minutes' where id=$1",
      [id],
    );
    assert.equal((await shoot(1, randomUUID())).outcome, "closed");
    await Promise.all(
      Array.from({ length: 4 }, () =>
        rows("select rally.finalize_bucket($1)", [id]),
      ),
    );
    assert.equal((await shoot(1, replay)).shots, 8);
    const ranking = await rows(
      `select p.display_name as name, c.numerator, c.denominator, c.reward_reference from rally.championship_results c
       join rally.session_participants p on p.id=c.participant_id where c.session_id=$1 order by c.rank`,
      [id],
    );
    assert.deepEqual(
      ranking.map(({ name, numerator, denominator }) => [
        name,
        numerator,
        denominator,
      ]),
      [
        ["Player 1", 208, 280],
        ["Player 2", 128, 280],
        ["Player 3", 128, 280],
      ],
    );
    assert.equal(
      ranking.filter(({ reward_reference }) => reward_reference !== null)
        .length,
      1,
    );
    const shortId = await create(
      "SHRTLY",
      continuousBucketRound("accelerated"),
      [watch],
      1,
    );
    const [{ id: shortPlayer }] = await rows(
      "insert into rally.session_participants(session_id,identity_hash,display_name) values ($1,$2,'Short Play') returning id",
      [shortId, identity(1)],
    );
    const opens = new Date(Date.now() - 3000).toISOString();
    const closes = new Date(Date.now() + 3000).toISOString();
    const shotId = randomUUID();
    const movingQuery =
      "select outcome, released_ms from rally.save_moving_shot($1,$2,$3,0,1,0.6,true,500,$4,$5)";
    assert.deepEqual(
      await rows(movingQuery, [shortId, identity(1), shotId, 1000, 1001]),
      [{ outcome: "ok", released_ms: 1001 }],
    );
    assert.deepEqual(
      await rows(movingQuery, [shortId, identity(1), shotId, 1000, 2000]),
      [{ outcome: "ok", released_ms: 1001 }],
    );
    assert.equal(
      (await rows(movingQuery, [shortId, identity(1), shotId, 1200, 1200]))[0]
        .outcome,
      "duplicate",
    );
    assert.equal(
      (
        await rows(
          "select rally.save_clutch_play($1,$2,0,$3::jsonb,1,$4,$5,5) as outcome",
          [
            shortId,
            identity(1),
            JSON.stringify(watch.slice(0, 1)),
            opens,
            closes,
          ],
        )
      )[0].outcome,
      "ok",
    );
    assert.deepEqual(
      await rows(
        "select correct_prefix, expected_length from rally.clutch_submissions where participant_id=$1",
        [shortPlayer],
      ),
      [{ correct_prefix: 1, expected_length: 5 }],
    );
    const takes = await create(
      "FALLBK",
      continuousBucketRound("accelerated"),
      [watch],
      120,
    );
    await rows(
      `update rally.sessions set game_plan = game_plan || '[{"game":"takesVote","seconds":1}]'::jsonb where id=$1`,
      [takes],
    );
    await db.exec(`create or replace function rally.assign_takes(p_id uuid, p_opens timestamptz)
      returns void language plpgsql as $$ begin raise data_exception; end; $$`);
    assert.deepEqual(
      await rows("select rally.assign_takes_or_fallback($1, now()) as state", [
        takes,
      ]),
      [{ state: "22000" }],
    );
    await rows("select rally.finalize_bucket($1)", [takes]);
    assert.deepEqual(
      await rows(
        "select takes_assigned, creative_scored from rally.sessions where id=$1",
        [takes],
      ),
      [{ takes_assigned: true, creative_scored: false }],
    );
  } finally {
    await db.close();
  }
});
