import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { resolveActiveSupplierId } from "@/lib/supplierService";
import { detectAndFlagBackInStockWishlists } from "@/lib/wishlistService";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      warehouseStockQty?: number;
      supplierId?: string;
    };
    const nextQty = Math.round(Number(body.warehouseStockQty));

    if (!Number.isFinite(nextQty) || nextQty < 0) {
      return NextResponse.json(
        { error: "warehouseStockQty must be a non-negative number." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 500 }
      );
    }

    const activeSupplierId = await resolveActiveSupplierId(
      auth.session,
      body.supplierId
    );

    const { data: updatedSku, error } = await supabase
      .from("skus")
      .update({ warehouse_stock_qty: nextQty })
      .eq("id", context.params.id)
      .eq("supplier_id", activeSupplierId)
      .select("id, supplier_id, warehouse_stock_qty")
      .maybeSingle();

    if (error) throw error;
    if (!updatedSku) {
      return NextResponse.json(
        { error: "SKU not found for this supplier." },
        { status: 404 }
      );
    }

    const flaggedWishlistsCount = await detectAndFlagBackInStockWishlists({
      skuId: String(updatedSku.id),
      newStockQty: Number(updatedSku.warehouse_stock_qty),
      supplierId: activeSupplierId,
    });

    return NextResponse.json({
      sku: updatedSku,
      flaggedWishlistsCount,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update SKU stock.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
