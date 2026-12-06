import "server-only";

export function databaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) return undefined;

  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }
  return value;
}

export function operatorToken() {
  const value = process.env.DEMO_OPERATOR_TOKEN;
  if (value && !/^[a-zA-Z0-9_-]{32,}$/.test(value)) {
    throw new Error(
      "DEMO_OPERATOR_TOKEN must have at least 32 URL-safe characters.",
    );
  }
  return value;
}
