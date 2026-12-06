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
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...options });
  const body = (await response.json().catch(() => null)) as T | ApiError | null;
  if (!response.ok)
    throw new RequestError(
      (body as ApiError | null)?.error ?? "The request failed.",
      response.status,
    );
  if (body === null)
    throw new RequestError("The response was incomplete.", 502);
  return body as T;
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
