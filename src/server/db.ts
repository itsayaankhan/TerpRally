import "server-only";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";
import { databaseUrl } from "./env";
import { localMigrations } from "./local-migrations";

interface Database {
  refreshSchema?: () => Promise<void>;
  query<Row extends Record<string, unknown>>(
    statement: string,
    parameters?: readonly unknown[],
  ): Promise<Row[]>;
}

const state = globalThis as typeof globalThis & {
  rallyDatabase?: Promise<Database>;
};

async function connect(): Promise<Database> {
  const url = databaseUrl();
  if (url) {
    const sql = postgres(url, {
      prepare: false,
      max: 5,
      idle_timeout: 20,
      connect_timeout: 15,
    });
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
  const refreshSchema = localMigrations(db, resolve("supabase/migrations"));
  try {
    await refreshSchema();
    await db.exec(await readFile(resolve("supabase/seed.sql"), "utf8"));
  } catch (error) {
    await db.close();
    throw error;
  }

  return {
    ...(process.env.NODE_ENV === "development" ? { refreshSchema } : {}),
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
  const db = await state.rallyDatabase;
  await db.refreshSchema?.();
  return db;
}
