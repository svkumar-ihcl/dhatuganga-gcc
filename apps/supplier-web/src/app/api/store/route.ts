import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  SupportedVoiceLanguage,
  getStoreDashboardData,
  updateStoreVoicePreferences,
} from "@/lib/storeService";
import { evaluateTdraCompliance } from "@/lib/tdra";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const requestedStoreId = searchParams.get("storeId") ?? undefined;
    const effectiveStoreId =
      auth.session.role === "store_owner"
        ? auth.session.storeId ?? undefined
        : requestedStoreId;
    const data = await getStoreDashboardData(effectiveStoreId);
    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load store data.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      voiceOptIn?: unknown;
      preferredLanguage?: unknown;
    };

    const storeId = String(body.storeId ?? "").trim();
    if (!storeId) {
      return NextResponse.json(
        { error: "storeId is required." },
        { status: 400 }
      );
    }

    const voiceOptIn =
      typeof body.voiceOptIn === "boolean" ? body.voiceOptIn : undefined;

    let preferredLanguage: SupportedVoiceLanguage | undefined;
    if (typeof body.preferredLanguage === "string") {
      if (["en", "ar", "hi", "ml"].includes(body.preferredLanguage)) {
        preferredLanguage = body.preferredLanguage as SupportedVoiceLanguage;
      } else {
        return NextResponse.json(
          { error: "preferredLanguage must be one of en, ar, hi, ml." },
          { status: 400 }
        );
      }
    }

    const store = await updateStoreVoicePreferences({
      storeId,
      voiceOptIn,
      preferredLanguage,
    });

    const tdraStatus = evaluateTdraCompliance({
      storeName: store.name,
      voiceOptIn: store.voiceOptIn,
    });

    return NextResponse.json({ store, tdraStatus });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update store preferences.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
