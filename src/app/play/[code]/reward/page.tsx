import { normalizeJoinCode } from "@/competition/codes";
import { RewardScreen } from "./reward-screen";

export default async function Page({
  params,
}: PageProps<"/play/[code]/reward">) {
  const { code } = await params;
  return <RewardScreen code={normalizeJoinCode(code)} />;
}
