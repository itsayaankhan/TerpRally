import assert from "node:assert/strict";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localMigrations } from "../src/server/local-migrations.ts";

test("a running embedded connection upgrades a schema-006 championship before the next results query", async () => {
  const db = new PGlite();
  const root = new URL("../supabase/migrations/", import.meta.url);
  const directory = await mkdtemp(join(tmpdir(), "terprally-upgrade-"));
  try {
    const names = (await readdir(root)).sort();
    for (const name of names.slice(0, 6))
      await copyFile(new URL(name, root), join(directory, name));
    const refresh = localMigrations(db, directory, 0);
    await refresh();
    const query =
      "select distributed_at, creative_performance from rally.championship_results";
    await assert.rejects(db.query(query), { code: "42703" });
    const session = (
      await db.query(`insert into rally.sessions
      (join_code, opponent, tipoff_at, venue, mode, reward_title, reward_note, trivia_seconds)
      values ('ABDRLY','Away',now(),'Arena','accelerated','Example','Example',20) returning id`)
    ).rows[0];
    const participant = (
      await db.query(
        "insert into rally.session_participants(session_id, identity_hash, display_name) values ($1,$2,'Rehearsal Player') returning id",
        [session.id, "1".repeat(64)],
      )
    ).rows[0];
    await db.query(
      "insert into rally.bucket_shots(session_id,participant_id,ordinal,direction_x,direction_y,power,made,precision) values ($1,$2,0,0,1,0.6,true,620)",
      [session.id, participant.id],
    );
    const earned = (
      await db.query(
        "insert into rally.championship_results(session_id,participant_id,rank,numerator,denominator,reward_reference) values ($1,$2,1,6,10,gen_random_uuid()) returning reward_reference",
        [session.id, participant.id],
      )
    ).rows[0];
    for (const name of names.slice(6))
      await copyFile(new URL(name, root), join(directory, name));
    await Promise.all([refresh(), refresh(), refresh()]);
    assert.deepEqual((await db.query(query)).rows, [
      { distributed_at: null, creative_performance: null },
    ]);
    assert.deepEqual(
      (
        await db.query(
          "select reward_reference from rally.championship_results",
        )
      ).rows,
      [earned],
    );
    assert.deepEqual(
      (await db.query("select made, precision from rally.bucket_shots")).rows,
      [{ made: true, precision: 620 }],
    );
    assert.deepEqual(
      (await db.query("select id from rally.sessions where join_code='ABDRLY'"))
        .rows,
      [session],
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int as applied from public.schema_migrations",
        )
      ).rows[0].applied,
      names.length,
    );
  } finally {
    await db.close();
    await rm(directory, { recursive: true, force: true });
  }
});
