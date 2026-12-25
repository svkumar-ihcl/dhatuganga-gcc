import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  NotifyChannel,
  WishlistStatus,
  createWishlistItem,
  listStoreWishlist,
  updateWishlistStatus,
} from "@/lib/wishlistService";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const requestedStoreId = searchParams.get("storeId");
    const effectiveStoreId =
      auth.session.role === "store_owner"
        ? auth.session.storeId
        : requestedStoreId ?? auth.session.storeId;

    if (!effectiveStoreId) {
      return NextResponse.json(
        { error: "storeId is required." },
        { status: 400 }
      );
    }

    const result = await listStoreWishlist(effectiveStoreId);
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load wishlist.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      requestedItemName?: string;
      requestedQty?: number;
      unit?: string;
      skuId?: string | null;
      supplierId?: string | null;
      notes?: string | null;
      notifyChannel?: NotifyChannel;
    };

    const effectiveStoreId =
      auth.session.role === "store_owner"
        ? auth.session.storeId
        : body.storeId ?? auth.session.storeId;

    if (!effectiveStoreId) {
      return NextResponse.json(
        { error: "storeId is required." },
        { status: 400 }
      );
    }

    const item = await createWishlistItem({
      storeId: effectiveStoreId,
      requestedItemName: String(body.requestedItemName ?? ""),
      requestedQty: Number(body.requestedQty ?? 0),
      unit: body.unit,
      skuId: body.skuId,
      supplierId: body.supplierId,
      notes: body.notes,
      notifyChannel: body.notifyChannel,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to add wishlist item.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      id?: string;
      status?: WishlistStatus;
    };

    if (!body.id || !body.status) {
      return NextResponse.json(
        { error: "id and status are required." },
        { status: 400 }
      );
    }

    const item = await updateWishlistStatus({
      id: body.id,
      status: body.status,
      scopedStoreId:
        auth.session.role === "store_owner" ? auth.session.storeId : null,
    });

    return NextResponse.json({ item });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update wishlist item.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
