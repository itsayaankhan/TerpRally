import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { operatorToken } from "./env";

const cookie = "terprally_operator";
const lifetime = 8 * 60 * 60;

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function equal(left: string, right: string) {
  return timingSafeEqual(Buffer.from(digest(left)), Buffer.from(digest(right)));
}

function sign(token: string, value: string) {
  return createHmac("sha256", token)
    .update("terprally-presenter:" + value)
    .digest("hex");
}

function bearer(request: NextRequest, token: string) {
  return equal(request.headers.get("authorization") ?? "", `Bearer ${token}`);
}

export function authorized(request: NextRequest) {
  const token = operatorToken();
  if (!token) return false;
  if (bearer(request, token)) return true;
  // A cross-origin site cannot send this header without an approved preflight.
  if (request.headers.get("x-terprally-presenter") !== "1") return false;
  const value = request.cookies.get(cookie)?.value ?? "";
  const [expires, nonce, signature] = value.split(".");
  return (
    /^\d{10}$/.test(expires) &&
    Number(expires) > Math.floor(Date.now() / 1000) &&
    /^[a-f0-9]{32}$/.test(nonce) &&
    typeof signature === "string" &&
    equal(signature, sign(token, `${expires}.${nonce}`))
  );
}

export function presenterSession(request: NextRequest) {
  const token = operatorToken();
  const loggedIn =
    request.method === "POST"
      ? Boolean(token && bearer(request, token))
      : authorized(request);
  const response = NextResponse.json(
    loggedIn
      ? { authorized: true }
      : { error: "Operator authorization required." },
    { status: loggedIn ? 200 : 401, headers: { "Cache-Control": "no-store" } },
  );
  if (loggedIn && token && request.method === "POST") {
    const payload = `${Math.floor(Date.now() / 1000) + lifetime}.${randomBytes(16).toString("hex")}`;
    response.cookies.set(cookie, `${payload}.${sign(token, payload)}`, {
      httpOnly: true,
      sameSite: "strict",
      secure:
        request.nextUrl.protocol === "https:" || Boolean(process.env.VERCEL),
      path: "/api",
      maxAge: lifetime,
    });
  }
  return response;
}
