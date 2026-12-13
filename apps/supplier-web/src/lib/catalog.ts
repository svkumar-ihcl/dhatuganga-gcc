export const PROMO_TYPES = {
  VOLUME_TIER: "VOLUME_TIER",
  NEW_BRAND_BONUS: "NEW_BRAND_BONUS",
} as const;

export type PromoType = (typeof PROMO_TYPES)[keyof typeof PROMO_TYPES];

export interface SkuItem {
  id?: string;
  skuCode: string;
  barcode: string;
  name: string;
  nameAr: string;
  brand: string;
  defaultSupplierName: string;
  unitLabel: string;
  category: string;
  unitPriceAed: number;
  isNewLaunch?: boolean;
}

export interface VolumeTierPromotion {
  id: string;
  supplierName: string;
  targetSkuCode: string;
  targetSkuId?: string;
  targetSkuName: string;
  promoType?: PromoType;
  unitLabel: string;
  unitPriceAed: number;
  triggerQty: number;
  promoQty: number;
  discountPct: number;
  promoHeadline: string;
  isActive: boolean;
  createdAt: string;
}

export interface CreatePromotionInput {
  supplierName: string;
  targetSkuCode: string;
  triggerQty: number;
  promoQty: number;
  discountPct: number;
  promoHeadline?: string;
}

export const SEED_SUPPLIERS = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    company_name: "Al Khaleej Foods Distribution LLC",
    trn_number: "100234567800003",
    contact_phone: "+971501112233",
    wallet_balance_aed: 25000,
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    company_name: "Emirates Edible Oils Co.",
    trn_number: "100345678900003",
    contact_phone: "+971502223344",
    wallet_balance_aed: 18000,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    company_name: "Gulf Harvest Trading LLC",
    trn_number: "100456789000003",
    contact_phone: "+971503334455",
    wallet_balance_aed: 15000,
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    company_name: "Al Ain Beverage Distributors",
    trn_number: "100567890100003",
    contact_phone: "+971504445566",
    wallet_balance_aed: 12000,
  },
];

export const SEED_SKUS: SkuItem[] = [
  {
    skuCode: "SUGAR-1KG",
    barcode: "6291000100012",
    name: "Fine White Sugar 1kg",
    nameAr: "سكر أبيض ناعم ١ كغ",
    brand: "Al Khaleej",
    defaultSupplierName: "Al Khaleej Foods Distribution LLC",
    unitLabel: "kg",
    category: "Staples",
    unitPriceAed: 4.5,
  },
  {
    skuCode: "RICE-5KG",
    barcode: "6291000100036",
    name: "Indian Basmati Rice 5kg",
    nameAr: "أرز بسمتي هندي ٥ كغ",
    brand: "Gulf Harvest",
    defaultSupplierName: "Gulf Harvest Trading LLC",
    unitLabel: "bag",
    category: "Staples",
    unitPriceAed: 34.0,
  },
  {
    skuCode: "OIL-1.5L",
    barcode: "6291000100029",
    name: "Pure Sunflower Oil 1.5L",
    nameAr: "زيت دوار الشمس النقي ١.٥ لتر",
    brand: "Noor",
    defaultSupplierName: "Emirates Edible Oils Co.",
    unitLabel: "bottle",
    category: "Cooking Oils",
    unitPriceAed: 16.5,
  },
  {
    skuCode: "TEA-400G",
    barcode: "6291000100043",
    name: "Loose Black Tea 400g",
    nameAr: "شاي أسود ٤٠٠ غرام",
    brand: "Karak Gold",
    defaultSupplierName: "Gulf Harvest Trading LLC",
    unitLabel: "box",
    category: "Beverages",
    unitPriceAed: 13.0,
  },
  {
    skuCode: "WATER-24PK",
    barcode: "6291000100050",
    name: "Mineral Water 24x500ml Case",
    nameAr: "مياه معدنية ٢٤×٥٠٠ مل",
    brand: "Al Ain",
    defaultSupplierName: "Al Ain Beverage Distributors",
    unitLabel: "case",
    category: "Beverages",
    unitPriceAed: 11.5,
  },
  {
    skuCode: "KARAK-500G",
    barcode: "6291000100067",
    name: "Zafran Cardamom Karak Mix 500g",
    nameAr: "خلطة كرك بالزعفران والهيل ٥٠٠ غرام",
    brand: "Al Majlis",
    defaultSupplierName: "Gulf Harvest Trading LLC",
    unitLabel: "pack",
    category: "Beverages",
    unitPriceAed: 18.0,
    isNewLaunch: true,
  },
];

export function findSkuByCode(skuCode: string): SkuItem | undefined {
  return SEED_SKUS.find(
    (sku) => sku.skuCode === skuCode || sku.barcode === skuCode || sku.id === skuCode
  );
}
