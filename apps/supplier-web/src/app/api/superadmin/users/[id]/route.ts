import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
    }

    const userPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body.fullName === "string") userPatch.full_name = body.fullName.trim();
    if (typeof body.email === "string") userPatch.email = body.email.trim().toLowerCase();
    if (typeof body.phoneE164 === "string") userPatch.phone_e164 = body.phoneE164.trim();
    if (typeof body.role === "string") userPatch.role = body.role.trim();
    if (typeof body.preferredCodeSwitch === "string") {
      userPatch.preferred_code_switch = body.preferredCodeSwitch.trim();
    }
    if (typeof body.active === "boolean") userPatch.active = body.active;
    if (body.storeId !== undefined) {
      userPatch.store_id = body.storeId ? String(body.storeId) : null;
    }

    const { data: updatedUser, error: uErr } = await supabase
      .from("app_users")
      .update(userPatch)
      .eq("id", context.params.id)
      .select(
        "id, email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active, created_at, stores(id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number)"
      )
      .single();

    if (uErr || !updatedUser) {
      throw uErr ?? new Error("User not found.");
    }

    // Update linked store fields if provided
    if (updatedUser.store_id) {
      const storePatch: Record<string, unknown> = {};
      if (typeof body.storeName === "string" && body.storeName.trim()) {
        storePatch.name = body.storeName.trim();
      }
      if (typeof body.emirate === "string" && body.emirate.trim()) {
        storePatch.emirate = body.emirate.trim();
      }
      if (typeof body.area === "string" && body.area.trim()) {
        storePatch.area = body.area.trim();
      }
      if (body.startingOrderNumber !== undefined) {
        const nextNum = Math.round(Number(body.startingOrderNumber));
        if (Number.isFinite(nextNum) && nextNum >= 1001) {
          storePatch.next_order_number = nextNum;
        }
      }

      if (Object.keys(storePatch).length > 0) {
        await supabase
          .from("stores")
          .update(storePatch)
          .eq("id", updatedUser.store_id);
      }
    }

    return NextResponse.json({ user: updatedUser });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update user.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (session.userId === context.params.id) {
    return NextResponse.json(
      { error: "Cannot delete the currently logged-in superadmin." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { error } = await supabase
    .from("app_users")
    .delete()
    .eq("id", context.params.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
