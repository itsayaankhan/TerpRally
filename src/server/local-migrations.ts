import type { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

async function migrate(db: PGlite, directory: string, files: string[]) {
  await db.exec(`create table if not exists public.schema_migrations (
    filename text primary key,
    applied_at timestamptz not null default clock_timestamp()
  )`);

  for (const filename of files) {
    const recorded = await db.query(
      "select 1 from public.schema_migrations where filename = $1",
      [filename],
    );
    if (recorded.rows.length > 0) continue;

    if (filename.startsWith("202612050001")) {
      const installed = await db.query<{ events: string | null }>(
        "select to_regclass('rally.events') as events",
      );
      if (installed.rows[0]?.events) {
        await db.query(
          "insert into public.schema_migrations (filename) values ($1) on conflict do nothing",
          [filename],
        );
        continue;
      }
    }

    const sql = await readFile(resolve(directory, filename), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query(
        "insert into public.schema_migrations (filename) values ($1)",
        [filename],
      );
    });
  }
}

// Next can reload route code while keeping the global PGlite connection alive.
export function localMigrations(
  db: PGlite,
  directory: string,
  intervalMs = 1000,
) {
  let appliedManifest: string | undefined;
  let checkAfter = 0;
  let pending: Promise<void> | undefined;
  return async function refreshSchema() {
    if (pending) return pending;
    if (Date.now() < checkAfter) return;
    pending = (async () => {
      const files = (await readdir(directory))
        .filter((file) => file.endsWith(".sql"))
        .sort();
      const manifest = files.join("\n");
      if (manifest !== appliedManifest) {
        await migrate(db, directory, files);
        appliedManifest = manifest;
      }
      checkAfter = Date.now() + intervalMs;
    })();
    try {
      await pending;
    } finally {
      pending = undefined;
    }
  };
}
