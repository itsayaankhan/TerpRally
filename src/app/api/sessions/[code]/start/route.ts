import type { NextRequest } from "next/server";
import { handleSession } from "@/server/sessions";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/sessions/[code]/start">,
) {
  const { code } = await context.params;
  return handleSession(request, code, "start");
}
