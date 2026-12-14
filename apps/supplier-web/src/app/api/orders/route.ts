import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  CreateOrderItemRequest,
  createConfirmedStoreOrder,
} from "@/lib/storeService";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      sourceChannel?: "APP" | "VOICE_AGENT" | "WHATSAPP";
      items?: CreateOrderItemRequest[];
    };

    const storeId = String(body.storeId ?? "").trim();
    if (!storeId) {
      return NextResponse.json(
        { error: "storeId is required." },
        { status: 400 }
      );
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "At least one cart item is required." },
        { status: 400 }
      );
    }

    const sourceChannel =
      body.sourceChannel === "VOICE_AGENT" || body.sourceChannel === "WHATSAPP"
        ? body.sourceChannel
        : "APP";

    const result = await createConfirmedStoreOrder({
      storeId,
      sourceChannel,
      items: body.items,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null
        ? JSON.stringify(err)
        : "Failed to confirm order.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
