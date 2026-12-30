import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  escapeCsvCell,
  listAdminInventory,
  listAdminOffers,
  resolveAdminStoreId,
} from "@/lib/adminPortalService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const type =
      request.nextUrl.searchParams.get("type") === "offers"
        ? "offers"
        : "inventory";
    const requestedStoreId = request.nextUrl.searchParams.get("storeId");

    if (type === "offers") {
      const offers = await listAdminOffers();
      const headers = [
        "id",
        "sku_id",
        "sku_name",
        "supplier_id",
        "supplier_name",
        "promo_type",
        "trigger_min_qty",
        "target_promo_qty",
        "discount_pct",
        "budget_remaining_aed",
        "pitch_hint_en",
        "active",
        "expires_at",
      ];
      const lines = [
        headers.join(","),
        ...offers.map((o) =>
          [
            o.id,
            o.skuId,
            o.skuName,
            o.supplierId,
            o.supplierName,
            o.promoType,
            o.triggerMinQty,
            o.targetPromoQty,
            o.discountPct,
            o.budgetRemainingAed,
            o.pitchHintEn,
            o.active,
            o.expiresAt ?? "",
          ]
            .map(escapeCsvCell)
            .join(",")
        ),
      ];

      return new NextResponse(lines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="dhatuganga-offers.csv"',
          "Cache-Control": "no-store",
        },
      });
    }

    const storeId = await resolveAdminStoreId(auth.session, requestedStoreId);
    if (!storeId) {
      return NextResponse.json(
        { error: "No store assigned to this account." },
        { status: 400 }
      );
    }

    const { items } = await listAdminInventory(storeId);
    const headers = [
      "id",
      "sku_id",
      "barcode",
      "name_en",
      "brand",
      "category",
      "unit_label",
      "unit_price_aed",
      "current_stock_qty",
      "avg_daily_sales_qty",
    ];
    const lines = [
      headers.join(","),
      ...items.map((item) =>
        [
          item.id,
          item.skuId,
          item.barcode,
          item.nameEn,
          item.brand,
          item.category,
          item.unitLabel,
          item.unitPriceAed,
          item.currentStockQty,
          item.avgDailySalesQty,
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    return new NextResponse(lines.join("\r\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="dhatuganga-inventory.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to export CSV.",
      },
      { status: 500 }
    );
  }
}
