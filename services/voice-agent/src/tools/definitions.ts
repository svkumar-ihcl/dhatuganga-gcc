import { Type, type FunctionDeclaration } from "@google/genai";

export const CHECK_LOW_STOCK_TOOL_NAME = "check_low_stock";
export const CALCULATE_VOLUME_UPSELL_TOOL_NAME =
  "calculate_supplier_volume_upsell";
export const CONFIRM_REPLENISHMENT_ORDER_TOOL_NAME =
  "confirm_replenishment_order";
export const ADD_TO_WISHLIST_TOOL_NAME = "add_to_wishlist";

export const voiceAgentToolDeclarations: FunctionDeclaration[] = [
  {
    name: CHECK_LOW_STOCK_TOOL_NAME,
    description:
      "Checks a baqala store's current inventory and returns items at or below their reorder threshold, along with AED unit prices and whether a supplier-funded volume promotion is available.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        storeId: {
          type: Type.STRING,
          description:
            "The unique store ID of the baqala (e.g., 'store-dubai-deira-01').",
        },
      },
      required: ["storeId"],
    },
  },
  {
    name: CALCULATE_VOLUME_UPSELL_TOOL_NAME,
    description:
      "Deterministically calculates the exact AED subtotal, supplier-funded volume tier discount, 5% UAE VAT, and grand total for a requested SKU quantity, plus any higher-volume supplier tier upsell (e.g., 80 kg -> 100 kg). Always call this tool instead of doing math.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        skuCode: {
          type: Type.STRING,
          description: "Target SKU code (e.g., 'SUGAR-1KG', 'OIL-1.5L').",
        },
        requestedQty: {
          type: Type.INTEGER,
          description:
            "The quantity the baqala intends to order before considering the volume upsell.",
        },
      },
      required: ["skuCode", "requestedQty"],
    },
  },
  {
    name: CONFIRM_REPLENISHMENT_ORDER_TOOL_NAME,
    description:
      "Confirms a replenishment order and allocates a sequential per-store order number (1001+) via Supabase RPC allocate_store_order_number.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        storeId: {
          type: Type.STRING,
          description: "Store ID placing the order.",
        },
        skuCode: {
          type: Type.STRING,
          description: "SKU code being ordered (e.g., 'SUGAR-1KG').",
        },
        qty: {
          type: Type.INTEGER,
          description: "Confirmed order quantity.",
        },
      },
      required: ["storeId", "skuCode", "qty"],
    },
  },
  {
    name: ADD_TO_WISHLIST_TOOL_NAME,
    description:
      "Saves an out-of-stock or short-stock item request to store_wishlist so the system can call back or notify on WhatsApp once back in stock. Only call after the user confirms.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        storeId: { type: Type.STRING, description: "Store ID." },
        itemName: { type: Type.STRING, description: "Requested item name." },
        requestedQty: { type: Type.NUMBER, description: "Requested quantity." },
        unit: { type: Type.STRING, description: "Unit label (e.g. kg, box)." },
        skuId: { type: Type.STRING, description: "Optional SKU UUID." },
        supplierId: { type: Type.STRING, description: "Optional Supplier UUID." },
        notifyChannel: {
          type: Type.STRING,
          description: "call, whatsapp, or both.",
        },
      },
      required: ["storeId", "itemName", "requestedQty", "unit", "notifyChannel"],
    },
  },
];
