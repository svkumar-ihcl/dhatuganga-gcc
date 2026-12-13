import { StoreSimulatorClient } from "@/components/StoreSimulatorClient";
import { getStoreDashboardData } from "@/lib/storeService";

export const dynamic = "force-dynamic";

export default async function BaqalaStorePage() {
  const initialData = await getStoreDashboardData();

  return <StoreSimulatorClient initialData={initialData} />;
}
