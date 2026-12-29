import { sanitizeForSpeech } from "./speechSanitizer";

export type VoiceGender = "male" | "female";
export type LockedGeminiMaleVoice = "Achird" | "Puck" | "Zubenelgenubi";

// Easy A/B test constant for the warm smiling male voice across all languages.
export const LOCKED_MALE_VOICE_NAME: LockedGeminiMaleVoice = "Achird";

const TTS_TIMEOUT_MS = 15_000;

// Hardcoded locked voice IDs — never switched dynamically by detected language.
const LOCKED_ELEVENLABS_VOICE_IDS: Record<VoiceGender, string> = {
  male: process.env.ELEVENLABS_MALE_VOICE_ID?.trim() || "JBFqnCBsd6RMkjVDRZzb",
  female:
    process.env.ELEVENLABS_FEMALE_VOICE_ID?.trim() || "EXAVITQu4vr4xnSDxMaL",
};

const LOCKED_GEMINI_VOICE_NAMES: Record<VoiceGender, string> = {
  male: LOCKED_MALE_VOICE_NAME,
  female: "Aoede",
};

let cachedVoiceboxProfileId: string | null = null;

export function isVoiceboxConfigured(): boolean {
  const url = process.env.VOICEBOX_URL?.trim();
  return Boolean(url && !url.includes("your-voicebox-url"));
}

interface VoiceboxProfileEntry {
  id?: string;
  profile_id?: string;
  name?: string;
  voice_type?: string;
  preset_engine?: string;
  preset_voice_id?: string;
}

async function resolveVoiceboxProfileId(
  baseUrl: string,
  voiceGender: VoiceGender,
  activeEngine: string,
  apiKey?: string
): Promise<string> {
  const explicitByGender =
    voiceGender === "female"
      ? process.env.VOICEBOX_FEMALE_PROFILE_ID?.trim()
      : process.env.VOICEBOX_MALE_PROFILE_ID?.trim();
  const explicitDefault = process.env.VOICEBOX_PROFILE_ID?.trim();

  if (explicitByGender) return explicitByGender;
  if (explicitDefault) return explicitDefault;
  if (cachedVoiceboxProfileId) return cachedVoiceboxProfileId;

  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetch(`${baseUrl}/profiles`, { headers });
  if (!res.ok) {
    throw new Error(
      `Voicebox /profiles returned HTTP ${res.status}. Set VOICEBOX_PROFILE_ID in .env.`
    );
  }

  const profiles = (await res.json()) as
    | VoiceboxProfileEntry[]
    | { profiles?: VoiceboxProfileEntry[] };

  const list = Array.isArray(profiles) ? profiles : profiles.profiles ?? [];
  const engineLower = activeEngine.toLowerCase();
  const preferred =
    (engineLower
      ? list.find(
          (p) =>
            p.voice_type === "preset" &&
            p.preset_engine?.toLowerCase() === engineLower
        )
      : undefined) ??
    list.find((p) => p.voice_type === "preset") ??
    list[0];

  const firstId = preferred?.id ?? preferred?.profile_id;
  if (!firstId) {
    throw new Error(
      "No Voicebox voice profiles found. Create a voice profile in Voicebox or set VOICEBOX_PROFILE_ID."
    );
  }

  cachedVoiceboxProfileId = String(firstId);
  return cachedVoiceboxProfileId;
}

async function synthesizeWithVoicebox(params: {
  text: string;
  voiceGender: VoiceGender;
}): Promise<{ bytes: Buffer; contentType: string; provider: string }> {
  const baseUrl = process.env.VOICEBOX_URL!.trim().replace(/\/+$/, "");
  const apiKey = process.env.VOICEBOX_API_KEY?.trim();
  const engine = process.env.VOICEBOX_ENGINE?.trim() ?? "";
  const isKokoro = engine.toLowerCase() === "kokoro";

  const profileId = await resolveVoiceboxProfileId(
    baseUrl,
    params.voiceGender,
    engine,
    apiKey
  );

  const instruct = !isKokoro
    ? process.env.VOICEBOX_INSTRUCT?.trim() ||
      "warm, friendly, smiling B2B sales rep"
    : "";

  const payload: Record<string, unknown> = {
    text: params.text,
    profile_id: profileId,
  };
  if (engine) {
    payload.engine = engine;
  }
  if (!isKokoro && instruct) {
    payload.instruct = instruct;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const startMs = Date.now();
  let generationId = "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);

  try {
    const res = await fetch(`${baseUrl}/generate`, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `Voicebox TTS failed (${res.status}): ${errText.slice(0, 200)}`
      );
    }

    const rawContentType =
      res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ||
      "";

    if (rawContentType.startsWith("audio/")) {
      const arrayBuf = await res.arrayBuffer();
      console.log("[voicebox-tts] Completed direct audio:", {
        generationId: null,
        elapsedMs: Date.now() - startMs,
        bytes: arrayBuf.byteLength,
      });
      return {
        bytes: Buffer.from(arrayBuf),
        contentType: rawContentType,
        provider: "voicebox",
      };
    }

    const genJson = (await res.json()) as {
      id?: string;
      generation_id?: string;
      status?: string;
      error?: string;
    };
    generationId = String(genJson.id ?? genJson.generation_id ?? "").trim();
    if (!generationId) {
      throw new Error(
        `Voicebox /generate returned JSON without generation id: ${JSON.stringify(genJson).slice(0, 200)}`
      );
    }

    const authHeaders: Record<string, string> = {};
    if (apiKey) {
      authHeaders.Authorization = `Bearer ${apiKey}`;
    }

    const audioUrl = `${baseUrl}/audio/${encodeURIComponent(generationId)}`;
    const statusUrl = `${baseUrl}/generate/${encodeURIComponent(generationId)}/status`;

    for (let attempt = 0; attempt < 30; attempt++) {
      const audioRes = await fetch(audioUrl, {
        method: "GET",
        headers: authHeaders,
        signal: controller.signal,
      });

      if (audioRes.ok) {
        const audioType =
          audioRes.headers.get("content-type")?.split(";")[0]?.trim() ||
          "audio/wav";
        const audioBuf = await audioRes.arrayBuffer();
        if (audioBuf.byteLength > 0 && !audioType.includes("application/json")) {
          console.log("[voicebox-tts] Completed polled audio:", {
            generationId,
            elapsedMs: Date.now() - startMs,
            attempt: attempt + 1,
            bytes: audioBuf.byteLength,
          });
          return {
            bytes: Buffer.from(audioBuf),
            contentType: audioType,
            provider: "voicebox",
          };
        }
      }

      if (attempt < 29) {
        const statusRes = await fetch(statusUrl, {
          method: "GET",
          headers: authHeaders,
          signal: controller.signal,
        }).catch(() => null);

        if (statusRes?.ok) {
          const stJson = (await statusRes.json().catch(() => ({}))) as {
            status?: string;
            error?: string;
          };
          const st = String(stJson.status ?? "").toLowerCase();
          if (st === "failed" || st === "error") {
            throw new Error(
              `Voicebox generation ${generationId} failed: ${stJson.error ?? st}`
            );
          }
        }

        await new Promise((r) => setTimeout(r, 750));
      }
    }

    throw new Error(
      `Voicebox audio for generation ${generationId} was not ready in time.`
    );
  } catch (err) {
    console.error("[voicebox-tts] Failed or aborted:", {
      generationId: generationId || null,
      elapsedMs: Date.now() - startMs,
      aborted: err instanceof Error && err.name === "AbortError",
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wraps raw 16-bit signed little-endian PCM bytes in a standard 44-byte RIFF/WAV header
 * so Web Audio API (AudioContext.decodeAudioData) can decode Gemini's PCM output directly.
 */
function wrapPcmAsWav(pcmBytes: Buffer, sampleRate = 24000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBytes.length;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBytes]);
}

async function synthesizeWithElevenLabs(params: {
  apiKey: string;
  text: string;
  voiceGender: VoiceGender;
}): Promise<{ bytes: Buffer; contentType: string; provider: string }> {
  const voiceId = LOCKED_ELEVENLABS_VOICE_IDS[params.voiceGender];
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    voiceId
  )}?output_format=mp3_44100_128`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": params.apiKey,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        text: params.text,
        model_id: "eleven_flash_v2_5",
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`ElevenLabs TTS failed (${res.status}): ${errText}`);
    }

    const arrayBuf = await res.arrayBuffer();
    return {
      bytes: Buffer.from(arrayBuf),
      contentType: "audio/mpeg",
      provider: "elevenlabs-flash-v2.5",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithGeminiTts(params: {
  apiKey: string;
  text: string;
  voiceGender: VoiceGender;
}): Promise<{ bytes: Buffer; contentType: string; provider: string }> {
  const voiceName = LOCKED_GEMINI_VOICE_NAMES[params.voiceGender];
  const modelsToTry = [
    process.env.GEMINI_TTS_MODEL?.trim() || "gemini-3.8-flash-lite-tts",
    "gemini-3.8-flash-lite-tts",
    "gemini-3.8-flash-tts",
    "gemini-2.5-flash-preview-tts",
  ].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);

  let lastError = "Gemini TTS unavailable.";

  for (const model of modelsToTry) {
    const startMs = Date.now();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      params.apiKey
    )}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Speak warmly, naturally, and friendly like a helpful neighborhood distributor rep in one consistent speaker voice: ${params.text}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
          },
        }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        if (res.status === 429 || res.status === 503) {
          console.warn(
            `[tts] Gemini TTS (${model}) rate-limited/busy (HTTP ${res.status}): ${errBody.slice(0, 200)}`
          );
          lastError = `TTS_RATE_LIMIT_${res.status}`;
          continue;
        }
        console.warn(
          `[tts] Gemini TTS (${model}) returned HTTP ${res.status}: ${errBody.slice(0, 200)}`
        );
        lastError = `Gemini TTS (${model}) returned HTTP ${res.status}`;
        continue;
      }

      const json = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };

      const inlineData = json.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData?.data
      )?.inlineData;

      if (!inlineData?.data) {
        lastError = `Gemini TTS (${model}) returned no audio data.`;
        continue;
      }

      const rawBytes = Buffer.from(inlineData.data, "base64");
      const mimeType = (inlineData.mimeType ?? "audio/L16;rate=24000").toLowerCase();

      if (mimeType.includes("l16") || mimeType.includes("pcm")) {
        const rateMatch = mimeType.match(/rate=(\d+)/);
        const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
        const wavBytes = wrapPcmAsWav(rawBytes, sampleRate);
        console.log("[gemini-tts] Completed:", {
          model,
          voiceName,
          elapsedMs: Date.now() - startMs,
          bytes: wavBytes.byteLength,
        });
        return {
          bytes: wavBytes,
          contentType: "audio/wav",
          provider: "gemini-tts",
        };
      }

      console.log("[gemini-tts] Completed:", {
        model,
        voiceName,
        elapsedMs: Date.now() - startMs,
        bytes: rawBytes.byteLength,
      });
      return {
        bytes: rawBytes,
        contentType: mimeType.split(";")[0] || "audio/wav",
        provider: "gemini-tts",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

export async function synthesizeNeuralSpeech(params: {
  text: string;
  voiceGender: VoiceGender;
}): Promise<{ bytes: Buffer; contentType: string; provider: string }> {
  const cleanText = sanitizeForSpeech(params.text);
  if (!cleanText) {
    throw new Error("Text for speech synthesis is empty.");
  }

  const providerPref = process.env.TTS_PROVIDER?.trim().toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const hasGeminiKey = Boolean(
    geminiKey && !geminiKey.includes("your-gemini-api-key")
  );

  // 1. Explicit Gemini Paid TTS (or when VOICEBOX_URL is unset and Gemini is available)
  if (providerPref === "gemini") {
    if (!hasGeminiKey) {
      throw new Error("GEMINI_API_KEY is not configured for Gemini TTS.");
    }
    return synthesizeWithGeminiTts({
      apiKey: geminiKey!,
      text: cleanText,
      voiceGender: params.voiceGender,
    });
  }

  // 2. Optional Voicebox (only when VOICEBOX_URL is set and provider is not forced to gemini/elevenlabs)
  if (
    (providerPref === "voicebox" || !providerPref) &&
    isVoiceboxConfigured()
  ) {
    try {
      return await synthesizeWithVoicebox({
        text: cleanText,
        voiceGender: params.voiceGender,
      });
    } catch (err) {
      console.warn("[tts] Voicebox error, checking fallback providers:", err);
      if (providerPref === "voicebox") {
        throw err;
      }
    }
  }

  // 3. ElevenLabs Flash v2.5 (if configured).
  const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (elevenLabsKey) {
    try {
      return await synthesizeWithElevenLabs({
        apiKey: elevenLabsKey,
        text: cleanText,
        voiceGender: params.voiceGender,
      });
    } catch (err) {
      console.warn("[tts] ElevenLabs fallback to Gemini TTS:", err);
    }
  }

  // 4. Gemini Paid TTS primary fallback when VOICEBOX_URL is unset.
  if (!hasGeminiKey) {
    throw new Error(
      "No neural TTS provider configured (set GEMINI_API_KEY, ELEVENLABS_API_KEY, or VOICEBOX_URL)."
    );
  }

  return synthesizeWithGeminiTts({
    apiKey: geminiKey!,
    text: cleanText,
    voiceGender: params.voiceGender,
  });
}
