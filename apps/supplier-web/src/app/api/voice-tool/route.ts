import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  type CreateOrderItemRequest,
  type StoreOrderView,
  type SupportedVoiceLanguage,
  getStoreDashboardData,
} from "@/lib/storeService";
import { type StoreWishlistItem } from "@/lib/wishlistService";
import {
  buildCurrentCartSnapshot,
  executeSimTool,
} from "@/lib/voiceSimEngine";

export const dynamic = "force-dynamic";

interface IncomingToolCall {
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      language?: SupportedVoiceLanguage;
      cart?: CreateOrderItemRequest[];
      toolCalls?: IncomingToolCall[];
    };

    const storeId = String(body.storeId ?? "").trim();
    if (!storeId) {
      return NextResponse.json(
        { error: "storeId is required." },
        { status: 400 }
      );
    }

    const language: SupportedVoiceLanguage =
      body.language === "ar" ||
      body.language === "hi" ||
      body.language === "ml" ||
      body.language === "en"
        ? body.language
        : "hi";

    const storeData = await getStoreDashboardData(storeId);
    const workingCart: CreateOrderItemRequest[] = Array.isArray(body.cart)
      ? body.cart.map((c) => ({
          skuId: String(c.skuId ?? ""),
          qty: Number(c.qty ?? 0),
          promotionId: c.promotionId ? String(c.promotionId) : null,
        }))
      : [];

    let createdOrder: StoreOrderView | null = null;
    let createdWishlistItem: StoreWishlistItem | null = null;
    let cartConfirmed = false;
    let cartUpdated = false;

    const toolCalls = Array.isArray(body.toolCalls) ? body.toolCalls : [];
    const functionResponses: Array<{
      id?: string;
      name: string;
      response: { output: Record<string, unknown> };
    }> = [];

    for (const call of toolCalls) {
      const fnName = String(call.name ?? "");
      const fnArgs = call.args ?? {};
      const result = await executeSimTool({
        name: fnName,
        args: fnArgs,
        storeData,
        workingCart,
        onCartUpdated: () => {
          cartUpdated = true;
        },
        onOrderCreated: (order, confirmedFromCart) => {
          createdOrder = order;
          cartConfirmed = confirmedFromCart;
        },
        onWishlistCreated: (item) => {
          createdWishlistItem = item;
        },
      });

      functionResponses.push({
        ...(call.id ? { id: call.id } : {}),
        name: fnName,
        response: { output: result },
      });
    }

    const updatedCartSnapshot =
      cartUpdated && !createdOrder
        ? buildCurrentCartSnapshot(storeData, workingCart)
        : null;

    const updatedCart = updatedCartSnapshot
      ? updatedCartSnapshot.lines.map((line) => ({
          skuId: line.skuId,
          skuName: line.skuName,
          unitLabel: line.unitLabel,
          qty: line.qty,
          unitPriceAed: line.unitPriceAed,
          discountPct: line.discountPct,
          promotionId: line.promotionId,
          platformCommissionPct: line.promotionId ? 2.5 : 0,
        }))
      : null;

    return NextResponse.json({
      functionResponses,
      updatedCart,
      createdOrder,
      createdWishlistItem,
      cartConfirmed,
    });
  } catch (err) {
    console.error("[voice-tool] Error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Tool execution failed.",
      },
      { status: 500 }
    );
  }
}
