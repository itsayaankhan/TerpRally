import "server-only";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";
import { databaseUrl } from "./env";

interface Database {
  query<Row extends Record<string, unknown>>(
    statement: string,
    parameters?: string[],
  ): Promise<Row[]>;
}

const state = globalThis as typeof globalThis & {
  rallyDatabase?: Promise<Database>;
};

async function connect(): Promise<Database> {
  const url = databaseUrl();
  if (url) {
    const sql = postgres(url, { prepare: false, max: 3 });
    return {
      async query<Row extends Record<string, unknown>>(
        statement: string,
        parameters = [],
      ) {
        return [...(await sql.unsafe<Row[]>(statement, parameters))];
      },
    };
  }
  if (process.env.VERCEL)
    throw new Error("DATABASE_URL is required on Vercel.");

  const db = new PGlite(resolve(".terprally-db"));
  try {
    const migration = await readFile(
      resolve("supabase/migrations/202612050001_lobby.sql"),
      "utf8",
    );
    const seed = await readFile(resolve("supabase/seed.sql"), "utf8");
    await db.transaction(async (transaction) => {
      const installed = await transaction.query<{ events: string | null }>(
        "select to_regclass('rally.events') as events",
      );
      if (!installed.rows[0]?.events) await transaction.exec(migration);
      await transaction.exec(seed);
    });
  } catch (error) {
    await db.close();
    throw error;
  }

  return {
    async query<Row extends Record<string, unknown>>(
      statement: string,
      parameters = [],
    ) {
      return (await db.query<Row>(statement, parameters)).rows;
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
