import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  type CreateOrderItemRequest,
  type SupportedVoiceLanguage,
  getStoreDashboardData,
} from "@/lib/storeService";
import { evaluateTdraCompliance } from "@/lib/tdra";
import { LOCKED_MALE_VOICE_NAME, isVoiceboxConfigured } from "@/lib/ttsEngine";
import { GEMINI_TOOLS, buildSystemInstruction } from "@/lib/voiceSimEngine";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      language?: SupportedVoiceLanguage;
      overrideGstHour?: number | null;
      cart?: CreateOrderItemRequest[];
      voiceGender?: string;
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
        : "hi";

    const storeData = await getStoreDashboardData(storeId);
    const tdraStatus = evaluateTdraCompliance({
      storeName: storeData.selectedStore.name,
      voiceOptIn: storeData.selectedStore.voiceOptIn,
      overrideGstHour: body.overrideGstHour ?? null,
    });

    if (!tdraStatus.allowed) {
      return NextResponse.json(
        { error: tdraStatus.reason, tdraStatus },
        { status: 403 }
      );
    }

    const providerPref = process.env.TTS_PROVIDER?.trim().toLowerCase();

    // When TTS_PROVIDER=gemini or Voicebox is configured, route voice turns through /api/voice-sim -> POST /api/tts.
    if (providerPref === "gemini") {
      return NextResponse.json({
        useServerTts: true,
        provider: "gemini",
        tdraStatus,
      });
    }

    if (isVoiceboxConfigured()) {
      return NextResponse.json({
        useServerTts: true,
        provider: "voicebox",
        tdraStatus,
      });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey.includes("your-gemini-api-key")) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured." },
        { status: 500 }
      );
    }

    const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const tokenRes = await fetch(
      `https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uses: 1,
          expireTime,
        }),
      }
    );

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => "");
      console.error("[voice-token] Ephemeral token error:", {
        status: tokenRes.status,
        body: errBody.slice(0, 400),
      });
      return NextResponse.json(
        {
          error: `Could not mint Gemini Live ephemeral token (HTTP ${tokenRes.status}).`,
        },
        { status: 502 }
      );
    }

    const tokenJson = (await tokenRes.json()) as { name?: string };
    const token = tokenJson.name?.trim();
    if (!token) {
      return NextResponse.json(
        { error: "Gemini Live auth_tokens response missing token name." },
        { status: 502 }
      );
    }

    const rawModel =
      process.env.GEMINI_LIVE_MODEL?.trim() ||
      "models/gemini-2.5-flash-native-audio-latest";
    const model = rawModel.startsWith("models/")
      ? rawModel
      : `models/${rawModel}`;

    const voiceName =
      body.voiceGender === "female" ? "Aoede" : LOCKED_MALE_VOICE_NAME;

    const cartItems: CreateOrderItemRequest[] = Array.isArray(body.cart)
      ? body.cart.map((c) => ({
          skuId: String(c.skuId ?? ""),
          qty: Number(c.qty ?? 0),
          promotionId: c.promotionId ? String(c.promotionId) : null,
        }))
      : [];

    const systemInstruction = buildSystemInstruction(
      storeData,
      language,
      cartItems,
      true
    );

    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
      token
    )}`;

    return NextResponse.json({
      wsUrl,
      model,
      voiceName,
      systemInstruction,
      tools: GEMINI_TOOLS,
      tdraStatus,
    });
  } catch (err) {
    console.error("[voice-token] Error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to initialize Gemini Live session.",
      },
      { status: 500 }
    );
  }
}
