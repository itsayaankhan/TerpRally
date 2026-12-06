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
    for (const name of names.slice(6))
      await copyFile(new URL(name, root), join(directory, name));
    await Promise.all([refresh(), refresh(), refresh()]);
    assert.deepEqual((await db.query(query)).rows, []);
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
