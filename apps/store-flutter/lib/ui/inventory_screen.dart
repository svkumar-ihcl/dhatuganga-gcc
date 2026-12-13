import 'package:flutter/material.dart';

import '../data/local/app_database.dart';
import '../domain/pricing.dart';
import '../l10n/app_strings.dart';
import 'barcode_scanner_sheet.dart';

class InventoryScreen extends StatefulWidget {
  const InventoryScreen({
    super.key,
    required this.db,
  });

  final AppDatabase db;

  @override
  State<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends State<InventoryScreen> {
  bool _lowStockOnly = false;

  void _openScanner() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (context) => BarcodeScannerSheet(db: widget.db),
    );
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);

    return Column(
      children: [
        // Offline SQLite + Pending Sync Status Bar
        StreamBuilder<int>(
          stream: widget.db.watchPendingSyncCount(),
          builder: (context, syncSnapshot) {
            final pendingCount = syncSnapshot.data ?? 0;
            return Container(
              width: double.infinity,
              margin: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFE6F4EE),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFB7DFC9)),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.storage_rounded,
                    color: Color(0xFF0D6E4E),
                    size: 20,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          strings.offlineDbBadge,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 13,
                            color: Color(0xFF0D6E4E),
                          ),
                        ),
                        Text(
                          '${strings.pendingSyncLabel}: $pendingCount',
                          style: const TextStyle(
                            fontSize: 12,
                            color: Color(0xFF2D4F40),
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (pendingCount > 0)
                    TextButton(
                      onPressed: () async {
                        await widget.db.markOfflineCheckInsSynced();
                      },
                      child: Text(strings.syncNowButton),
                    ),
                ],
              ),
            );
          },
        ),

        // Filter & Scan Action Row
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Row(
            children: [
              ChoiceChip(
                label: Text(strings.allItems),
                selected: !_lowStockOnly,
                onSelected: (_) => setState(() => _lowStockOnly = false),
              ),
              const SizedBox(width: 8),
              ChoiceChip(
                label: Text(strings.lowStockOnly),
                selected: _lowStockOnly,
                onSelected: (_) => setState(() => _lowStockOnly = true),
              ),
              const Spacer(),
              FilledButton.icon(
                onPressed: _openScanner,
                icon: const Icon(Icons.qr_code_scanner, size: 18),
                label: Text(strings.scanBarcode),
              ),
            ],
          ),
        ),

        // Live Drift SQLite Inventory List
        Expanded(
          child: StreamBuilder<List<InventoryItem>>(
            stream: widget.db.watchInventory(lowStockOnly: _lowStockOnly),
            builder: (context, snapshot) {
              if (!snapshot.hasData) {
                return const Center(child: CircularProgressIndicator());
              }

              final items = snapshot.data!;
              if (items.isEmpty) {
                return Center(
                  child: Text(
                    strings.allItems,
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                );
              }

              return ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                itemCount: items.length,
                separatorBuilder: (_, __) => const SizedBox(height: 10),
                itemBuilder: (context, index) {
                  final item = items[index];
                  final isLow = item.currentQty <= item.reorderThreshold;
                  final displayName = AppStrings.localizedSkuName(
                    item,
                    strings.languageCode,
                  );

                  return Card(
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(
                        color: isLow
                            ? const Color(0xFFF59E0B)
                            : const Color(0xFFDCE5DF),
                      ),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${item.skuCode} • ${item.brand}',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                        color: Color(0xFF0D6E4E),
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      displayName,
                                      style: const TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${formatAedFromFils(item.unitPriceFils)}/${item.unitLabel} • ${item.barcode}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        color: Color(0xFF52675D),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (isLow)
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 4,
                                  ),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFFEF3C7),
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Text(
                                    strings.lowStockBadge,
                                    style: const TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      color: Color(0xFFB45309),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${strings.inStockLabel}: ${item.currentQty} ${item.unitLabel} (${strings.thresholdLabel}: ${item.reorderThreshold})',
                                  style: const TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              IconButton.outlined(
                                onPressed: item.currentQty > 0
                                    ? () => widget.db.recordStockCheckIn(
                                          skuCode: item.skuCode,
                                          deltaQty: -1,
                                          source: 'manual_checkin',
                                        )
                                    : null,
                                icon: const Icon(Icons.remove, size: 18),
                                visualDensity: VisualDensity.compact,
                              ),
                              const SizedBox(width: 6),
                              FilledButton.tonal(
                                onPressed: () => widget.db.recordStockCheckIn(
                                  skuCode: item.skuCode,
                                  deltaQty: 10,
                                  source: 'manual_checkin',
                                ),
                                child: Text(strings.checkInPlus10),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}
