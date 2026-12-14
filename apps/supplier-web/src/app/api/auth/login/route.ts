import { NextResponse } from "next/server";
import {
  AppUserRole,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string };
    const email = String(body.email ?? "").trim().toLowerCase();

    if (!email) {
      return NextResponse.json(
        { error: "Email address is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 500 }
      );
    }

    const { data, error } = await supabase
      .from("app_users")
      .select("*")
      .ilike("email", email)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return NextResponse.json(
        { error: `No account found for ${email}.` },
        { status: 401 }
      );
    }

    if (!data.active) {
      return NextResponse.json(
        { error: "This account has been deactivated by Superadmin." },
        { status: 403 }
      );
    }

    const role: AppUserRole =
      data.role === "superadmin"
        ? "superadmin"
        : data.role === "supplier"
        ? "supplier"
        : "store_owner";

    const sessionUser = {
      userId: String(data.id),
      email: String(data.email),
      fullName: String(data.full_name),
      role,
      storeId: data.store_id ? String(data.store_id) : null,
      preferredCodeSwitch: String(data.preferred_code_switch ?? "hinglish"),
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
