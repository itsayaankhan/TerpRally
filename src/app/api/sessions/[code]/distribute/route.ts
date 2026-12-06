import type { NextRequest } from "next/server";
import { takesAction } from "@/server/sessions";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/sessions/[code]/distribute">,
) {
  return takesAction(request, (await context.params).code, "distribute");
}
