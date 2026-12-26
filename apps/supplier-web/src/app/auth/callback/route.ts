import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import {
  type AppUserRole,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

function getRoleRedirectPath(role: AppUserRole): string {
  if (role === "superadmin") return "/superadmin";
  if (role === "supplier") return "/supplier";
  return "/admin";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next");

  if (!code) {
    return NextResponse.redirect(`${origin}/?authError=missing_code`);
  }

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim();
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.redirect(`${origin}/?authError=supabase_not_configured`);
  }

  const authClient = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await authClient.auth.exchangeCodeForSession(code);

  if (error || !data.user?.email) {
    const errMsg = encodeURIComponent(
      error?.message ?? "Email verification failed."
    );
    return NextResponse.redirect(`${origin}/?authError=${errMsg}`);
  }

  const authUser = data.user;
  const email = authUser.email!.trim().toLowerCase();
  const supabaseAdmin = getSupabaseAdminClient();

  if (!supabaseAdmin) {
    return NextResponse.redirect(`${origin}/`);
  }

  // Look up existing app_users record by id or email
  let { data: appUser } = await supabaseAdmin
    .from("app_users")
    .select("*")
    .eq("id", authUser.id)
    .maybeSingle();

  if (!appUser) {
    const byEmail = await supabaseAdmin
      .from("app_users")
      .select("*")
      .ilike("email", email)
      .maybeSingle();
    appUser = byEmail.data;
  }

  // Auto-provision app_users record on first verified login if missing
  if (!appUser) {
    const metaRoleRaw = String(
      authUser.user_metadata?.role ?? "store_owner"
    ).toLowerCase();
    const role: AppUserRole =
      metaRoleRaw === "supplier" ? "supplier" : "store_owner";
    const fullName =
      String(authUser.user_metadata?.full_name ?? "").trim() ||
      email.split("@")[0];

    let storeId: string | null = null;
    let supplierId: string | null = null;

    if (role === "store_owner") {
      const { data: createdStore } = await supabaseAdmin
        .from("stores")
        .insert({
          name: `${fullName} Store`,
          owner_name: fullName,
          emirate: "Dubai",
          area: "Deira",
          phone_e164: "+971500000000",
          preferred_language: "hi",
          preferred_code_switch: "hinglish",
          tdra_opt_in: true,
          order_seq_next: 1001,
        })
        .select("id")
        .maybeSingle();
      storeId = createdStore?.id ? String(createdStore.id) : null;
    } else if (role === "supplier") {
      const { data: createdSupplier } = await supabaseAdmin
        .from("suppliers")
        .insert({
          company_name: `${fullName} Wholesale`,
          contact_phone: "+971500000000",
          wallet_balance_aed: 0,
        })
        .select("id")
        .maybeSingle();
      supplierId = createdSupplier?.id ? String(createdSupplier.id) : null;
    }

    const { data: insertedUser } = await supabaseAdmin
      .from("app_users")
      .insert({
        id: authUser.id,
        email,
        full_name: fullName,
        phone_e164: "+971500000000",
        role,
        store_id: storeId,
        supplier_id: supplierId,
        preferred_code_switch: "hinglish",
        active: true,
      })
      .select("*")
      .maybeSingle();

    appUser = insertedUser;
  }

  if (!appUser || !appUser.active) {
    return NextResponse.redirect(`${origin}/`);
  }

  const role: AppUserRole =
    appUser.role === "superadmin"
      ? "superadmin"
      : appUser.role === "supplier"
      ? "supplier"
      : "store_owner";

  const sessionUser = {
    userId: String(appUser.id),
    email: String(appUser.email),
    fullName: String(appUser.full_name),
    role,
    storeId: appUser.store_id ? String(appUser.store_id) : null,
    supplierId: appUser.supplier_id ? String(appUser.supplier_id) : null,
    preferredCodeSwitch: String(appUser.preferred_code_switch ?? "hinglish"),
  };

  const destination =
    next && next.startsWith("/") ? next : getRoleRedirectPath(role);
  const res = NextResponse.redirect(`${origin}${destination}`);
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: signSessionToken(sessionUser),
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
    secure: process.env.NODE_ENV === "production",
  });

  return res;
}
