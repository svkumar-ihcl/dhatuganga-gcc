import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { formatAed } from "@/lib/pricing";
import {
  CreateOrderItemRequest,
  StoreOrderView,
  SupportedVoiceLanguage,
  getStoreDashboardData,
} from "@/lib/storeService";
import { sanitizeForSpeech } from "@/lib/speechSanitizer";
import { synthesizeNeuralSpeech, type VoiceGender } from "@/lib/ttsEngine";
import { evaluateTdraCompliance } from "@/lib/tdra";
import { type StoreWishlistItem } from "@/lib/wishlistService";
import {
  type ChatTurnInput,
  GEMINI_TOOLS,
  type ToolTraceEntry,
  buildCurrentCartSnapshot,
  buildSystemInstruction,
  detectCustomerCodeSwitchLanguage,
  executeSimTool,
} from "@/lib/voiceSimEngine";

export const dynamic = "force-dynamic";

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

    const rawHistory = Array.isArray(body.messages) ? body.messages : [];
    const cleanedHistory = rawHistory.filter((m) => {
      const text = String(m.text ?? "").trim();
      return text.length > 0 && !text.startsWith("Error:");
    });
    const isInitialCallTurn = cleanedHistory.length === 0;
    const activeLanguage = detectCustomerCodeSwitchLanguage(
      cleanedHistory,
      language
    );

    // Sanitize turns so Gemini never receives consecutive duplicate roles or a trailing model turn (HTTP 400).
    const contents: Array<{
      role: "user" | "model";
      parts: Array<Record<string, unknown>>;
    }> = [];
    for (const m of cleanedHistory) {
      const role: "user" | "model" = m.role === "assistant" ? "model" : "user";
      const text = String(m.text ?? "").trim();
      if (contents.length === 0 && role === "model") {
        continue; // drop orphan leading model turn
      }
      const prev = contents[contents.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text = `${String(prev.parts[0].text ?? "")}\n${text}`;
      } else {
        contents.push({ role, parts: [{ text }] });
      }
    }

    if (contents.length === 0) {
      contents.push({
        role: "user",
        parts: [
          {
            text: "Start the outbound replenishment call now with the bilingual Hindi and Arabic greeting mixed with English, check our low stock, quote exact AED plus 5 percent VAT totals, and pitch any volume tier or new brand cross sell offer.",
          },
        ],
      });
    } else if (contents[contents.length - 1].role === "model") {
      contents.push({
        role: "user",
        parts: [
          {
            text: "Please re-check our current low stock and active supplier promotions, and suggest 1 smart replenishment item.",
          },
        ],
      });
    }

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

            if (body.includeAudio === true && sanitizedReply) {
              try {
                const audio = await Promise.race([
                  synthesizeNeuralSpeech({
                    text: sanitizedReply,
                    voiceGender,
                  }),
                  new Promise<never>((_, reject) =>
                    setTimeout(
                      () => reject(new Error("Inline TTS exceeded 9.5s budget")),
                      9_500
                    )
                  ),
                ]);
                sendEvent("audio", {
                  audioBase64: audio.bytes.toString("base64"),
                  contentType: audio.contentType,
                  provider: audio.provider,
                });
              } catch (ttsErr) {
                console.warn(
                  "[voice-sim] Non-blocking TTS fallback:",
                  ttsErr instanceof Error ? ttsErr.message : ttsErr
                );
                sendEvent("audio_fallback", {
                  reason:
                    ttsErr instanceof Error
                      ? ttsErr.message
                      : "Neural audio temporarily unavailable.",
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

