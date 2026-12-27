import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";
import WebSocket from "ws";
import { loadEnv } from "../config/env.js";
import { assertTdraCallingAllowed } from "../config/tdraGuard.js";
import { getStoreProfile } from "../data/inventoryRepository.js";
import { voiceAgentToolDeclarations } from "../tools/definitions.js";
import { dispatchToolCall } from "../tools/handlers.js";
import { buildVoiceAgentSystemInstruction } from "./systemInstruction.js";

// Node 18 does not expose global WebSocket natively; provide `ws` for Gemini Live.
if (typeof globalThis.WebSocket === "undefined") {
  globalThis.WebSocket = WebSocket as unknown as typeof globalThis.WebSocket;
}

export type LockedGeminiMaleVoice = "Achird" | "Puck" | "Zubenelgenubi";
export const LOCKED_LIVE_VOICE_NAME: LockedGeminiMaleVoice = "Achird";

export interface StartVoiceSessionOptions {
  storeId: string;
  now?: Date;
  onServerMessage?: (message: LiveServerMessage) => void;
  onError?: (error: unknown) => void;
  onClose?: () => void;
}

/**
 * Starts an outbound Gemini Live voice session after verifying UAE TDRA
 * opt-in consent and 09:00-18:00 GST calling hours.
 */
export async function startOutboundVoiceSession(
  options: StartVoiceSessionOptions
) {
  const store = await getStoreProfile(options.storeId);
  if (!store) {
    throw new Error(`Cannot start voice session: unknown store '${options.storeId}'.`);
  }

  // Mandatory UAE TDRA compliance check before opening Gemini Live.
  const tdraCheck = assertTdraCallingAllowed(store, options.now);

  const env = loadEnv();
  if (!env.geminiApiKey) {
    throw new Error(
      "GEMINI_API_KEY is missing or still set to placeholder in .env."
    );
  }

  const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });

  const session = await ai.live.connect({
    model: env.geminiLiveModel,
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: LOCKED_LIVE_VOICE_NAME,
          },
        },
      },
      systemInstruction: {
        parts: [{ text: buildVoiceAgentSystemInstruction(store) }],
      },
      tools: [{ functionDeclarations: voiceAgentToolDeclarations }],
    },
    callbacks: {
      onopen: () => {
        console.log(
          `[voice-agent] Gemini Live session opened for ${store.storeName} (${tdraCheck.gstTimestamp})`
        );
      },
      onmessage: async (message: LiveServerMessage) => {
        options.onServerMessage?.(message);

        const toolCalls = message.toolCall?.functionCalls;
        if (!toolCalls || toolCalls.length === 0) {
          return;
        }

        const functionResponses = await Promise.all(
          toolCalls.map(async (call) => {
            const callName = call.name ?? "";
            const result = await dispatchToolCall(
              callName,
              call.args as Record<string, unknown> | undefined
            );
            return {
              id: call.id,
              name: callName,
              response: { output: result },
            };
          })
        );

        session.sendToolResponse({ functionResponses });
      },
      onerror: (err: unknown) => {
        console.error("[voice-agent] Gemini Live error:", err);
        options.onError?.(err);
      },
      onclose: () => {
        console.log("[voice-agent] Gemini Live session closed.");
        options.onClose?.();
      },
    },
  });

  return { session, store, tdraCheck };
}
