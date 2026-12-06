import "server-only";

export class SessionStateError extends Error {
  constructor(
    readonly sessionId: string,
    readonly phase: string,
    readonly step: string,
    cause: unknown,
  ) {
    super(step, { cause });
  }
}

export function sqlState(error: unknown) {
  return error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9]{5}$/.test(error.code)
    ? error.code
    : undefined;
}
