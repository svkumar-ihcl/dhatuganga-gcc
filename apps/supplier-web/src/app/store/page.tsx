import { StoreSimulatorClient } from "@/components/StoreSimulatorClient";
import { getServerSession } from "@/lib/auth";
import { getStoreDashboardData } from "@/lib/storeService";

export const dynamic = "force-dynamic";

export default async function BaqalaStorePage() {
  const [initialData, sessionUser] = await Promise.all([
    getStoreDashboardData(),
    getServerSession(),
  ]);

  return (
    <StoreSimulatorClient
      initialData={initialData}
      sessionUser={sessionUser}
    />
  );
}
