import { loadEnv } from "./config/env.js";
import { checkTdraCallingEligibility } from "./config/tdraGuard.js";
import { getStoreProfile } from "./data/inventoryRepository.js";
import { startOutboundVoiceSession } from "./gemini/liveClient.js";
import { dispatchToolCall } from "./tools/handlers.js";

export {
  checkTdraCallingEligibility,
  assertTdraCallingAllowed,
  TdraComplianceError,
} from "./config/tdraGuard.js";
export {
  calculateLinePricingAed,
  calculateSupplierVolumeUpsellPricing,
} from "./pricing/calculator.js";
export { dispatchToolCall } from "./tools/handlers.js";
export { startOutboundVoiceSession } from "./gemini/liveClient.js";
export { sanitizeForSpeech } from "./gemini/speechSanitizer.js";

async function runSelfCheck() {
  console.log("=== GCC Baqala Voice Agent — Deterministic Self-Check ===");

  // 1. TDRA Calling Hours Check (09:00-18:00 GST)
  const optedInStore = await getStoreProfile("store-dubai-deira-01");
  const optedOutStore = await getStoreProfile("store-dubai-no-optin-03");

  if (!optedInStore || !optedOutStore) {
    throw new Error("Seed stores failed to load.");
  }

  // 10:30 GST = 06:30 UTC
  const validGstTime = new Date("2026-12-13T06:30:00.000Z");
  // 21:00 GST = 17:00 UTC
  const outsideHoursGstTime = new Date("2026-12-13T17:00:00.000Z");

  const allowedCheck = checkTdraCallingEligibility(optedInStore, validGstTime);
  const afterHoursCheck = checkTdraCallingEligibility(
    optedInStore,
    outsideHoursGstTime
  );
  const noOptInCheck = checkTdraCallingEligibility(optedOutStore, validGstTime);

  console.log("1) TDRA Check (10:30 GST, opted-in):", allowedCheck);
  console.log("2) TDRA Check (21:00 GST, opted-in):", afterHoursCheck);
  console.log("3) TDRA Check (10:30 GST, no opt-in):", noOptInCheck);

  if (!allowedCheck.allowed || afterHoursCheck.allowed || noOptInCheck.allowed) {
    throw new Error("TDRA guard assertion failed.");
  }

  // 2. Low-Stock Tool Check
  const lowStockResult = await dispatchToolCall("check_low_stock", {
    storeId: "store-dubai-deira-01",
  });
  console.log(
    "4) check_low_stock output:",
    JSON.stringify(lowStockResult, null, 2)
  );

  // 3. Deterministic Supplier Volume Upsell Tool Check (80 kg -> 100 kg Sugar)
  const upsellResult = await dispatchToolCall(
    "calculate_supplier_volume_upsell",
    {
      skuCode: "SUGAR-1KG",
      requestedQty: 80,
    }
  );
  console.log(
    "5) calculate_supplier_volume_upsell output:",
    JSON.stringify(upsellResult, null, 2)
  );
}

async function main() {
  if (process.argv.includes("--self-check")) {
    await runSelfCheck();
    return;
  }

  const env = loadEnv();
  const storeId = process.argv[2] ?? "store-dubai-deira-01";

  if (!env.geminiApiKey) {
    console.log(
      "[voice-agent] GEMINI_API_KEY is not configured; running deterministic tool self-check instead."
    );
    await runSelfCheck();
    return;
  }

  const { session, store } = await startOutboundVoiceSession({ storeId });
  session.sendClientContent({
    turns: [
      {
        role: "user",
        parts: [
          {
            text: `Check low stock for ${store.storeId} and propose any supplier volume upsell in AED including 5% UAE VAT.`,
          },
        ],
      },
    ],
    turnComplete: true,
  });
}

const isEntryPoint =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop() ?? "");

if (isEntryPoint) {
  main().catch((err) => {
    console.error("[voice-agent] Fatal error:", err);
    process.exit(1);
  });
}
