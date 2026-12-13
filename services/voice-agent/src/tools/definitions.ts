import { Type, type FunctionDeclaration } from "@google/genai";

export const CHECK_LOW_STOCK_TOOL_NAME = "check_low_stock";
export const CALCULATE_VOLUME_UPSELL_TOOL_NAME =
  "calculate_supplier_volume_upsell";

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
];
