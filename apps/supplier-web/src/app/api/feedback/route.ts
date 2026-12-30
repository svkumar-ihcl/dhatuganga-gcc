import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { resolveAdminStoreId } from "@/lib/adminPortalService";
import {
  type FeedbackCategory,
  type FeedbackSentiment,
  listUserFeedback,
  submitUserFeedback,
} from "@/lib/insightsService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const requestedStoreId = request.nextUrl.searchParams.get("storeId");
    const storeId =
      auth.session.role === "superadmin" && !requestedStoreId
        ? null
        : await resolveAdminStoreId(auth.session, requestedStoreId);

    const data = await listUserFeedback({ storeId });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load feedback.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      sentiment?: FeedbackSentiment;
      category?: FeedbackCategory;
      message?: string;
    };

    const storeId = await resolveAdminStoreId(auth.session, body.storeId);
    const created = await submitUserFeedback({
      storeId,
      supplierId: auth.session.supplierId ?? null,
      role: auth.session.role,
      channel: "web",
      sentiment: body.sentiment,
      category: body.category,
      message: String(body.message ?? ""),
    });

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to submit feedback.",
      },
      { status: 400 }
    );
  }
}
