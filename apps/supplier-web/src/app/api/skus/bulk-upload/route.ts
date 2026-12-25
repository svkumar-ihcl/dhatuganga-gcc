import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { resolveActiveSupplierId } from "@/lib/supplierService";
import { detectAndFlagBackInStockWishlists } from "@/lib/wishlistService";

export const dynamic = "force-dynamic";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error(
      "CSV must include a header row and at least one SKU data row."
    );
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const rows: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] ?? "";
    });
    rows.push(row);
  }

  return rows;
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const contentType = request.headers.get("content-type") ?? "";
    let csvText = "";
    let requestedSupplierId: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "CSV file field `file` is required." },
          { status: 400 }
        );
      }
      csvText = await file.text();
      const supField = formData.get("supplierId");
      if (typeof supField === "string") requestedSupplierId = supField;
    } else {
      const body = (await request.json()) as {
        csvText?: unknown;
        supplierId?: string;
      };
      csvText = typeof body.csvText === "string" ? body.csvText : "";
      if (typeof body.supplierId === "string") {
        requestedSupplierId = body.supplierId;
      }
    }

    if (!csvText.trim()) {
      return NextResponse.json(
        { error: "CSV content cannot be empty." },
        { status: 400 }
      );
    }

    const parsedRows = parseCsvRows(csvText);
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase Live is not configured in .env." },
        { status: 500 }
      );
    }

    const activeSupplierId = await resolveActiveSupplierId(
      auth.session,
      requestedSupplierId
    );

    const withBarcode: Array<Record<string, unknown>> = [];
    const withoutBarcode: Array<Record<string, unknown>> = [];

    for (let idx = 0; idx < parsedRows.length; idx++) {
      const r = parsedRows[idx];
      const nameEn = (r.name_en || r.name || "").trim();
      const brand = (r.brand || "").trim();
      const unitLabel = (r.unit_label || r.unit || "unit").trim();
      const priceAed = Number(r.base_unit_price_aed || r.unit_price_aed || 0);
      const warehouseStockQty = Number(
        r.warehouse_stock_qty || r.stock_qty || 0
      );

      if (!nameEn || !brand || !Number.isFinite(priceAed) || priceAed <= 0) {
        return NextResponse.json(
          {
            error: `Row ${idx + 2} is invalid: name_en, brand, and positive base_unit_price_aed are required.`,
          },
          { status: 400 }
        );
      }

      if (!Number.isFinite(warehouseStockQty) || warehouseStockQty < 0) {
        return NextResponse.json(
          {
            error: `Row ${idx + 2} has invalid warehouse_stock_qty (${r.warehouse_stock_qty}).`,
          },
          { status: 400 }
        );
      }

      // Strictly lock uploaded SKUs to activeSupplierId
      const supplierId = activeSupplierId;

      const barcode = (r.barcode || "").trim();
      const payload = {
        supplier_id: supplierId,
        barcode: barcode || null,
        name_en: nameEn,
        name_ar: (r.name_ar || nameEn).trim(),
        brand,
        category: (r.category || "General").trim(),
        unit_label: unitLabel,
        base_unit_price_aed: priceAed,
        vat_rate: 0.05,
        is_new_launch:
          ["true", "1", "yes"].includes(
            (r.is_new_launch || "").trim().toLowerCase()
          ),
        active: true,
        warehouse_stock_qty: Math.round(warehouseStockQty),
      };

      if (barcode) {
        withBarcode.push(payload);
      } else {
        withoutBarcode.push(payload);
      }
    }

    if (withBarcode.length > 0) {
      const { error: upsertErr } = await supabase
        .from("skus")
        .upsert(withBarcode, { onConflict: "barcode" });
      if (upsertErr) throw upsertErr;
    }

    if (withoutBarcode.length > 0) {
      const { error: insertErr } = await supabase
        .from("skus")
        .insert(withoutBarcode);
      if (insertErr) throw insertErr;
    }

    const { data: supplierSkus, error: listErr } = await supabase
      .from("skus")
      .select(
        "id, supplier_id, barcode, name_en, name_ar, brand, category, unit_label, base_unit_price_aed, vat_rate, is_new_launch, active, warehouse_stock_qty"
      )
      .eq("supplier_id", activeSupplierId)
      .order("name_en", { ascending: true });
    if (listErr) throw listErr;

    // Auto-detect any open store_wishlist items fulfilled by updated warehouse stock
    let backInStockCount = 0;
    for (const s of supplierSkus ?? []) {
      backInStockCount += await detectAndFlagBackInStockWishlists({
        skuId: String(s.id),
        newStockQty: Number(s.warehouse_stock_qty ?? 0),
        supplierId: activeSupplierId,
      });
    }

    return NextResponse.json({
      ok: true,
      upsertedCount: withBarcode.length + withoutBarcode.length,
      backInStockCount,
      skus: (supplierSkus ?? []).map((r) => ({
        id: String(r.id),
        supplierId: String(r.supplier_id),
        skuCode: String(r.barcode ?? r.id),
        barcode: String(r.barcode ?? ""),
        nameEn: String(r.name_en),
        nameAr: String(r.name_ar ?? r.name_en),
        brand: String(r.brand),
        category: String(r.category),
        unitLabel: String(r.unit_label),
        unitPriceAed: Number(r.base_unit_price_aed ?? 0),
        vatRate: Number(r.vat_rate ?? 0.05),
        isNewLaunch: Boolean(r.is_new_launch),
        active: Boolean(r.active),
        warehouseStockQty: Number(r.warehouse_stock_qty ?? 0),
      })),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Bulk CSV upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
