import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../data/local/app_database.dart';
import '../domain/pricing.dart';
import '../l10n/app_strings.dart';

class BarcodeScannerSheet extends StatefulWidget {
  const BarcodeScannerSheet({
    super.key,
    required this.db,
  });

  final AppDatabase db;

  @override
  State<BarcodeScannerSheet> createState() => _BarcodeScannerSheetState();
}

class _BarcodeScannerSheetState extends State<BarcodeScannerSheet> {
  final TextEditingController _barcodeController = TextEditingController();
  final MobileScannerController _scannerController = MobileScannerController();
  bool _handlingDetection = false;
  String? _statusMessage;
  bool _isError = false;

  @override
  void dispose() {
    _barcodeController.dispose();
    _scannerController.dispose();
    super.dispose();
  }

  Future<void> _processBarcode(String rawCode, String source) async {
    final code = rawCode.trim();
    if (code.isEmpty || _handlingDetection) return;

    setState(() {
      _handlingDetection = true;
      _statusMessage = null;
      _isError = false;
    });

    try {
      final strings = AppStrings.of(context);
      final item = await widget.db.findItemByBarcode(code);
      if (!mounted) return;

      if (item == null) {
        setState(() {
          _statusMessage = '${strings.barcodeNotFound} ($code)';
          _isError = true;
        });
        return;
      }

      final updated = await widget.db.recordStockCheckIn(
        skuCode: item.skuCode,
        deltaQty: 10,
        source: source,
      );
      if (!mounted) return;

      final localizedName = AppStrings.localizedSkuName(
        updated ?? item,
        strings.languageCode,
      );

      setState(() {
        _barcodeController.text = code;
        _statusMessage =
            '$localizedName (+10 ${item.unitLabel}) -> ${updated?.currentQty ?? item.currentQty + 10} ${item.unitLabel} • ${formatAedFromFils(item.unitPriceFils)}';
        _isError = false;
      });
    } finally {
      if (mounted) {
        setState(() {
          _handlingDetection = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 20 + bottomInset),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    strings.scannerTitle,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox(
                height: 180,
                child: MobileScanner(
                  controller: _scannerController,
                  errorBuilder: (context, error) {
                    return Container(
                      color: const Color(0xFF10231B),
                      alignment: Alignment.center,
                      padding: const EdgeInsets.all(16),
                      child: Text(
                        'Camera unavailable (${error.errorCode.name}). Use manual barcode or demo buttons below.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: Colors.white70, fontSize: 13),
                      ),
                    );
                  },
                  onDetect: (capture) {
                    final firstValue = capture.barcodes.isNotEmpty
                        ? capture.barcodes.first.rawValue
                        : null;
                    if (firstValue != null) {
                      _processBarcode(firstValue, 'barcode_scan');
                    }
                  },
                ),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _barcodeController,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: strings.manualBarcodeHint,
                border: const OutlineInputBorder(),
                prefixIcon: const Icon(Icons.qr_code_2),
              ),
            ),
            const SizedBox(height: 10),
            FilledButton.icon(
              onPressed: _handlingDetection
                  ? null
                  : () => _processBarcode(
                        _barcodeController.text,
                        'barcode_scan',
                      ),
              icon: const Icon(Icons.add_box_outlined),
              label: Text(strings.lookupBarcodeButton),
            ),
            const SizedBox(height: 12),
            Text(
              strings.quickDemoBarcodes,
              style: Theme.of(context).textTheme.labelMedium,
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                ActionChip(
                  label: const Text('Sugar • 6291000100012'),
                  onPressed: () =>
                      _processBarcode('6291000100012', 'barcode_scan'),
                ),
                ActionChip(
                  label: const Text('Oil • 6291000100029'),
                  onPressed: () =>
                      _processBarcode('6291000100029', 'barcode_scan'),
                ),
                ActionChip(
                  label: const Text('Tea • 6291000100043'),
                  onPressed: () =>
                      _processBarcode('6291000100043', 'barcode_scan'),
                ),
              ],
            ),
            if (_statusMessage != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: _isError
                      ? const Color(0xFFFEE2E2)
                      : const Color(0xFFE6F4EE),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  _statusMessage!,
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: _isError
                        ? const Color(0xFFB91C1C)
                        : const Color(0xFF0D6E4E),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
