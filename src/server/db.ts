import "server-only";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";
import { databaseUrl } from "./env";

interface Database {
  query<Row extends Record<string, unknown>>(
    statement: string,
    parameters?: readonly unknown[],
  ): Promise<Row[]>;
}

const state = globalThis as typeof globalThis & {
  rallyDatabase?: Promise<Database>;
};

async function migrate(db: PGlite) {
  await db.exec(`create table if not exists public.schema_migrations (
    filename text primary key,
    applied_at timestamptz not null default clock_timestamp()
  )`);
  const files = (await readdir(resolve("supabase/migrations")))
    .filter((name) => name.endsWith(".sql"))
    .sort();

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

    const sql = await readFile(
      resolve("supabase/migrations", filename),
      "utf8",
    );
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query(
        "insert into public.schema_migrations (filename) values ($1)",
        [filename],
      );
    });
  }
}

async function connect(): Promise<Database> {
  const url = databaseUrl();
  if (url) {
    const sql = postgres(url, { prepare: false, max: 3 });
    return {
      async query<Row extends Record<string, unknown>>(
        statement: string,
        parameters = [],
      ) {
        return [...(await sql.unsafe<Row[]>(statement, parameters as never[]))];
      },
    };
  }
  if (process.env.VERCEL)
    throw new Error("DATABASE_URL is required on Vercel.");

  const db = new PGlite(resolve(".terprally-db"));
  try {
    await migrate(db);
    await db.exec(await readFile(resolve("supabase/seed.sql"), "utf8"));
  } catch (error) {
    await db.close();
    throw error;
  }

  return {
    async query<Row extends Record<string, unknown>>(
      statement: string,
      parameters = [],
    ) {
      return (await db.query<Row>(statement, parameters as never[])).rows;
    },
  };
}

export async function database() {
  state.rallyDatabase ??= connect().catch((error) => {
    delete state.rallyDatabase;
    throw error;
  });
  return state.rallyDatabase;
}
