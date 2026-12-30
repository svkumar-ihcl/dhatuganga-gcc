import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export interface OcrInventoryCandidate {
  nameEn: string;
  brand: string;
  unitLabel: string;
  currentStockQty: number;
  unitPriceAed: number;
  avgDailySalesQty: number;
}

export interface OcrOfferCandidate {
  skuName: string;
  promoType: "VOLUME_TIER" | "NEW_BRAND_BONUS";
  triggerMinQty: number;
  targetPromoQty: number;
  discountPct: number;
  pitchHintEn: string;
  expiresAt: string;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey.includes("your-gemini-api-key")) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured." },
        { status: 500 }
      );
    }

    let entityType: "inventory" | "offers" = "inventory";
    let base64Data = "";
    let mimeType = "image/jpeg";

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      entityType = formData.get("type") === "offers" ? "offers" : "inventory";
      const file = formData.get("file");
      if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
        return NextResponse.json(
          { error: "Image file is required." },
          { status: 400 }
        );
      }
      const f = file as File;
      mimeType = f.type || "image/jpeg";
      const buf = Buffer.from(await f.arrayBuffer());
      base64Data = buf.toString("base64");
    } else {
      const body = (await request.json()) as {
        type?: string;
        imageBase64?: string;
        mimeType?: string;
      };
      entityType = body.type === "offers" ? "offers" : "inventory";
      const rawB64 = String(body.imageBase64 ?? "").trim();
      const dataUrlMatch = rawB64.match(/^data:([^;]+);base64,(.+)$/);
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1];
        base64Data = dataUrlMatch[2];
      } else {
        mimeType = body.mimeType || "image/jpeg";
        base64Data = rawB64;
      }
    }

    if (!base64Data) {
      return NextResponse.json(
        { error: "No image data provided." },
        { status: 400 }
      );
    }

    const prompt =
      entityType === "offers"
        ? `Extract all supplier promotions, volume discounts, or offers visible in this image (price list, invoice, flyer, or handwritten note). Return ONLY valid JSON with shape {"rows":[{"skuName":"string","promoType":"VOLUME_TIER or NEW_BRAND_BONUS","triggerMinQty":number,"targetPromoQty":number,"discountPct":number,"pitchHintEn":"string","expiresAt":"YYYY-MM-DD or empty string"}]}.`
        : `Extract all grocery/baqala stock items, materials, quantities, and unit prices visible in this image (stock sheet, invoice, or handwritten note). Return ONLY valid JSON with shape {"rows":[{"nameEn":"string","brand":"string","unitLabel":"kg|bottle|pack|carton|bag|unit","currentStockQty":number,"unitPriceAed":number,"avgDailySalesQty":number}]}.`;

    const modelsToTry = [
      process.env.GEMINI_SIM_MODEL?.trim(),
      "gemini-3.5-flash-lite",
      "gemini-3-flash-preview",
      "gemini-2.5-flash",
    ].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);

    let extractedText = "";
    let lastError = "Gemini Vision OCR failed.";

    for (const model of modelsToTry) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        lastError = `Gemini Vision (${model}) returned HTTP ${res.status}: ${errBody.slice(0, 180)}`;
        continue;
      }

      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      extractedText =
        json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
      if (extractedText) break;
    }

    if (!extractedText) {
      return NextResponse.json({ error: lastError }, { status: 502 });
    }

    const cleanedJsonText = extractedText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanedJsonText) as {
      rows?: Array<Record<string, unknown>>;
    };
    const rawRows = Array.isArray(parsed.rows) ? parsed.rows : [];

    // Return for human review & inline editing — NEVER auto-commit to database.
    if (entityType === "offers") {
      const rows: OcrOfferCandidate[] = rawRows.map((r) => ({
        skuName: String(r.skuName ?? "Offer Item").trim(),
        promoType:
          String(r.promoType ?? "").toUpperCase() === "NEW_BRAND_BONUS"
            ? "NEW_BRAND_BONUS"
            : "VOLUME_TIER",
        triggerMinQty: Math.max(1, Number(r.triggerMinQty ?? 1)),
        targetPromoQty: Math.max(1, Number(r.targetPromoQty ?? 10)),
        discountPct: Math.min(80, Math.max(1, Number(r.discountPct ?? 5))),
        pitchHintEn: String(r.pitchHintEn ?? "").trim(),
        expiresAt: String(r.expiresAt ?? "").trim(),
      }));
      return NextResponse.json({ type: "offers", rows });
    }

    const rows: OcrInventoryCandidate[] = rawRows.map((r) => ({
      nameEn: String(r.nameEn ?? "Material").trim(),
      brand: String(r.brand ?? "Store Brand").trim(),
      unitLabel: String(r.unitLabel ?? "unit").trim() || "unit",
      currentStockQty: Math.max(0, Number(r.currentStockQty ?? 0)),
      unitPriceAed: Math.max(0, Number(r.unitPriceAed ?? 0)),
      avgDailySalesQty: Math.max(0.5, Number(r.avgDailySalesQty ?? 1)),
    }));

    return NextResponse.json({ type: "inventory", rows });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Smart OCR failed.",
      },
      { status: 500 }
    );
  }
}
