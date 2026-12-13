import 'package:flutter/material.dart';

import '../data/local/app_database.dart';
import '../domain/pricing.dart';
import '../l10n/app_strings.dart';

class DealsScreen extends StatelessWidget {
  const DealsScreen({
    super.key,
    required this.db,
  });

  final AppDatabase db;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                strings.volumeDealsHeader,
                style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
              ),
              const SizedBox(height: 4),
              Text(
                strings.volumeDealsSubtitle,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: const Color(0xFF52675D),
                    ),
              ),
            ],
          ),
        ),
        Expanded(
          child: StreamBuilder<List<DealWithSku>>(
            stream: db.watchActiveDeals(),
            builder: (context, snapshot) {
              if (!snapshot.hasData) {
                return const Center(child: CircularProgressIndicator());
              }

              final deals = snapshot.data!;
              return ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                itemCount: deals.length,
                separatorBuilder: (_, __) => const SizedBox(height: 12),
                itemBuilder: (context, index) {
                  final entry = deals[index];
                  final deal = entry.deal;
                  final sku = entry.sku;

                  final comparison = calculateVolumeTierComparison(
                    unitPriceFils: sku.unitPriceFils,
                    triggerQty: deal.triggerQty,
                    promoQty: deal.promoQty,
                    discountPct: deal.discountPct,
                  );

                  final skuName = AppStrings.localizedSkuName(
                    sku,
                    strings.languageCode,
                  );
                  final headline = AppStrings.localizedDealHeadline(
                    deal,
                    strings.languageCode,
                  );

                  return Card(
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: const BorderSide(color: Color(0xFFDCE5DF)),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${sku.skuCode} • ${deal.supplierName}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: Color(0xFF0D6E4E),
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFE6F4EE),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  '-${deal.discountPct.toStringAsFixed(0)}%',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 12,
                                    color: Color(0xFF0D6E4E),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            skuName,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            headline,
                            style: const TextStyle(
                              fontSize: 13,
                              color: Color(0xFF52675D),
                            ),
                          ),
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: _TierSummaryBox(
                                  title:
                                      '${strings.triggerTierLabel} (${deal.triggerQty} ${sku.unitLabel})',
                                  primaryLine: formatAedFromFils(
                                    comparison.triggerOrder.totalFils,
                                  ),
                                  secondaryLine:
                                      '${formatAedFromFils(comparison.triggerOrder.effectiveUnitFils)}/${sku.unitLabel} • ${strings.inclVat5}',
                                  highlighted: false,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: _TierSummaryBox(
                                  title:
                                      '${strings.promoTierLabel} (${deal.promoQty} ${sku.unitLabel})',
                                  primaryLine: formatAedFromFils(
                                    comparison.promoOrder.totalFils,
                                  ),
                                  secondaryLine:
                                      '${strings.supplierRebate}: -${formatAedFromFils(comparison.promoOrder.discountFils)}',
                                  highlighted: true,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          SizedBox(
                            width: double.infinity,
                            child: deal.acceptedOffline
                                ? OutlinedButton.icon(
                                    onPressed: () =>
                                        db.toggleDealAcceptedOffline(
                                      deal.id,
                                      false,
                                    ),
                                    icon: const Icon(Icons.check_circle),
                                    label: Text(strings.dealQueuedOffline),
                                  )
                                : FilledButton.icon(
                                    onPressed: () =>
                                        db.toggleDealAcceptedOffline(
                                      deal.id,
                                      true,
                                    ),
                                    icon: const Icon(Icons.local_offer_outlined),
                                    label: Text(strings.queueDealOffline),
                                  ),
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

class _TierSummaryBox extends StatelessWidget {
  const _TierSummaryBox({
    required this.title,
    required this.primaryLine,
    required this.secondaryLine,
    required this.highlighted,
  });

  final String title;
  final String primaryLine;
  final String secondaryLine;
  final bool highlighted;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: highlighted ? const Color(0xFFF5FBF8) : const Color(0xFFF8FAF9),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: highlighted
              ? const Color(0xFF9ED3B8)
              : const Color(0xFFDCE5DF),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: Color(0xFF52675D),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            primaryLine,
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: Color(0xFF10231B),
            ),
          ),
          const SizedBox(height: 2),
          Text(
            secondaryLine,
            style: const TextStyle(
              fontSize: 11,
              color: Color(0xFF52675D),
            ),
          ),
        ],
      ),
    );
  }
}
