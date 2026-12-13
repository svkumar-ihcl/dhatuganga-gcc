import 'package:flutter_test/flutter_test.dart';
import 'package:store_flutter/domain/pricing.dart';
import 'package:store_flutter/domain/tdra_schedule.dart';

void main() {
  test('calculates 80 -> 100 kg sugar tier with 8% discount and 5% UAE VAT', () {
    final result = calculateVolumeTierComparison(
      unitPriceFils: 450, // AED 4.50
      triggerQty: 80,
      promoQty: 100,
      discountPct: 8.0,
    );

    // 80 * 4.50 = 360.00 AED -> +5% VAT = 378.00 AED
    expect(result.triggerOrder.netSubtotalFils, 36000);
    expect(result.triggerOrder.vatFils, 1800);
    expect(result.triggerOrder.totalFils, 37800);

    // 100 * 4.50 = 450.00 AED - 8% (36.00) = 414.00 AED -> +5% VAT (20.70) = 434.70 AED
    expect(result.promoOrder.grossSubtotalFils, 45000);
    expect(result.promoOrder.discountFils, 3600);
    expect(result.promoOrder.netSubtotalFils, 41400);
    expect(result.promoOrder.vatFils, 2070);
    expect(result.promoOrder.totalFils, 43470);
  });

  test('enforces UAE TDRA calling hours 09:00-18:00 GST (UTC+4)', () {
    // 10:30 GST = 06:30 UTC -> allowed
    final openWindow = evaluateTdraCallingWindow(
      DateTime.utc(2026, 12, 13, 6, 30),
    );
    expect(openWindow.isWithinCallingHours, isTrue);
    expect(openWindow.gstHour, 10);

    // 18:00 GST = 14:00 UTC -> closed
    final closedWindow = evaluateTdraCallingWindow(
      DateTime.utc(2026, 12, 13, 14, 0),
    );
    expect(closedWindow.isWithinCallingHours, isFalse);
    expect(closedWindow.gstHour, 18);
  });
}
