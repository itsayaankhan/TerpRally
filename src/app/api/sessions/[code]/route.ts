import type { NextRequest } from "next/server";
import { handleSession } from "@/server/sessions";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/sessions/[code]">,
) {
  const { code } = await context.params;
  return handleSession(request, code, "read");
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext<"/api/sessions/[code]">,
) {
  const { code } = await context.params;
  return handleSession(request, code, "cancel");
}
