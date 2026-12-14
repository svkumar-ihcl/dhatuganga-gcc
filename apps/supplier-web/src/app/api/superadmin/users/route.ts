import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

function codeSwitchToLanguage(codeSwitch: string): string {
  switch (codeSwitch) {
    case "arabic_english":
    case "ar":
      return "ar";
    case "manglish":
    case "ml":
      return "ml";
    case "english":
    case "en":
      return "en";
    default:
      return "hi";
  }
}

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden: superadmin required" }, { status: 403 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const [{ data: users, error: uErr }, { data: stores, error: sErr }] =
    await Promise.all([
      supabase
        .from("app_users")
        .select(
          "id, email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active, created_at, stores(id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number)"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("stores")
        .select(
          "id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number"
        )
        .order("name", { ascending: true }),
    ]);

  if (uErr) {
    return NextResponse.json({ error: uErr.message }, { status: 500 });
  }
  if (sErr) {
    return NextResponse.json({ error: sErr.message }, { status: 500 });
  }

  return NextResponse.json({ users: users ?? [], stores: stores ?? [] });
}

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden: superadmin required" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.fullName ?? "").trim();
    const phoneE164 = String(body.phoneE164 ?? "").trim() || "+971500000000";
    const role = String(body.role ?? "store_owner");
    const preferredCodeSwitch = String(
      body.preferredCodeSwitch ?? "hinglish"
    ).trim();

    if (!email || !fullName) {
      return NextResponse.json(
        { error: "email and fullName are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase not configured" },
        { status: 500 }
      );
    }

    let storeId: string | null = body.storeId ? String(body.storeId) : null;

    if (role === "store_owner" && !storeId) {
      const storeName = String(body.storeName ?? "").trim();
      const emirate = String(body.emirate ?? "Dubai").trim();
      const area = String(body.area ?? "Deira").trim();
      const startingOrderNumber = Math.max(
        1001,
        Math.round(Number(body.startingOrderNumber ?? 1001))
      );

      if (!storeName) {
        return NextResponse.json(
          { error: "storeName is required when creating a new store_owner." },
          { status: 400 }
        );
      }

      const { data: createdStore, error: storeErr } = await supabase
        .from("stores")
        .insert({
          name: storeName,
          owner_name: fullName,
          emirate,
          area,
          phone_e164: phoneE164,
          preferred_language: codeSwitchToLanguage(preferredCodeSwitch),
          voice_opt_in: true,
          preferred_call_start: "09:00:00",
          preferred_call_end: "18:00:00",
          next_order_number: startingOrderNumber,
        })
        .select("*")
        .single();

      if (storeErr || !createdStore) {
        throw storeErr ?? new Error("Failed to create linked store.");
      }
      storeId = String(createdStore.id);
    }

    const { data: createdUser, error: userErr } = await supabase
      .from("app_users")
      .insert({
        email,
        full_name: fullName,
        phone_e164: phoneE164,
        role,
        store_id: storeId,
        preferred_code_switch: preferredCodeSwitch,
        active: true,
      })
      .select(
        "id, email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active, created_at, stores(id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number)"
      )
      .single();

    if (userErr || !createdUser) {
      throw userErr ?? new Error("Failed to create user.");
    }

    return NextResponse.json({ user: createdUser }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null
        ? JSON.stringify(err)
        : "Failed to create user.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
