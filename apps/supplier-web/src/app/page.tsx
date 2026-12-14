import { HomeGatewayClient } from "@/components/HomeGatewayClient";
import { getServerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const sessionUser = await getServerSession();
  return <HomeGatewayClient sessionUser={sessionUser} />;
}
