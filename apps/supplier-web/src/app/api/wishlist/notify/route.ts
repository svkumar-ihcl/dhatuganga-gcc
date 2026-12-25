import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { resolveActiveSupplierId } from "@/lib/supplierService";
import { markWishlistBackInStockAndNotify } from "@/lib/wishlistService";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      wishlistIds?: string[];
      supplierId?: string;
    };

    const wishlistIds = Array.isArray(body.wishlistIds)
      ? body.wishlistIds.map(String).filter(Boolean)
      : [];

    if (wishlistIds.length === 0) {
      return NextResponse.json(
        { error: "wishlistIds array is required." },
        { status: 400 }
      );
    }

    const activeSupplierId = await resolveActiveSupplierId(
      auth.session,
      body.supplierId
    );

    const result = await markWishlistBackInStockAndNotify({
      wishlistIds,
      supplierId: activeSupplierId,
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to mark wishlist items back in stock.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
