const String kCurrencyCode = 'AED';
const double kUaeVatRate = 0.05;

class LinePricingAed {
  const LinePricingAed({
    required this.qty,
    required this.unitPriceFils,
    required this.grossSubtotalFils,
    required this.discountPct,
    required this.discountFils,
    required this.netSubtotalFils,
    required this.vatFils,
    required this.totalFils,
    required this.effectiveUnitFils,
  });

  final int qty;
  final int unitPriceFils;
  final int grossSubtotalFils;
  final double discountPct;
  final int discountFils;
  final int netSubtotalFils;
  final int vatFils;
  final int totalFils;
  final int effectiveUnitFils;
}

class VolumeTierComparison {
  const VolumeTierComparison({
    required this.triggerOrder,
    required this.promoOrder,
    required this.extraUnitsAdded,
    required this.incrementalTotalFils,
  });

  final LinePricingAed triggerOrder;
  final LinePricingAed promoOrder;
  final int extraUnitsAdded;
  final int incrementalTotalFils;
}

String formatAedFromFils(int fils) {
  final aed = fils / 100.0;
  return '$kCurrencyCode ${aed.toStringAsFixed(2)}';
}

/// Deterministic integer-fils calculation enforcing 5% UAE VAT on the
/// post-discount net subtotal (mirroring backend pricing rules).
LinePricingAed calculateLinePricingFils({
  required int qty,
  required int unitPriceFils,
  required double discountPct,
}) {
  if (qty <= 0) {
    throw ArgumentError.value(qty, 'qty', 'Quantity must be positive.');
  }
  if (unitPriceFils <= 0) {
    throw ArgumentError.value(
      unitPriceFils,
      'unitPriceFils',
      'Unit price must be positive in fils.',
    );
  }
  if (discountPct < 0 || discountPct > 80) {
    throw ArgumentError.value(
      discountPct,
      'discountPct',
      'Discount % must be between 0 and 80.',
    );
  }

  final grossFils = unitPriceFils * qty;
  final discountFils = ((grossFils * discountPct) / 100.0).round();
  final netFils = grossFils - discountFils;
  final vatFils = (netFils * kUaeVatRate).round();
  final totalFils = netFils + vatFils;
  final effectiveUnitFils = (netFils / qty).round();

  return LinePricingAed(
    qty: qty,
    unitPriceFils: unitPriceFils,
    grossSubtotalFils: grossFils,
    discountPct: discountPct,
    discountFils: discountFils,
    netSubtotalFils: netFils,
    vatFils: vatFils,
    totalFils: totalFils,
    effectiveUnitFils: effectiveUnitFils,
  );
}

VolumeTierComparison calculateVolumeTierComparison({
  required int unitPriceFils,
  required int triggerQty,
  required int promoQty,
  required double discountPct,
}) {
  if (promoQty <= triggerQty) {
    throw ArgumentError('promoQty must exceed triggerQty.');
  }

  final triggerOrder = calculateLinePricingFils(
    qty: triggerQty,
    unitPriceFils: unitPriceFils,
    discountPct: 0,
  );
  final promoOrder = calculateLinePricingFils(
    qty: promoQty,
    unitPriceFils: unitPriceFils,
    discountPct: discountPct,
  );

  return VolumeTierComparison(
    triggerOrder: triggerOrder,
    promoOrder: promoOrder,
    extraUnitsAdded: promoQty - triggerQty,
    incrementalTotalFils: promoOrder.totalFils - triggerOrder.totalFils,
  );
}
