import crypto from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "dg_session";

export type AppUserRole =
  | "superadmin"
  | "store_owner"
  | "store_manager"
  | "superstore_buyer"
  | "supplier"
  | "supplier_admin"
  | "supplier_ops";

const STORE_ROLES = new Set<AppUserRole>([
  "store_owner",
  "store_manager",
  "superstore_buyer",
]);

const SUPPLIER_ROLES = new Set<AppUserRole>([
  "supplier",
  "supplier_admin",
  "supplier_ops",
]);

export interface SessionUser {
  userId: string;
  email: string;
  fullName: string;
  role: AppUserRole;
  storeId: string | null;
  supplierId?: string | null;
  preferredCodeSwitch: string;
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "dhatuganga-local-dev-secret-key"
  );
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signSessionToken(
  user: Omit<SessionUser, "exp">,
  ttlSeconds = 60 * 60 * 24 * 7
): string {
  const payload: SessionUser = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null
): SessionUser | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, providedSig] = token.split(".");
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as SessionUser;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionUser | null> {
  const cookieStore = cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(raw);
}

export async function requireApiRole(
  allowedRoles: AppUserRole[]
): Promise<
  | { ok: true; session: SessionUser }
  | { ok: false; status: 401 | 403; error: string }
> {
  const session = await getServerSession();
  if (!session) {
    return { ok: false, status: 401, error: "Authentication required." };
  }
  const allowed =
    allowedRoles.includes(session.role) ||
    (allowedRoles.includes("store_owner") && STORE_ROLES.has(session.role)) ||
    (allowedRoles.includes("supplier") && SUPPLIER_ROLES.has(session.role));

  if (!allowed) {
    return {
      ok: false,
      status: 403,
      error: `Forbidden: requires ${allowedRoles.join(" or ")} role.`,
    };
  }
  return { ok: true, session };
}
