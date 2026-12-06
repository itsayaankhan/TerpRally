import LobbyScreen from "@/app/lobby-screen";
import { normalizeJoinCode } from "@/competition/codes";

export default async function Page({ params }: PageProps<"/board/[code]">) {
  const { code } = await params;
  const normalized = normalizeJoinCode(code);
  return <LobbyScreen key={normalized} code={normalized} board />;
}
