import { NextResponse } from "next/server";
import {
  type AppUserRole,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      accessToken?: string;
      email?: string;
      password?: string;
    };

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 500 }
      );
    }

    let authUser: {
      id: string;
      email?: string;
      email_confirmed_at?: string | null;
      user_metadata?: Record<string, unknown>;
    } | null = null;

    if (body.accessToken) {
      const { data, error } = await supabase.auth.getUser(body.accessToken);
      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message ?? "Invalid or expired session token." },
          { status: 401 }
        );
      }
      authUser = data.user;
    } else {
      const email = String(body.email ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");

      if (!email || !password) {
        return NextResponse.json(
          { error: "Email and password are required." },
          { status: 400 }
        );
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.user) {
        const msg = error?.message ?? "Invalid login credentials.";
        const friendly =
          msg.toLowerCase().includes("email not confirmed")
            ? "Please verify your email address before logging in. Check your inbox for the confirmation link."
            : msg;
        return NextResponse.json({ error: friendly }, { status: 401 });
      }
      authUser = data.user;
    }

    const verifiedEmail = String(authUser.email ?? "").trim().toLowerCase();
    if (!verifiedEmail) {
      return NextResponse.json(
        { error: "Authenticated account has no email address." },
        { status: 401 }
      );
    }

    if (!authUser.email_confirmed_at) {
      return NextResponse.json(
        {
          error:
            "Please verify your email address before logging in. Check your inbox for the confirmation link.",
        },
        { status: 401 }
      );
    }

    // Look up user in app_users by Supabase Auth id first, then by email
    let { data: appUser, error: lookupError } = await supabase
      .from("app_users")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle();

    if (lookupError) {
      throw lookupError;
    }

    if (!appUser) {
      const byEmail = await supabase
        .from("app_users")
        .select("*")
        .ilike("email", verifiedEmail)
        .maybeSingle();
      if (byEmail.error) {
        throw byEmail.error;
      }
      appUser = byEmail.data;
    }

    // Auto-provision app_users if this user signed up via Supabase Auth and confirmed email
    if (!appUser) {
      const metaRoleRaw = String(
        authUser.user_metadata?.role ?? "store_owner"
      ).toLowerCase();
      const provisionedRole: AppUserRole =
        metaRoleRaw === "supplier" ? "supplier" : "store_owner";
      const fullName =
        String(authUser.user_metadata?.full_name ?? "").trim() ||
        verifiedEmail.split("@")[0];

      let storeId: string | null = null;
      let supplierId: string | null = null;

      if (provisionedRole === "store_owner") {
        const { data: createdStore } = await supabase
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
      } else if (provisionedRole === "supplier") {
        const { data: createdSupplier } = await supabase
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

      const { data: createdUser, error: createErr } = await supabase
        .from("app_users")
        .insert({
          id: authUser.id,
          email: verifiedEmail,
          full_name: fullName,
          phone_e164: "+971500000000",
          role: provisionedRole,
          store_id: storeId,
          supplier_id: supplierId,
          preferred_code_switch: "hinglish",
          active: true,
        })
        .select("*")
        .single();

      if (createErr) {
        throw createErr;
      }
      appUser = createdUser;
    }

    if (!appUser.active) {
      return NextResponse.json(
        { error: "This account has been deactivated by Superadmin." },
        { status: 403 }
      );
    }

    const rawRole = String(appUser.role ?? "store_owner");
    const validRoles: AppUserRole[] = [
      "superadmin",
      "supplier",
      "supplier_admin",
      "supplier_ops",
      "store_owner",
      "store_manager",
      "superstore_buyer",
    ];
    const role: AppUserRole = validRoles.includes(rawRole as AppUserRole)
      ? (rawRole as AppUserRole)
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

    const token = signSessionToken(sessionUser);
    const res = NextResponse.json({ user: sessionUser });

    res.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
      secure: process.env.NODE_ENV === "production",
    });

    return res;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sign in.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
