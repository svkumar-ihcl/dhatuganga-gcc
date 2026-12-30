import type { StoreDashboardData } from "./storeService";
import { getStoreDashboardData } from "./storeService";
import { getSupabaseAdminClient } from "./supabaseAdmin";

export type DemandEventType =
  | "festival"
  | "school_college"
  | "local_event"
  | "weather"
  | "horeca_weekend";

export interface DemandEventRow {
  id: string;
  title: string;
  eventType: DemandEventType;
  region: string;
  startDate: string;
  endDate: string;
  recommendedCategories: string[];
  demandMultiplier: number;
  insightMessage: string;
}

export interface SmartStockRecommendation {
  skuId: string;
  skuName: string;
  category: string;
  unitLabel: string;
  unitPriceAed: number;
  currentStockQty: number;
  daysRemaining: number;
  recommendedQty: number;
  eventTitle: string;
  eventType: DemandEventType;
  demandMultiplier: number;
  whyMessage: string;
  promoSummary: string | null;
  promotionId: string | null;
  discountPct: number;
}

export interface SmartInsightsPayload {
  events: DemandEventRow[];
  recommendations: SmartStockRecommendation[];
}

export type FeedbackChannel = "voice" | "web" | "whatsapp";
export type FeedbackSentiment = "positive" | "neutral" | "negative";
export type FeedbackCategory =
  | "pricing"
  | "quality"
  | "delivery"
  | "missing_sku"
  | "app_ux"
  | "praise";

export interface UserFeedbackRow {
  id: string;
  storeId: string | null;
  supplierId: string | null;
  skuId: string | null;
  role: string | null;
  channel: FeedbackChannel;
  sentiment: FeedbackSentiment;
  category: FeedbackCategory;
  message: string;
  createdAt: string;
}

export interface FeedbackSummary {
  total: number;
  positive: number;
  neutral: number;
  negative: number;
  topCategories: Array<{ category: string; count: number }>;
}

const FALLBACK_DEMAND_EVENTS: DemandEventRow[] = [
  {
    id: "fallback-eid",
    title: "Eid & Ramadan Family Feast Prep",
    eventType: "festival",
    region: "AE",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
    recommendedCategories: [
      "Staples & Grains",
      "Edible Oils & Ghee",
      "Sweeteners",
      "Chocolates & Dry Fruits",
    ],
    demandMultiplier: 1.85,
    insightMessage:
      "Families stock up early on 5kg Basmati Rice, Cooking Oil, Sugar, and Dry Fruits ahead of Eid & Ramadan gatherings.",
  },
  {
    id: "fallback-school",
    title: "Back-to-School & College Annual Day Rush",
    eventType: "school_college",
    region: "AE",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10),
    recommendedCategories: [
      "Packaged Foods & Snacks",
      "Beverages",
      "Dairy & Bakery",
    ],
    demandMultiplier: 1.55,
    insightMessage:
      "Morning tiffin and campus break traffic boosts impulse Biscuits, Juice packs, Tea, and Bakery cartons.",
  },
  {
    id: "fallback-match",
    title: "Dubai & Sharjah Match Night Surge",
    eventType: "local_event",
    region: "AE",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
    recommendedCategories: ["Beverages", "Packaged Foods & Snacks"],
    demandMultiplier: 1.65,
    insightMessage:
      "Evening cricket and football screenings drive 65% higher cold-beverage and snack carton turnover.",
  },
];

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as { code?: unknown }).code ?? "");
  const msg = String((err as { message?: unknown }).message ?? "").toLowerCase();
  return code === "42P01" || code === "PGRST205" || msg.includes("does not exist");
}

export async function getSmartStockInsights(params: {
  storeId: string;
  storeData?: StoreDashboardData;
}): Promise<SmartInsightsPayload> {
  const storeData =
    params.storeData ?? (await getStoreDashboardData(params.storeId));
  const supabase = getSupabaseAdminClient();

  let events: DemandEventRow[] = [];
  if (supabase) {
    const { data, error } = await supabase
      .from("demand_events")
      .select("*")
      .eq("is_active", true)
      .order("demand_multiplier", { ascending: false })
      .limit(6);

    if (!error && data && data.length > 0) {
      events = data.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        eventType: (r.event_type as DemandEventType) ?? "festival",
        region: String(r.region ?? "AE"),
        startDate: String(r.start_date),
        endDate: String(r.end_date),
        recommendedCategories: Array.isArray(r.recommended_categories)
          ? r.recommended_categories.map(String)
          : [],
        demandMultiplier: Number(r.demand_multiplier ?? 1.5),
        insightMessage: String(r.insight_message ?? ""),
      }));
    } else if (error && !isMissingTableError(error)) {
      console.warn("[insightsService] demand_events error:", error.message);
    }
  }

  if (events.length === 0) {
    events = FALLBACK_DEMAND_EVENTS;
  }

  const promoBySku = new Map(storeData.promotions.map((p) => [p.skuId, p]));
  const recommendations: SmartStockRecommendation[] = [];
  const usedSkuIds = new Set<string>();

  for (const ev of events) {
    if (recommendations.length >= 3) break;

    const matchingInv = storeData.inventory
      .filter(
        (item) =>
          !usedSkuIds.has(item.skuId) &&
          (ev.recommendedCategories.length === 0 ||
            ev.recommendedCategories.some(
              (c) => c.toLowerCase() === item.category.toLowerCase()
            ) ||
            item.isLowStock)
      )
      .sort((a, b) => a.daysRemaining - b.daysRemaining)[0];

    const fallbackSku =
      matchingInv ??
      storeData.inventory.find((i) => !usedSkuIds.has(i.skuId));

    if (!fallbackSku) continue;

    usedSkuIds.add(fallbackSku.skuId);
    const promo = promoBySku.get(fallbackSku.skuId);
    const suggestedQty = promo
      ? promo.targetPromoQty
      : Math.max(
          fallbackSku.recommendedOrderQty || 10,
          Math.ceil(fallbackSku.avgDailySalesQty * 7 * ev.demandMultiplier)
        );

    recommendations.push({
      skuId: fallbackSku.skuId,
      skuName: fallbackSku.nameEn,
      category: fallbackSku.category,
      unitLabel: fallbackSku.unitLabel,
      unitPriceAed: fallbackSku.unitPriceAed,
      currentStockQty: fallbackSku.currentStockQty,
      daysRemaining: fallbackSku.daysRemaining,
      recommendedQty: suggestedQty,
      eventTitle: ev.title,
      eventType: ev.eventType,
      demandMultiplier: ev.demandMultiplier,
      whyMessage: `${ev.title} (${ev.demandMultiplier}x demand): ${ev.insightMessage}`,
      promoSummary: promo
        ? `${promo.discountPct}% supplier slab at ${promo.targetPromoQty} ${promo.unitLabel}`
        : null,
      promotionId: promo?.id ?? null,
      discountPct: promo?.discountPct ?? 0,
    });
  }

  return { events, recommendations };
}

export async function listUserFeedback(params: {
  storeId?: string | null;
  limit?: number;
}): Promise<{
  items: UserFeedbackRow[];
  summary: FeedbackSummary;
  tableReady: boolean;
}> {
  const supabase = getSupabaseAdminClient();
  const emptySummary: FeedbackSummary = {
    total: 0,
    positive: 0,
    neutral: 0,
    negative: 0,
    topCategories: [],
  };

  if (!supabase) {
    return { items: [], summary: emptySummary, tableReady: false };
  }

  let query = supabase
    .from("user_feedback")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 20);

  if (params.storeId) {
    query = query.eq("store_id", params.storeId);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) {
      return { items: [], summary: emptySummary, tableReady: false };
    }
    throw error;
  }

  const items: UserFeedbackRow[] = (data ?? []).map((r) => ({
    id: String(r.id),
    storeId: r.store_id ? String(r.store_id) : null,
    supplierId: r.supplier_id ? String(r.supplier_id) : null,
    skuId: r.sku_id ? String(r.sku_id) : null,
    role: r.role ? String(r.role) : null,
    channel: (r.channel as FeedbackChannel) ?? "web",
    sentiment: (r.sentiment as FeedbackSentiment) ?? "neutral",
    category: (r.category as FeedbackCategory) ?? "app_ux",
    message: String(r.message ?? ""),
    createdAt: String(r.created_at),
  }));

  const catCounts = new Map<string, number>();
  let positive = 0;
  let neutral = 0;
  let negative = 0;

  for (const item of items) {
    if (item.sentiment === "positive") positive++;
    else if (item.sentiment === "negative") negative++;
    else neutral++;
    catCounts.set(item.category, (catCounts.get(item.category) ?? 0) + 1);
  }

  const topCategories = Array.from(catCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  return {
    items,
    summary: {
      total: items.length,
      positive,
      neutral,
      negative,
      topCategories,
    },
    tableReady: true,
  };
}

export async function submitUserFeedback(params: {
  storeId?: string | null;
  supplierId?: string | null;
  skuId?: string | null;
  role?: string | null;
  channel?: FeedbackChannel;
  sentiment?: FeedbackSentiment;
  category?: FeedbackCategory;
  message: string;
}): Promise<UserFeedbackRow> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const cleanMessage = params.message.trim();
  if (!cleanMessage) {
    throw new Error("Feedback message is required.");
  }

  const channel: FeedbackChannel =
    params.channel === "voice" || params.channel === "whatsapp"
      ? params.channel
      : "web";
  const sentiment: FeedbackSentiment =
    params.sentiment === "positive" || params.sentiment === "negative"
      ? params.sentiment
      : "neutral";
  const validCategories: FeedbackCategory[] = [
    "pricing",
    "quality",
    "delivery",
    "missing_sku",
    "app_ux",
    "praise",
  ];
  const category: FeedbackCategory = validCategories.includes(
    params.category as FeedbackCategory
  )
    ? (params.category as FeedbackCategory)
    : "app_ux";

  const { data, error } = await supabase
    .from("user_feedback")
    .insert({
      store_id: params.storeId ?? null,
      supplier_id: params.supplierId ?? null,
      sku_id: params.skuId ?? null,
      role: params.role ?? null,
      channel,
      sentiment,
      category,
      message: cleanMessage,
    })
    .select("*")
    .single();

  if (error) throw error;

  return {
    id: String(data.id),
    storeId: data.store_id ? String(data.store_id) : null,
    supplierId: data.supplier_id ? String(data.supplier_id) : null,
    skuId: data.sku_id ? String(data.sku_id) : null,
    role: data.role ? String(data.role) : null,
    channel: (data.channel as FeedbackChannel) ?? channel,
    sentiment: (data.sentiment as FeedbackSentiment) ?? sentiment,
    category: (data.category as FeedbackCategory) ?? category,
    message: String(data.message ?? cleanMessage),
    createdAt: String(data.created_at),
  };
}
