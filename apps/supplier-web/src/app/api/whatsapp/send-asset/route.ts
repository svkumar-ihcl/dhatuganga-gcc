import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { resolveAdminStoreId } from "@/lib/adminPortalService";
import { getStoreDashboardData } from "@/lib/storeService";
import {
  type WhatsAppAssetType,
  buildWhatsAppAssetMessage,
  sendWhatsAppAsset,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      assetType?: string;
      phoneE164?: string;
    };

    const assetType: WhatsAppAssetType =
      body.assetType === "active_offers"
        ? "active_offers"
        : body.assetType === "order_receipt"
          ? "order_receipt"
          : "price_list";

    const storeId = await resolveAdminStoreId(auth.session, body.storeId);
    if (!storeId) {
      return NextResponse.json(
        { error: "No store assigned to this account." },
        { status: 400 }
      );
    }

    const storeData = await getStoreDashboardData(storeId);
    const messageText = buildWhatsAppAssetMessage({ storeData, assetType });
    const phoneE164 =
      body.phoneE164?.trim() || storeData.selectedStore.phoneE164;

    const result = await sendWhatsAppAsset({
      storeId: storeData.selectedStore.id,
      phoneE164,
      assetType,
      messageText,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to send WhatsApp asset.",
      },
      { status: 500 }
    );
  }
}
