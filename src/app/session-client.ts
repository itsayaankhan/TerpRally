import type { ApiError } from "@/competition/contracts";

export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function requestData<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { signal, timeoutMs = 15000, ...init } = options;
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  const abortTimeout = () => {
    timedOut = true;
    controller.abort();
  };
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abortTimeout, timeoutMs);
  try {
    const response = await fetch(path, {
      cache: "no-store",
      ...init,
      signal: controller.signal,
    });
    const body = (await response.json().catch(() => null)) as
      T | ApiError | null;
    if (!response.ok)
      throw new RequestError(
        (body as ApiError | null)?.error ?? "The request failed.",
        response.status,
      );
    if (body === null)
      throw new RequestError("The response was incomplete.", 502);
    return body as T;
  } catch (error) {
    if (timedOut) {
      throw new RequestError(
        "Server took too long to respond. Please try again.",
        504,
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

export function post(body: object, token?: string): RequestInit {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  };
}
