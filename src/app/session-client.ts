import type { ApiError } from "@/competition/contracts";

export async function requestData<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...options });
  const body = (await response.json()) as T | ApiError;
  if (!response.ok)
    throw new Error((body as ApiError).error ?? "The request failed.");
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
