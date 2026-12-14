import { SupplierPortalClient } from "@/components/SupplierPortalClient";
import { getServerSession } from "@/lib/auth";
import { listVolumePromotions } from "@/lib/promotionsStore";

export const dynamic = "force-dynamic";

export default async function SupplierPortalPage() {
  const [{ promotions, skus, storageMode, storageError }, sessionUser] =
    await Promise.all([listVolumePromotions(), getServerSession()]);

  return (
    <SupplierPortalClient
      initialPromotions={promotions}
      skus={skus}
      initialStorageMode={storageMode}
      initialStorageError={storageError}
      sessionUser={sessionUser}
    />
  );
}
