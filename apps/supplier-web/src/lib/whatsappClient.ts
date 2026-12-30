import { formatAed } from "./pricing";

export type WhatsAppShareType = "price_list" | "active_offers" | "order_receipt";

export function buildWhatsAppDeepLink(
  phoneE164: string,
  messageText: string
): string {
  const digits = phoneE164.replace(/[^0-9]/g, "") || "971500000000";
  return `https://wa.me/${digits}?text=${encodeURIComponent(messageText)}`;
}

export function formatWhatsAppMessage(params: {
  type: WhatsAppShareType;
  storeName: string;
  items?: Array<{
    nameEn: string;
    unitLabel: string;
    unitPriceAed: number;
    currentStockQty?: number;
  }>;
  offers?: Array<{
    skuName: string;
    unitLabel: string;
    unitPriceAed: number;
    targetPromoQty: number;
    discountPct: number;
    supplierName?: string;
  }>;
  order?: {
    storeOrderNumber: number;
    subtotalAed: number;
    discountAed: number;
    vatAed: number;
    totalAed: number;
    items: Array<{
      qty: number;
      unitLabel: string;
      skuName: string;
      lineTotalAed: number;
    }>;
  };
}): string {
  const { type, storeName } = params;

  if (type === "order_receipt" && params.order) {
    const o = params.order;
    const itemLines = o.items.map(
      (it) =>
        `- ${it.qty} ${it.unitLabel} ${it.skuName}: ${formatAed(it.lineTotalAed)}`
    );
    return [
      `*Dhatuganga Order Receipt #${o.storeOrderNumber}*`,
      `Store: ${storeName}`,
      ...itemLines,
      `Subtotal: ${formatAed(o.subtotalAed)}`,
      `Slab Discount Saved: -${formatAed(o.discountAed)}`,
      `5% UAE VAT: ${formatAed(o.vatAed)}`,
      `*Grand Total: ${formatAed(o.totalAed)}*`,
    ].join("\n");
  }

  if (type === "active_offers") {
    const offers = (params.offers ?? []).slice(0, 10);
    if (offers.length === 0) {
      return `*Dhatuganga Active Offers — ${storeName}*\nNo active slab offers right now.`;
    }
    const lines = offers.map(
      (o, idx) =>
        `${idx + 1}. ${o.skuName} — ${formatAed(o.unitPriceAed)}/${o.unitLabel} | Buy ${o.targetPromoQty} ${o.unitLabel} for ${o.discountPct}% OFF`
    );
    return [
      `*Dhatuganga Active Offers — ${storeName}*`,
      ...lines,
      `Prices in AED (5% UAE VAT applies on net subtotal).`,
    ].join("\n");
  }

  const items = (params.items ?? []).slice(0, 15);
  const lines = items.map(
    (it, idx) =>
      `${idx + 1}. ${it.nameEn} — ${formatAed(it.unitPriceAed)}/${it.unitLabel}`
  );
  return [
    `*Dhatuganga Price List — ${storeName}*`,
    ...lines,
    `Prices in AED (5% UAE VAT applies on taxable subtotal). Reply with SKU & qty to order.`,
  ].join("\n");
}
