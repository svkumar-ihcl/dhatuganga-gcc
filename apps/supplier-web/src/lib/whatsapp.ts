import { formatAed } from "./pricing";
import type { StoreDashboardData } from "./storeService";
import { getSupabaseAdminClient } from "./supabaseAdmin";

export type WhatsAppAssetType =
  | "price_list"
  | "active_offers"
  | "order_receipt";

export interface WhatsAppSendResult {
  ok: boolean;
  mode: "cloud_api" | "mock_log";
  status: string;
  providerMessageId: string;
  phoneE164: string;
  assetType: WhatsAppAssetType;
  preview: string;
}

export function buildWhatsAppAssetMessage(params: {
  storeData: StoreDashboardData;
  assetType: WhatsAppAssetType;
}): string {
  const { storeData, assetType } = params;
  const storeName = storeData.selectedStore.name;

  if (assetType === "active_offers") {
    const topOffers = storeData.promotions.slice(0, 8);
    if (topOffers.length === 0) {
      return `Dhatuganga Active Offers for ${storeName}:\nNo active slab promotions right now. Reply anytime for replenishment.`;
    }
    const lines = topOffers.map(
      (p, idx) =>
        `${idx + 1}. ${p.skuName} — ${formatAed(p.unitPriceAed)}/${p.unitLabel} | Buy ${p.targetPromoQty} ${p.unitLabel} for ${p.discountPct}% OFF (${p.supplierName})`
    );
    return [
      `*Dhatuganga Active Offers — ${storeName}*`,
      ...lines,
      `Note: All prices in AED. 5% UAE VAT applies on net discounted subtotal.`,
    ].join("\n");
  }

  if (assetType === "order_receipt") {
    const latest = storeData.recentOrders[0];
    if (!latest) {
      return `Dhatuganga Receipt — ${storeName}:\nNo recent confirmed orders found yet.`;
    }
    const itemLines = latest.items.map(
      (it) =>
        `- ${it.qty} ${it.unitLabel} ${it.skuName}: ${formatAed(it.lineTotalAed)}`
    );
    return [
      `*Dhatuganga Order Receipt #${latest.storeOrderNumber}*`,
      `Store: ${storeName}`,
      ...itemLines,
      `Subtotal: ${formatAed(latest.subtotalAed)} | Discount: -${formatAed(latest.discountAed)}`,
      `5% UAE VAT: ${formatAed(latest.vatAed)}`,
      `*Grand Total: ${formatAed(latest.totalAed)}*`,
    ].join("\n");
  }

  // Default: "price_list"
  const promoBySku = new Map(
    storeData.promotions.map((p) => [p.skuId, p])
  );
  const catalog = (
    storeData.catalogSkus.length > 0
      ? storeData.catalogSkus
      : storeData.inventory.map((i) => ({
          skuId: i.skuId,
          nameEn: i.nameEn,
          unitLabel: i.unitLabel,
          unitPriceAed: i.unitPriceAed,
        }))
  ).slice(0, 12);

  const lines = catalog.map((item, idx) => {
    const promo = promoBySku.get(item.skuId);
    const slabNote = promo
      ? ` | Offer: ${promo.discountPct}% off at ${promo.targetPromoQty} ${item.unitLabel}`
      : "";
    return `${idx + 1}. ${item.nameEn} — ${formatAed(item.unitPriceAed)}/${item.unitLabel}${slabNote}`;
  });

  return [
    `*Dhatuganga Price List — ${storeName}*`,
    ...lines,
    `Note: Prices in AED (5% UAE VAT applies on taxable subtotal). Reply with SKU & qty to order.`,
  ].join("\n");
}

export async function sendWhatsAppAsset(params: {
  storeId: string | null;
  supplierId?: string | null;
  phoneE164: string;
  assetType: WhatsAppAssetType;
  messageText: string;
}): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const cleanPhone = params.phoneE164.trim() || "+971500000000";

  let mode: "cloud_api" | "mock_log" = "mock_log";
  let status = "mock_logged";
  let providerMessageId = `mock_wa_${Date.now()}`;

  if (token && phoneNumberId) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          phoneNumberId
        )}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: cleanPhone.replace(/[^0-9]/g, ""),
            type: "text",
            text: { body: params.messageText },
          }),
        }
      );

      if (res.ok) {
        const json = (await res.json()) as {
          messages?: Array<{ id?: string }>;
        };
        mode = "cloud_api";
        status = "sent";
        providerMessageId = json.messages?.[0]?.id ?? `wa_${Date.now()}`;
      } else {
        const errBody = await res.text().catch(() => "");
        console.warn("[whatsapp] Cloud API failed, logging fallback:", {
          status: res.status,
          body: errBody.slice(0, 200),
        });
        status = `cloud_error_${res.status}`;
      }
    } catch (err) {
      console.warn("[whatsapp] Cloud API exception, logging fallback:", err);
      status = "cloud_exception";
    }
  } else {
    console.log("[whatsapp] Mock send logged:", {
      to: cleanPhone,
      assetType: params.assetType,
      preview: params.messageText.slice(0, 120),
    });
  }

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { error } = await supabase.from("whatsapp_logs").insert({
      store_id: params.storeId,
      supplier_id: params.supplierId ?? null,
      phone_e164: cleanPhone,
      asset_type: params.assetType,
      status,
      provider_message_id: providerMessageId,
      payload_preview: params.messageText.slice(0, 600),
    });
    if (error) {
      console.warn("[whatsapp] Could not insert whatsapp_logs:", error.message);
    }
  }

  return {
    ok: true,
    mode,
    status,
    providerMessageId,
    phoneE164: cleanPhone,
    assetType: params.assetType,
    preview: params.messageText,
  };
}
