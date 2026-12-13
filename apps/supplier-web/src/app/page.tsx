import { SupplierPortalClient } from "@/components/SupplierPortalClient";
import { listVolumePromotions } from "@/lib/promotionsStore";

export const dynamic = "force-dynamic";

export default async function SupplierPortalPage() {
  const { promotions, skus, storageMode, storageError } =
    await listVolumePromotions();

  return (
    <SupplierPortalClient
      initialPromotions={promotions}
      skus={skus}
      initialStorageMode={storageMode}
      initialStorageError={storageError}
    />
  );
}
