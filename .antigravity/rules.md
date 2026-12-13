# GCC B2B Grocery Platform — Engineering & Compliance Rules

These rules apply across the entire `gcc-grocery-mvp` workspace (`/apps/supplier-web`, `/services/voice-agent`, and any shared packages).

## 1. Currency: AED Only
- All monetary values (unit prices, supplier-funded discounts, VAT, subtotals, and grand totals) MUST be denominated in **AED** (UAE Dirhams).
- Never store or display USD/EUR/SAR as a fallback in UAE baqala flows.
- Perform monetary arithmetic in integer **fils** (`1 AED = 100 fils`) or deterministic half-up rounding to 2 decimal places inside backend TypeScript functions.

## 2. Tax: 5% UAE VAT
- Standard UAE Value Added Tax is **5%** (`VAT_RATE = 0.05`).
- VAT MUST be calculated on the **net discounted subtotal** (after applying supplier volume tier or cross-sell discounts), never on the pre-discount gross amount.
- Always return explicit itemized fields from backend pricing functions: `grossSubtotalAed`, `discountAed`, `netSubtotalAed`, `vatAed`, and `totalAed`.

## 3. Zero LLM Math
- The Gemini Live voice agent and any other LLM prompt/completion MUST **NEVER** calculate, estimate, or round prices, discount amounts, savings, VAT, or order totals.
- All financial and quantity upsell calculations MUST be executed by deterministic backend functions (e.g., `calculateSupplierVolumeUpsell` in `/services/voice-agent` and `calculateTierPromotionImpact` in `/apps/supplier-web`).
- The LLM's system instructions must require calling the backend tool functions for every quote and speaking back **only** the exact numbers returned in the tool response.

## 4. UAE TDRA Calling Compliance (09:00–18:00 GST)
- Outbound or proactive voice calls to baqala store owners are permitted **ONLY** when:
  1. The store has an explicit, verified opt-in (`tdraOptIn === true`).
  2. The current wall-clock time in **GST (`Asia/Dubai`, `UTC+4`)** is strictly within **09:00 inclusive to 18:00 exclusive** (`09:00 <= localTime < 18:00`).
- Every outbound call initiator or Gemini Live proactive session starter MUST invoke the backend `assertTdraCallingAllowed()` guard before opening a telephony or Gemini Live session.
- Never bypass or mock away the TDRA guard in production code paths.
