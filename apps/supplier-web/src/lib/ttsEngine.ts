import { sanitizeForSpeech } from "./speechSanitizer";

export type VoiceGender = "male" | "female";

const TTS_TIMEOUT_MS = 12_000;

// Hardcoded locked voice IDs — never switched dynamically by detected language.
const LOCKED_ELEVENLABS_VOICE_IDS: Record<VoiceGender, string> = {
  male: process.env.ELEVENLABS_MALE_VOICE_ID?.trim() || "JBFqnCBsd6RMkjVDRZzb",
  female:
    process.env.ELEVENLABS_FEMALE_VOICE_ID?.trim() || "EXAVITQu4vr4xnSDxMaL",
};

export type LockedGeminiMaleVoice = "Achird" | "Puck" | "Zubenelgenubi";

// Easy A/B test constant for the warm smiling male voice across all languages.
export const LOCKED_MALE_VOICE_NAME: LockedGeminiMaleVoice = "Achird";

const LOCKED_GEMINI_VOICE_NAMES: Record<VoiceGender, string> = {
  male: LOCKED_MALE_VOICE_NAME,
  female: "Aoede",
};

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
  const timer = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);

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
    process.env.GEMINI_TTS_MODEL?.trim(),
    "gemini-2.5-flash-preview-tts",
  ].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);

  let lastError = "Gemini TTS unavailable.";

  for (const model of modelsToTry) {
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
                  // Keep the exact same speaker instruction without language switching hints
                  text: `Read aloud warmly and naturally in one consistent speaker voice: ${params.text}`,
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
        return {
          bytes: wrapPcmAsWav(rawBytes, sampleRate),
          contentType: "audio/wav",
          provider: "gemini-tts",
        };
      }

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

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey || geminiKey.includes("your-gemini-api-key")) {
    throw new Error("No neural TTS API key configured.");
  }

  return synthesizeWithGeminiTts({
    apiKey: geminiKey,
    text: cleanText,
    voiceGender: params.voiceGender,
  });
}
