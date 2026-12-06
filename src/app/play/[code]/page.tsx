import LobbyScreen from "@/app/lobby-screen";
import { normalizeJoinCode } from "@/competition/codes";

export default async function Page({ params }: PageProps<"/play/[code]">) {
  const { code } = await params;
  const normalized = normalizeJoinCode(code);
  return <LobbyScreen key={normalized} code={normalized} />;
}
