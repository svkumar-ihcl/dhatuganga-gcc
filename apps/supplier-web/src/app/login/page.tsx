import Link from "next/link";
import { Suspense } from "react";
import { PartnerAuthCard } from "@/components/PartnerAuthCard";
import { getServerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const sessionUser = await getServerSession();

  return (
    <div className="portal-shell" style={{ maxWidth: 520, paddingTop: 48 }}>
      <Suspense
        fallback={
          <div className="card">
            <div className="card-subtitle">Loading sign-in...</div>
          </div>
        }
      >
        <PartnerAuthCard sessionUser={sessionUser} />
      </Suspense>

      <div style={{ marginTop: 16, fontSize: 13 }}>
        <Link href="/" className="nav-link">
          Back to Home
        </Link>
      </div>
    </div>
  );
}
