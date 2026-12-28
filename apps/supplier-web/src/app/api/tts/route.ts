import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { synthesizeNeuralSpeech, type VoiceGender } from "@/lib/ttsEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      text?: string;
      voiceGender?: string;
    };

    const voiceGender: VoiceGender =
      body.voiceGender === "female" ? "female" : "male";

    const audio = await synthesizeNeuralSpeech({
      text: String(body.text ?? ""),
      voiceGender,
    });

    return new NextResponse(new Uint8Array(audio.bytes), {
      status: 200,
      headers: {
        "Content-Type": audio.contentType,
        "Cache-Control": "no-store",
        "X-TTS-Provider": audio.provider,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Neural TTS generation failed.";
    const status = message.includes("empty")
      ? 400
      : message.includes("configured")
        ? 503
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
