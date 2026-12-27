import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { PROMO_TYPES } from "@/lib/catalog";
import {
  calculateCartTotals,
  calculateLinePricing,
  calculateTierPromotionImpact,
  formatAed,
} from "@/lib/pricing";
import {
  CreateOrderItemRequest,
  StoreDashboardData,
  StoreOrderView,
  SupportedVoiceLanguage,
  createConfirmedStoreOrder,
  getStoreDashboardData,
} from "@/lib/storeService";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { sanitizeForSpeech } from "@/lib/speechSanitizer";
import { synthesizeNeuralSpeech, type VoiceGender } from "@/lib/ttsEngine";
import { evaluateTdraCompliance } from "@/lib/tdra";
import {
  type NotifyChannel,
  type StoreWishlistItem,
  createWishlistItem,
} from "@/lib/wishlistService";

export const dynamic = "force-dynamic";

interface ChatTurnInput {
  role: "user" | "assistant";
  text: string;
}

interface ToolTraceEntry {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

const CODE_SWITCH_GUIDANCE: Record<SupportedVoiceLanguage, string> = {
  hi: "Hinglish (warm spoken Hindi mixed naturally with English trade terms like cart, discount, VAT, carton, stock, order number)",
  ml: "Manglish (warm spoken Malayalam mixed naturally with English trade terms like cart, discount, VAT, carton, stock, order number)",
  ar: "Gulf Arabic mixed naturally with English trade terms (cart, discount, VAT, carton, stock, order number)",
  en: "Indian and GCC conversational English with warm baqala trade phrasing",
};

function detectCustomerCodeSwitchLanguage(
  history: ChatTurnInput[],
  fallbackLang: SupportedVoiceLanguage
): SupportedVoiceLanguage {
  const lastUserTurn = [...history].reverse().find((m) => m.role === "user");
  const text = lastUserTurn?.text?.trim() ?? "";
  if (!text) return fallbackLang;

  if (/[\u0600-\u06FF]/.test(text)) return "ar";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  if (/[\u0900-\u097F]/.test(text)) return "hi";

  const lower = text.toLowerCase();
  if (
    /\b(bhai|haan|ha|karo|kitna|chawal|paani|chahiye|jodo|dono|batao|theek|nahi|kya|aur|lena|dena|sab|bhi)\b/.test(
      lower
    )
  ) {
    return "hi";
  }
  if (/\b(cheta|entha|venam|mathi|cheyyu|aanu|illa|pinne|koodi)\b/.test(lower)) {
    return "ml";
  }
  if (/\b(marhaba|salam|shukran|naaam|kam|hatha|khalas)\b/.test(lower)) {
    return "ar";
  }
  if (/^[a-z0-9\s.,?!'"-]+$/i.test(text) && text.split(/\s+/).length >= 2) {
    return "en";
  }

  return fallbackLang;
}

const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "search_catalog",
        description:
          "Queries the live Supabase `skus` table (with store stock and active promotions) by keyword, brand, or category. ALWAYS call this BEFORE mentioning any product name, brand, or stock availability.",
        parameters: {
          type: "OBJECT",
          properties: {
            query: {
              type: "STRING",
              description:
                "Search keyword (e.g., 'water', 'rice', 'sugar', 'oil', 'tea', 'karak') or empty string for all SKUs.",
            },
          },
          required: ["query"],
        },
      },
      {
        name: "check_low_stock",
        description:
          "Fetches live Supabase store inventory items with < 4 days of stock remaining, recommended order quantities, and active supplier volume-tier and new-brand cross-sell promos.",
        parameters: {
          type: "OBJECT",
          properties: {
            storeId: {
              type: "STRING",
              description: "UUID of the selected baqala store.",
            },
          },
          required: ["storeId"],
        },
      },
      {
        name: "calculate_supplier_volume_upsell",
        description:
          "Deterministically computes AED gross subtotal, supplier discount, net subtotal, 5% UAE VAT, and grand total for a requested SKU quantity and any matching supplier volume-tier upsell or new-brand cross-sell.",
        parameters: {
          type: "OBJECT",
          properties: {
            skuIdOrName: {
              type: "STRING",
              description:
                "SKU UUID, skuCode (e.g., SUGAR-1KG), or SKU name (e.g., Fine White Sugar 1kg).",
            },
            requestedQty: {
              type: "INTEGER",
              description: "Requested baseline order quantity.",
            },
          },
          required: ["skuIdOrName", "requestedQty"],
        },
      },
      {
        name: "add_items_to_cart",
        description:
          "Adds or updates one or multiple SKUs in the store owner's Order Cart in a single turn (for example when the user says 'add both' or 'add sugar and oil'). Returns updated deterministic AED + 5% UAE VAT cart totals.",
        parameters: {
          type: "OBJECT",
          properties: {
            items: {
              type: "ARRAY",
              description: "One or more SKUs to add to the Order Cart.",
              items: {
                type: "OBJECT",
                properties: {
                  skuIdOrName: {
                    type: "STRING",
                    description:
                      "SKU UUID, skuCode, or product name from search_catalog or check_low_stock.",
                  },
                  qty: {
                    type: "INTEGER",
                    description:
                      "Quantity to add (defaults to recommended/promo qty if omitted).",
                  },
                  usePromoTier: {
                    type: "BOOLEAN",
                    description:
                      "Set true when stepping up to an active supplier volume-tier or cross-sell promo qty.",
                  },
                },
                required: ["skuIdOrName"],
              },
            },
          },
          required: ["items"],
        },
      },
      {
        name: "confirm_replenishment_order",
        description:
          "Writes a confirmed baqala replenishment order into Supabase PostgreSQL `orders` and `order_items` tables after the store owner agrees to place the order.",
        parameters: {
          type: "OBJECT",
          properties: {
            items: {
              type: "ARRAY",
              description: "Line items to confirm in the order.",
              items: {
                type: "OBJECT",
                properties: {
                  skuId: {
                    type: "STRING",
                    description: "Authoritative SKU UUID from check_low_stock.",
                  },
                  qty: {
                    type: "INTEGER",
                    description: "Confirmed integer quantity.",
                  },
                  promotionId: {
                    type: "STRING",
                    description:
                      "Optional supplier_promotions UUID if promo tier applies.",
                  },
                },
                required: ["skuId", "qty"],
              },
            },
          },
          required: ["items"],
        },
      },
      {
        name: "confirm_current_cart",
        description:
          "Confirms and persists the store owner's exact current Order Cart (already added in the UI) into Supabase PostgreSQL `orders` and `order_items`. Use this whenever the user says 'confirm order' or asks to submit their current cart.",
        parameters: {
          type: "OBJECT",
          properties: {
            note: {
              type: "STRING",
              description: "Optional confirmation note.",
            },
          },
        },
      },
      {
        name: "add_to_wishlist",
        description:
          "Saves an out-of-stock, unmatched, or short-stock item request to the store's Wishlist so the system can call back or notify on WhatsApp when back in stock. ONLY call this AFTER the store owner explicitly confirms they want to save it to their Wishlist.",
        parameters: {
          type: "OBJECT",
          properties: {
            itemName: {
              type: "STRING",
              description: "Requested product name.",
            },
            requestedQty: {
              type: "NUMBER",
              description: "Requested quantity.",
            },
            unit: {
              type: "STRING",
              description: "Unit label (e.g., kg, box, carton, case, units).",
            },
            skuId: {
              type: "STRING",
              description: "Optional matching SKU UUID if known.",
            },
            supplierId: {
              type: "STRING",
              description: "Optional matching Supplier UUID if known.",
            },
            notifyChannel: {
              type: "STRING",
              description:
                "Notification preference: 'call', 'whatsapp', or 'both'.",
            },
          },
          required: ["itemName", "requestedQty", "unit", "notifyChannel"],
        },
      },
    ],
  },
];

function buildCurrentCartSnapshot(
  storeData: StoreDashboardData,
  cartItems: CreateOrderItemRequest[]
) {
  if (!cartItems || cartItems.length === 0) {
    return null;
  }

  const lines = cartItems
    .map((ci) => {
      const sku =
        storeData.catalogSkus.find((item) => item.skuId === ci.skuId) ??
        storeData.inventory.find((item) => item.skuId === ci.skuId);
      if (!sku || ci.qty <= 0) return null;
      const matchingPromos = storeData.promotions
        .filter((p) => p.skuId === sku.skuId)
        .sort((a, b) => b.discountPct - a.discountPct);
      const explicitPromo = ci.promotionId
        ? matchingPromos.find((p) => p.id === ci.promotionId)
        : undefined;
      const qualifyingPromo =
        explicitPromo && ci.qty >= explicitPromo.targetPromoQty
          ? explicitPromo
          : matchingPromos.find((p) => ci.qty >= p.targetPromoQty);

      return {
        skuId: sku.skuId,
        skuName: sku.nameEn,
        unitLabel: sku.unitLabel,
        qty: Math.round(ci.qty),
        unitPriceAed: sku.unitPriceAed,
        discountPct: qualifyingPromo ? qualifyingPromo.discountPct : 0,
        promotionId: qualifyingPromo ? qualifyingPromo.id : null,
        platformCommissionPct: qualifyingPromo
          ? qualifyingPromo.platformCommissionPct
          : 0,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (lines.length === 0) return null;
  return calculateCartTotals(lines);
}

function getUpcomingGccEvents(): Array<{
  event: string;
  window: string;
  demand_angle: string;
}> {
  const nowDubai = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Dubai" })
  );
  const month = nowDubai.getMonth() + 1; // 1-12

  if (month === 12 || month === 1) {
    return [
      {
        event: "Dubai Shopping Festival & New Year Weekends",
        window: "Next 30 days",
        demand_angle: "Higher footfall for cold drinks, snacks, tea, and cooking staples",
      },
      {
        event: "UAE Winter Outdoor Season",
        window: "Current season",
        demand_angle: "Strong evening demand for karak tea, biscuits, and sugar",
      },
    ];
  }

  if (month >= 2 && month <= 4) {
    return [
      {
        event: "Ramadan & Eid Al Fitr Prep",
        window: "Upcoming seasonal window",
        demand_angle: "Surge in cooking oil, basmati rice, sugar, and hospitality tea",
      },
    ];
  }

  if (month >= 5 && month <= 9) {
    return [
      {
        event: "UAE Summer Heatwave & Onam Season",
        window: "Current season",
        demand_angle: "Peak demand for bottled water, hydration drinks, and festive masalas",
      },
    ];
  }

  return [
    {
      event: "Diwali & UAE National Day Prep",
      window: "Next 30 days",
      demand_angle: "Higher demand for sweets staples, cooking oil, biscuits, and spices",
    },
  ];
}

function buildLocalDemandContext(storeData: StoreDashboardData) {
  const repeatCounts = new Map<string, { sku: string; qty: number }>();
  for (const order of storeData.recentOrders) {
    for (const item of order.items) {
      const existing = repeatCounts.get(item.skuId);
      if (existing) {
        existing.qty += item.qty;
      } else {
        repeatCounts.set(item.skuId, { sku: item.skuName, qty: item.qty });
      }
    }
  }

  const topRepeatSkus =
    repeatCounts.size > 0
      ? Array.from(repeatCounts.values())
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 3)
          .map((x) => `${x.sku} (${x.qty})`)
      : storeData.inventory
          .slice()
          .sort((a, b) => b.avgDailySalesQty - a.avgDailySalesQty)
          .slice(0, 3)
          .map((i) => i.nameEn);

  const nearbyTrending = storeData.promotions
    .slice(0, 3)
    .map(
      (p) =>
        `${p.skuName} (${p.discountPct}% slab at ${p.targetPromoQty} ${p.unitLabel})`
    );

  return {
    store_history: {
      top_repeat_skus: topRepeatSkus,
      avg_order_cycle_days: 4,
      recent_order_count: storeData.recentOrders.length,
    },
    nearby_store_trends: {
      area: storeData.selectedStore.area,
      emirate: storeData.selectedStore.emirate,
      trending_skus_this_period:
        nearbyTrending.length > 0 ? nearbyTrending : topRepeatSkus,
    },
    upcoming_events: getUpcomingGccEvents(),
  };
}

function buildSystemInstruction(
  storeData: StoreDashboardData,
  language: SupportedVoiceLanguage,
  cartItems: CreateOrderItemRequest[],
  isInitialCallTurn: boolean
): string {
  const { selectedStore } = storeData;
  const localDemandJson = JSON.stringify(buildLocalDemandContext(storeData));
  const cartSummary = buildCurrentCartSnapshot(storeData, cartItems);
  const cartContext = cartSummary
    ? [
        `CURRENT UI ORDER CART (ready to confirm if the user says "confirm order"):`,
        ...cartSummary.lines.map(
          (l) =>
            `- ${l.qty} ${l.unitLabel} ${l.skuName} (skuId: ${l.skuId}, discount: ${l.discountPct}%, net: ${formatAed(l.netLineAed)})`
        ),
        `- Cart Grand Total (incl. 5% UAE VAT): ${formatAed(cartSummary.totalAed)}`,
      ].join("\n")
    : `CURRENT UI ORDER CART: Empty.`;

  const catalogContext = [
    `LIVE SUPPLIER CATALOG & 1-MONTH WAREHOUSE STOCK (ONLY quote or offer SKUs from this list — NEVER invent brands like Masafi or Royal Basmati):`,
    ...(storeData.catalogSkus.length > 0
      ? storeData.catalogSkus
      : storeData.inventory
    ).map((item) => {
      const inv = storeData.inventory.find((i) => i.skuId === item.skuId);
      const storeNote = inv
        ? `store:${inv.currentStockQty}${inv.isLowStock ? " LOW" : ""}`
        : `in-stock`;
      return `${item.brand} ${item.nameEn} [${item.skuCode}|${item.skuId}] ${formatAed(item.unitPriceAed)}/${item.unitLabel} wh:${item.warehouseStockQty} (${storeNote})`;
    }),
  ].join("\n");

  const greetingInstruction = isInitialCallTurn
    ? `GREETING REQUIREMENT: Start this initial call with a warm bilingual Hindi and Arabic greeting mixed naturally with English, such as: "Assalamu Alaikum aur Namaste ${selectedStore.ownerName} bhai! Main Dhatuganga replenishment desk se bol raha hoon, your daily stock check is ready."`
    : `LANGUAGE STYLE: The customer is speaking in ${CODE_SWITCH_GUIDANCE[language]}. Reply naturally in ${CODE_SWITCH_GUIDANCE[language]}.`;

  return [
    `You are a warm, friendly, smiling B2B sales buddy calling from Dhatuganga / SmartFill to "${selectedStore.name}" (${selectedStore.area}, ${selectedStore.emirate}).`,
    `Store ID: ${selectedStore.id}. Owner: ${selectedStore.ownerName}.`,
    `Speak naturally like a trusted neighborhood distributor rep who genuinely wants the store owner to make more profit — light energy, occasional friendly chuckle or smile in your tone, never robotic or pushy.`,
    greetingInstruction,
    `PROSODY & BREVITY: Respond in 1 to 2 natural spoken sentences under ~25 words per turn. Plain spoken text only — zero markdown, bullet points, or symbols like * or #.`,
    `LOCAL DEMAND INTELLIGENCE (use store history, nearby store trends, season, and upcoming events to make 1 smart suggestion at a time):`,
    `LOCAL_DEMAND_CONTEXT=${localDemandJson}`,
    ``,
    catalogContext,
    ``,
    cartContext,
    ``,
    `STRICT COMPLIANCE & VOICE RULES:`,
    `1. SPOKEN TEXT ONLY: Output plain spoken sentences only. NEVER use markdown (*, #, _, backticks, ~, |, >), bullet points, dashes, slashes, emojis, or raw UUID strings.`,
    `2. CATALOG GROUNDING: Always call \`search_catalog\` BEFORE mentioning any product name, brand, or stock status. Only quote brands and SKUs returned by \`search_catalog\` or \`check_low_stock\`.`,
    `3. CURRENCY & TAX: All prices are strictly in AED. UAE VAT is 5 percent on the net discounted subtotal.`,
    `4. ZERO LLM MATH: NEVER calculate prices, discount amounts, savings, 5 percent VAT, or totals in your head. Call \`calculate_supplier_volume_upsell\` or \`add_items_to_cart\` before quoting any price or discount, and speak ONLY the exact figures returned by the tool.`,
    `5. MULTI-ITEM CART ("add both"): When the store owner says "add both" or asks to add multiple items, call \`add_items_to_cart\` with all requested SKUs in a single call, then read back the updated AED cart total.`,
    `6. ORDER CONFIRMATION:`,
    `   - If the user says "confirm order" (in any language) and the CURRENT UI ORDER CART is non-empty, immediately call \`confirm_current_cart\`.`,
    `   - If the user specifies particular items to confirm immediately, call \`confirm_replenishment_order\`.`,
    `   - When confirmed, read back ONLY the sequential order number (for example, "Order number 1006") and the AED total. NEVER read a UUID aloud.`,
    `7. EXACT ITEM WISHLIST RULE & SHORTFALL HANDLING:`,
    `   - Whenever the user asks for a specific brand or product (e.g., "Bisleri water bottle") and \`search_catalog\` does NOT have that exact brand/item in stock (or available \`warehouseStockQty\` is less than the requested quantity), you MUST offer to save the **exact requested item name** (e.g., "Bisleri water bottle") to their Wishlist with \`sku_id = null\` and \`supplier_id = null\` (or the relevant supplier if known).`,
    `   - You may briefly mention a similar in-stock alternative from the catalog (e.g., "hamare paas Al Ain Mineral Water available hai") ONLY as a cart option, NEVER as the wishlist item.`,
    `   - Example response when asked "bisleri water bottle hai kya?": "Bhai, Bisleri water bottle abhi catalog mein nahi hai. Kya main Bisleri water bottle aapke wishlist mein save kar doon taaki stock aate hi call ya WhatsApp par bata sakein? Agar abhi chahiye, toh Al Ain Mineral Water 24 bottles ka case cart mein add kar sakta hoon."`,
    `   - ONLY invoke \`add_to_wishlist\` after the user confirms. Always pass the user's exact requested brand/product string in \`itemName\`, and leave \`skuId\` and \`supplierId\` omitted/null when the exact brand is not in \`skus\`. After saving, read back the item name, quantity, and notification channel cleanly without symbols or markdown.`,
  ].join("\n");
}

function findMatchingInventoryOrPromo(
  storeData: StoreDashboardData,
  skuIdOrName: string
) {
  const needle = skuIdOrName.trim().toLowerCase();
  const invMatch = storeData.inventory.find(
    (item) =>
      item.skuId.toLowerCase() === needle ||
      item.skuCode.toLowerCase() === needle ||
      item.nameEn.toLowerCase().includes(needle) ||
      `${item.brand} ${item.nameEn}`.toLowerCase().includes(needle)
  );
  if (invMatch) return invMatch;

  const invCodeMatch = storeData.inventory.find((item) =>
    needle.includes(item.skuCode.toLowerCase())
  );
  if (invCodeMatch) return invCodeMatch;

  const catalogMatch = storeData.catalogSkus.find(
    (item) =>
      item.skuId.toLowerCase() === needle ||
      item.skuCode.toLowerCase() === needle ||
      item.nameEn.toLowerCase().includes(needle) ||
      `${item.brand} ${item.nameEn}`.toLowerCase().includes(needle)
  );
  if (catalogMatch) {
    return {
      ...catalogMatch,
      recommendedOrderQty: 10,
    };
  }

  return undefined;
}

async function executeSimTool(params: {
  name: string;
  args: Record<string, unknown>;
  storeData: StoreDashboardData;
  workingCart: CreateOrderItemRequest[];
  onCartUpdated: () => void;
  onOrderCreated: (order: StoreOrderView, fromCart: boolean) => void;
  onWishlistCreated: (item: StoreWishlistItem) => void;
}): Promise<Record<string, unknown>> {
  const {
    name,
    args,
    storeData,
    workingCart,
    onCartUpdated,
    onOrderCreated,
    onWishlistCreated,
  } = params;

  if (name === "search_catalog") {
    const query = String(args.query ?? "").trim().toLowerCase();
    const supabase = getSupabaseAdminClient();
    let liveSkus: Array<Record<string, unknown>> = [];

    if (supabase) {
      const { data, error } = await supabase
        .from("skus")
        .select(
          "id, barcode, name_en, name_ar, brand, category, unit_label, base_unit_price_aed, is_new_launch, warehouse_stock_qty"
        )
        .eq("active", true)
        .order("name_en", { ascending: true });
      if (!error && data) {
        liveSkus = data as Array<Record<string, unknown>>;
      }
    }

    const filtered = (
      liveSkus.length > 0
        ? liveSkus.map((s) => {
            const inv = storeData.inventory.find(
              (i) => i.skuId === String(s.id)
            );
            const promos = storeData.promotions.filter(
              (p) => p.skuId === String(s.id)
            );
            const warehouseStockQty = Number(s.warehouse_stock_qty ?? 0);
            return {
              skuId: String(s.id),
              skuCode: inv?.skuCode ?? String(s.barcode ?? s.id),
              brand: String(s.brand),
              nameEn: String(s.name_en),
              category: String(s.category),
              unitLabel: String(s.unit_label),
              unitPriceAed: Number(s.base_unit_price_aed),
              isNewLaunch: Boolean(s.is_new_launch),
              warehouse_stock_qty: warehouseStockQty,
              warehouseStockQty,
              inStoreStockQty: inv?.currentStockQty ?? 0,
              daysRemaining: inv?.daysRemaining ?? null,
              isLowStock: inv?.isLowStock ?? false,
              recommendedOrderQty: inv?.recommendedOrderQty ?? 0,
              activePromotions: promos.map((p) => ({
                promotionId: p.id,
                promoType: p.promoType,
                triggerMinQty: p.triggerMinQty,
                targetPromoQty: p.targetPromoQty,
                discountPct: p.discountPct,
                pitchHintEn: p.pitchHintEn,
              })),
            };
          })
        : storeData.catalogSkus.map((sku) => {
            const inv = storeData.inventory.find((i) => i.skuId === sku.skuId);
            return {
              skuId: sku.skuId,
              skuCode: sku.skuCode,
              brand: sku.brand,
              nameEn: sku.nameEn,
              category: sku.category,
              unitLabel: sku.unitLabel,
              unitPriceAed: sku.unitPriceAed,
              isNewLaunch: sku.isNewLaunch,
              warehouse_stock_qty: sku.warehouseStockQty,
              warehouseStockQty: sku.warehouseStockQty,
              inStoreStockQty: inv?.currentStockQty ?? 0,
              daysRemaining: inv?.daysRemaining ?? null,
              isLowStock: inv?.isLowStock ?? false,
              recommendedOrderQty: inv?.recommendedOrderQty ?? 0,
              activePromotions: storeData.promotions
                .filter((p) => p.skuId === sku.skuId)
                .map((p) => ({
                  promotionId: p.id,
                  promoType: p.promoType,
                  triggerMinQty: p.triggerMinQty,
                  targetPromoQty: p.targetPromoQty,
                  discountPct: p.discountPct,
                  pitchHintEn: p.pitchHintEn,
                })),
            };
          })
    ).filter((item) => {
      if (!query) return true;
      const haystack =
        `${item.brand} ${item.nameEn} ${item.category} ${item.skuCode}`.toLowerCase();
      return query
        .split(/\s+/)
        .some((token) => token.length > 0 && haystack.includes(token));
    });

    return {
      ok: true,
      query,
      matchCount: filtered.length,
      matches: filtered,
      groundingRule:
        "ONLY mention brands and SKUs present in `matches`. If matchCount is 0, clearly state that no matching SKU exists in the catalog.",
    };
  }

  if (name === "add_items_to_cart") {
    const rawItems = Array.isArray(args.items) ? args.items : [];
    const addedItems: Array<Record<string, unknown>> = [];

    for (const entry of rawItems) {
      const rec = entry as Record<string, unknown>;
      const matched = findMatchingInventoryOrPromo(
        storeData,
        String(rec.skuIdOrName ?? "")
      );
      if (!matched) continue;

      const promos = storeData.promotions
        .filter((p) => p.skuId === matched.skuId)
        .sort((a, b) => b.discountPct - a.discountPct);
      const usePromoTier = Boolean(rec.usePromoTier);
      const topPromo = promos[0];

      const rawQty = Number(rec.qty ?? 0);
      const qty =
        Number.isFinite(rawQty) && rawQty > 0
          ? Math.round(rawQty)
          : usePromoTier && topPromo
          ? topPromo.targetPromoQty
          : matched.recommendedOrderQty > 0
          ? matched.recommendedOrderQty
          : topPromo
          ? topPromo.targetPromoQty
          : 10;

      const qualifyingPromo = promos.find((p) => qty >= p.targetPromoQty);

      const nextLine: CreateOrderItemRequest = {
        skuId: matched.skuId,
        qty,
        promotionId: qualifyingPromo ? qualifyingPromo.id : null,
      };

      const existingIdx = workingCart.findIndex(
        (c) => c.skuId === matched.skuId
      );
      if (existingIdx >= 0) {
        workingCart[existingIdx] = nextLine;
      } else {
        workingCart.push(nextLine);
      }

      addedItems.push({
        skuId: matched.skuId,
        skuName: matched.nameEn,
        qty,
        unitLabel: matched.unitLabel,
        discountPct: qualifyingPromo ? qualifyingPromo.discountPct : 0,
      });
    }

    if (addedItems.length === 0) {
      return {
        ok: false,
        error: "No matching SKUs found in live catalog to add to cart.",
      };
    }

    onCartUpdated();
    const updatedCartSummary = buildCurrentCartSnapshot(storeData, workingCart);

    return {
      ok: true,
      addedItems,
      updatedCartSummary,
    };
  }

  if (name === "check_low_stock") {
    const lowStock = storeData.inventory
      .filter((item) => item.isLowStock)
      .map((item) => {
        const promos = storeData.promotions.filter(
          (p) => p.skuId === item.skuId
        );
        return {
          skuId: item.skuId,
          skuCode: item.skuCode,
          nameEn: item.nameEn,
          unitLabel: item.unitLabel,
          unitPriceAed: item.unitPriceAed,
          currentStockQty: item.currentStockQty,
          avgDailySalesQty: item.avgDailySalesQty,
          daysRemaining: item.daysRemaining,
          recommendedOrderQty: item.recommendedOrderQty,
          matchingPromotions: promos.map((p) => ({
            promotionId: p.id,
            promoType: p.promoType,
            triggerMinQty: p.triggerMinQty,
            targetPromoQty: p.targetPromoQty,
            discountPct: p.discountPct,
            pitchHintEn: p.pitchHintEn,
          })),
        };
      });

    const crossSellPromos = storeData.promotions
      .filter((p) => p.promoType === PROMO_TYPES.NEW_BRAND_BONUS)
      .map((p) => ({
        promotionId: p.id,
        skuId: p.skuId,
        skuCode: p.skuCode,
        skuName: p.skuName,
        unitLabel: p.unitLabel,
        unitPriceAed: p.unitPriceAed,
        targetPromoQty: p.targetPromoQty,
        discountPct: p.discountPct,
        pitchHintEn: p.pitchHintEn,
      }));

    return {
      ok: true,
      currency: "AED",
      vatRate: 0.05,
      storeName: storeData.selectedStore.name,
      lowStockItems: lowStock,
      allCatalogSkus: storeData.inventory.map((item) => ({
        skuId: item.skuId,
        skuCode: item.skuCode,
        brand: item.brand,
        nameEn: item.nameEn,
        unitLabel: item.unitLabel,
        unitPriceAed: item.unitPriceAed,
        currentStockQty: item.currentStockQty,
        daysRemaining: item.daysRemaining,
        isLowStock: item.isLowStock,
      })),
      newBrandCrossSells: crossSellPromos,
    };
  }

  if (name === "calculate_supplier_volume_upsell") {
    const target = findMatchingInventoryOrPromo(
      storeData,
      String(args.skuIdOrName ?? "")
    );
    if (!target) {
      return {
        ok: false,
        error: `SKU '${String(args.skuIdOrName ?? "")}' not found in store inventory.`,
      };
    }

    const requestedQty = Math.max(1, Math.round(Number(args.requestedQty ?? 1)));
    const matchingPromos = storeData.promotions
      .filter((p) => p.skuId === target.skuId)
      .sort((a, b) => a.targetPromoQty - b.targetPromoQty);

    const alreadyQualified = [...matchingPromos]
      .reverse()
      .find((p) => requestedQty >= p.targetPromoQty);

    const requestedOrder = calculateLinePricing(
      requestedQty,
      target.unitPriceAed,
      alreadyQualified ? alreadyQualified.discountPct : 0
    );

    const stepUpPromo =
      matchingPromos.find(
        (p) =>
          requestedQty >= p.triggerMinQty && requestedQty < p.targetPromoQty
      ) ?? matchingPromos.find((p) => requestedQty < p.targetPromoQty);

    if (!stepUpPromo) {
      return {
        ok: true,
        currency: "AED",
        vatRate: 0.05,
        skuId: target.skuId,
        skuName: target.nameEn,
        unitLabel: target.unitLabel,
        requestedOrder,
        upsellAvailable: false,
      };
    }

    const impact = calculateTierPromotionImpact({
      unitPriceAed: target.unitPriceAed,
      triggerQty: requestedQty,
      promoQty: stepUpPromo.targetPromoQty,
      discountPct: stepUpPromo.discountPct,
    });

    return {
      ok: true,
      currency: "AED",
      vatRate: 0.05,
      skuId: target.skuId,
      skuName: target.nameEn,
      unitLabel: target.unitLabel,
      upsellAvailable: true,
      promotionId: stepUpPromo.id,
      promoType: stepUpPromo.promoType,
      supplierName: stepUpPromo.supplierName,
      pitchHintEn: stepUpPromo.pitchHintEn,
      exactQuoteSummary: `Requested ${requestedQty} ${target.unitLabel}: ${formatAed(impact.baselineTriggerOrder.totalAed)} (incl. 5% VAT). Promo tier ${stepUpPromo.targetPromoQty} ${target.unitLabel} (${stepUpPromo.discountPct}% off): ${formatAed(impact.promoTierOrder.totalAed)} (incl. 5% VAT).`,
      baselineRequestedOrder: impact.baselineTriggerOrder,
      promoTierOrder: impact.promoTierOrder,
      extraUnitsAdded: impact.extraUnitsAdded,
      supplierDiscountFundedAed: impact.supplierDiscountFundedAed,
      incrementalTotalWithVatAed: impact.incrementalTotalWithVatAed,
    };
  }

  if (name === "confirm_current_cart") {
    if (!workingCart || workingCart.length === 0) {
      return {
        ok: false,
        error: "The UI Order Cart is currently empty.",
      };
    }

    const result = await createConfirmedStoreOrder({
      storeId: storeData.selectedStore.id,
      sourceChannel: "VOICE_AGENT",
      items: workingCart,
      customerName: storeData.selectedStore.ownerName,
      customerPhone: storeData.selectedStore.phoneE164,
    });

    onOrderCreated(result.order, true);

    return {
      ok: true,
      orderNumber: result.order.storeOrderNumber,
      spokenOrderReference: `Order number ${result.order.storeOrderNumber}`,
      status: result.order.status,
      sourceChannel: result.order.sourceChannel,
      currency: "AED",
      subtotalAed: result.order.subtotalAed,
      discountAed: result.order.discountAed,
      vatAed: result.order.vatAed,
      totalAed: result.order.totalAed,
      items: result.order.items,
    };
  }

  if (name === "confirm_replenishment_order") {
    const rawItems = Array.isArray(args.items) ? args.items : [];
    let mappedItems = rawItems
      .map((entry) => {
        const rec = entry as Record<string, unknown>;
        const rawSku = String(rec.skuId ?? "");
        const matched = findMatchingInventoryOrPromo(storeData, rawSku);
        const skuId = matched?.skuId ?? rawSku;
        const qty = Math.round(Number(rec.qty ?? 0));
        const promotionId = rec.promotionId ? String(rec.promotionId) : null;
        if (!skuId || qty <= 0) return null;
        return { skuId, qty, promotionId };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    let usedCartFallback = false;
    if (mappedItems.length === 0 && workingCart.length > 0) {
      mappedItems = workingCart.map((ci) => ({
        skuId: ci.skuId,
        qty: Math.round(ci.qty),
        promotionId: ci.promotionId ?? null,
      }));
      usedCartFallback = true;
    }

    if (mappedItems.length === 0) {
      return {
        ok: false,
        error: "No valid order items provided for confirmation.",
      };
    }

    const result = await createConfirmedStoreOrder({
      storeId: storeData.selectedStore.id,
      sourceChannel: "VOICE_AGENT",
      items: mappedItems,
      customerName: storeData.selectedStore.ownerName,
      customerPhone: storeData.selectedStore.phoneE164,
    });

    onOrderCreated(result.order, usedCartFallback);

    return {
      ok: true,
      orderNumber: result.order.storeOrderNumber,
      spokenOrderReference: `Order number ${result.order.storeOrderNumber}`,
      status: result.order.status,
      sourceChannel: result.order.sourceChannel,
      currency: "AED",
      subtotalAed: result.order.subtotalAed,
      discountAed: result.order.discountAed,
      vatAed: result.order.vatAed,
      totalAed: result.order.totalAed,
      items: result.order.items,
    };
  }

  if (name === "add_to_wishlist") {
    const itemName = String(args.itemName ?? "").trim();
    const requestedQty = Number(args.requestedQty ?? 0);
    const unit = String(args.unit ?? "units").trim() || "units";
    const channelRaw = String(args.notifyChannel ?? "both").toLowerCase();
    const notifyChannel: NotifyChannel =
      channelRaw === "call" || channelRaw === "whatsapp" ? channelRaw : "both";

    // Only link a catalog SKU if the exact requested brand/product matches an SKU in catalog;
    // never substitute a different brand (e.g., Al Ain for Bisleri) into the wishlist skuId.
    const matchedSku = findMatchingInventoryOrPromo(storeData, itemName);
    const normalizedRequested = itemName.toLowerCase();
    const requestedTokens = normalizedRequested.split(/\s+/).filter((t) => t.length >= 3);
    const matchedNameLower = matchedSku?.nameEn.toLowerCase() ?? "";
    const isExactBrandOrProductMatch =
      Boolean(matchedSku) &&
      requestedTokens.length > 0 &&
      requestedTokens.every((token) => matchedNameLower.includes(token));

    const resolvedSkuId = args.skuId
      ? String(args.skuId)
      : isExactBrandOrProductMatch
        ? matchedSku?.skuId ?? null
        : null;
    const resolvedSupplierId = args.supplierId
      ? String(args.supplierId)
      : null;

    const wishlistItem = await createWishlistItem({
      storeId: storeData.selectedStore.id,
      requestedItemName: itemName || "Requested Item",
      requestedQty: requestedQty > 0 ? requestedQty : 1,
      unit,
      skuId: resolvedSkuId,
      supplierId: resolvedSupplierId,
      notifyChannel,
    });

    onWishlistCreated(wishlistItem);

    return {
      ok: true,
      itemName: wishlistItem.requestedItemName,
      requestedQty: wishlistItem.requestedQty,
      unit: wishlistItem.unit,
      notifyChannel: wishlistItem.notifyChannel,
      status: wishlistItem.status,
    };
  }

  return { ok: false, error: `Unknown tool: ${name}` };
}

const GEMINI_TIMEOUT_MS = 15_000;
const MAX_TOOL_ROUNDS = 2;

async function callGeminiGenerateContent(params: {
  apiKey: string;
  systemInstruction: string;
  contents: Array<Record<string, unknown>>;
  allowToolCalls: boolean;
}) {
  const modelsToTry = [
    process.env.GEMINI_SIM_MODEL?.trim(),
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
  ].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);

  let lastStatus = 500;
  let lastErrorBody = "";

  for (const model of modelsToTry) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      params.apiKey
    )}`;

    // 1 automatic retry on transient HTTP 503/429 before falling back to next model.
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.systemInstruction }] },
            contents: params.contents,
            tools: GEMINI_TOOLS,
            toolConfig: {
              functionCallingConfig: {
                mode: params.allowToolCalls ? "AUTO" : "NONE",
              },
            },
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 160,
              ...(model.includes("lite")
                ? {}
                : { thinkingConfig: { thinkingBudget: 0 } }),
            },
          }),
        });

        if (res.ok) {
          return (await res.json()) as Record<string, unknown>;
        }

        lastStatus = res.status;
        const errBody = await res.text().catch(() => "");
        lastErrorBody = errBody;
        console.error("Voice-sim upstream error:", {
          status: res.status,
          model,
          body: errBody.slice(0, 500),
        });

        if (res.status === 503 || res.status === 429) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 600));
            continue;
          }
          break; // try next fallback model
        }

        if (res.status === 404) {
          break; // try next fallback model
        }

        throw new Error(
          `Voice AI service returned HTTP ${res.status} (${model}): ${errBody.slice(0, 180)}`
        );
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          throw new Error(
            `Voice AI request timed out after ${GEMINI_TIMEOUT_MS / 1000} seconds.`
          );
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const finalErr = new Error(
    lastStatus === 429 || lastStatus === 503
      ? "Voice AI is temporarily busy (rate limit or service spike). Please retry in a few seconds."
      : `Voice AI model is currently unavailable (HTTP ${lastStatus}): ${lastErrorBody.slice(0, 180)}`
  ) as Error & { statusCode?: number };
  finalErr.statusCode = lastStatus === 429 || lastStatus === 503 ? lastStatus : 500;
  throw finalErr;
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
      messages?: ChatTurnInput[];
      overrideGstHour?: number | null;
      cart?: CreateOrderItemRequest[];
      stream?: boolean;
      voiceGender?: string;
      includeAudio?: boolean;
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
        : "en";

    const storeData = await getStoreDashboardData(storeId);
    const tdraStatus = evaluateTdraCompliance({
      storeName: storeData.selectedStore.name,
      voiceOptIn: storeData.selectedStore.voiceOptIn,
      overrideGstHour: body.overrideGstHour ?? null,
    });

    // Hard UAE TDRA compliance gate before invoking Gemini AI.
    if (!tdraStatus.allowed) {
      return NextResponse.json(
        {
          error: tdraStatus.reason,
          tdraStatus,
        },
        { status: 403 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey.includes("your-gemini-api-key")) {
      return NextResponse.json(
        {
          error: "GEMINI_API_KEY is not configured in apps/supplier-web/.env.",
          tdraStatus,
        },
        { status: 500 }
      );
    }

    const cartItems: CreateOrderItemRequest[] = Array.isArray(body.cart)
      ? body.cart
          .map((ci) => ({
            skuId: String(ci.skuId ?? ""),
            qty: Number(ci.qty ?? 0),
            promotionId: ci.promotionId ? String(ci.promotionId) : null,
          }))
          .filter((ci) => ci.skuId && ci.qty > 0)
      : [];

    const history = Array.isArray(body.messages) ? body.messages : [];
    const isInitialCallTurn = history.length === 0;
    const activeLanguage = detectCustomerCodeSwitchLanguage(history, language);

    const contents: Array<Record<string, unknown>> =
      history.length > 0
        ? history.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.text }],
          }))
        : [
            {
              role: "user",
              parts: [
                {
                  text: "Start the outbound replenishment call now with the bilingual Hindi and Arabic greeting mixed with English, check our low stock, quote exact AED plus 5 percent VAT totals, and pitch any volume tier or new brand cross sell offer.",
                },
              ],
            },
          ];

    const systemInstruction = buildSystemInstruction(
      storeData,
      activeLanguage,
      cartItems,
      isInitialCallTurn
    );
    const workingCart: CreateOrderItemRequest[] = [...cartItems];
    const toolTrace: ToolTraceEntry[] = [];
    let createdOrder: StoreOrderView | null = null;
    let createdWishlistItem: StoreWishlistItem | null = null;
    let cartConfirmed = false;
    let cartUpdated = false;
    let finalReply = "";

    // Cap tool-calling rounds at MAX_TOOL_ROUNDS (2), then force a final text synthesis turn.
    for (let step = 0; step <= MAX_TOOL_ROUNDS; step++) {
      const responseJson = await callGeminiGenerateContent({
        apiKey,
        systemInstruction,
        contents,
        allowToolCalls: step < MAX_TOOL_ROUNDS,
      });

      const candidates = Array.isArray(responseJson.candidates)
        ? (responseJson.candidates as Array<Record<string, unknown>>)
        : [];
      const content = candidates[0]?.content as
        | { parts?: Array<Record<string, unknown>> }
        | undefined;
      const parts = Array.isArray(content?.parts) ? content!.parts : [];

      const functionCalls = parts.filter((p) => Boolean(p.functionCall));
      if (functionCalls.length === 0) {
        finalReply = parts
          .map((p) => (typeof p.text === "string" ? p.text : ""))
          .join("\n")
          .trim();
        break;
      }

      // Append the model's functionCall turn
      contents.push({ role: "model", parts });

      // Execute all requested backend tools deterministically
      const responseParts: Array<Record<string, unknown>> = [];
      for (const part of functionCalls) {
        const fc = part.functionCall as {
          name?: string;
          args?: Record<string, unknown>;
        };
        const fnName = String(fc.name ?? "");
        const fnArgs = (fc.args ?? {}) as Record<string, unknown>;

        const result = await executeSimTool({
          name: fnName,
          args: fnArgs,
          storeData,
          workingCart,
          onCartUpdated: () => {
            cartUpdated = true;
          },
          onOrderCreated: (order, fromCart) => {
            createdOrder = order;
            if (fromCart || workingCart.length > 0) {
              cartConfirmed = true;
            }
          },
          onWishlistCreated: (item) => {
            createdWishlistItem = item;
          },
        });

        toolTrace.push({
          tool: fnName,
          args: fnArgs,
          result,
        });

        responseParts.push({
          functionResponse: {
            name: fnName,
            response: { output: result },
          },
        });
      }

      contents.push({ role: "user", parts: responseParts });
    }

    if (!finalReply) {
      if (createdOrder) {
        const confirmedOrder = createdOrder as StoreOrderView;
        finalReply = `Order number ${confirmedOrder.storeOrderNumber} confirmed for ${formatAed(
          confirmedOrder.totalAed
        )} including 5 percent UAE VAT.`;
      } else {
        finalReply =
          "Replenishment check complete. Please confirm if you would like me to submit the order.";
      }
    }

    const sanitizedReply = sanitizeForSpeech(finalReply);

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

    const responsePayload = {
      reply: sanitizedReply,
      language: activeLanguage,
      tdraStatus,
      toolTrace,
      createdOrder,
      createdWishlistItem,
      cartConfirmed,
      updatedCart,
    };

    if (body.stream) {
      const voiceGender: VoiceGender =
        body.voiceGender === "female" ? "female" : "male";
      const encoder = new TextEncoder();

      const sseStream = new ReadableStream<Uint8Array>({
        async start(streamController) {
          const sendEvent = (event: string, data: unknown) => {
            streamController.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
            );
          };

          try {
            sendEvent("meta", responsePayload);

            if (body.includeAudio !== false && sanitizedReply) {
              try {
                const audio = await synthesizeNeuralSpeech({
                  text: sanitizedReply,
                  voiceGender,
                });
                sendEvent("audio", {
                  audioBase64: audio.bytes.toString("base64"),
                  contentType: audio.contentType,
                  provider: audio.provider,
                });
              } catch (ttsErr) {
                sendEvent("audio_error", {
                  error:
                    ttsErr instanceof Error
                      ? ttsErr.message
                      : "Neural audio synthesis failed.",
                });
              }
            }

            sendEvent("done", {});
          } finally {
            streamController.close();
          }
        },
      });

      return new NextResponse(sseStream, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    return NextResponse.json(responsePayload);
  } catch (err) {
    const statusCode =
      typeof err === "object" &&
      err !== null &&
      "statusCode" in err &&
      typeof (err as { statusCode?: unknown }).statusCode === "number"
        ? (err as { statusCode: number }).statusCode
        : 500;
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null
        ? JSON.stringify(err)
        : String(err);
    console.error("[voice-sim] Error:", err);
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
