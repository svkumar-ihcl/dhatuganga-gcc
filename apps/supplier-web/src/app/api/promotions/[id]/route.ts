import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { togglePromotionStatus } from "@/lib/promotionsStore";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as { isActive?: unknown };
    if (typeof body.isActive !== "boolean") {
      return NextResponse.json(
        { error: "Boolean field `isActive` is required." },
        { status: 400 }
      );
    }

    const { promotion, storageMode } = await togglePromotionStatus(
      context.params.id,
      body.isActive
    );

    if (!promotion) {
      return NextResponse.json(
        { error: "Promotion not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ promotion, storageMode });
  } catch {
    return NextResponse.json(
      { error: "Failed to update promotion status." },
      { status: 400 }
    );
  }
}
