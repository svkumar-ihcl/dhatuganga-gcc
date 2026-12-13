import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

part 'app_database.g.dart';

class InventoryItems extends Table {
  TextColumn get skuCode => text()();
  TextColumn get barcode => text()();
  TextColumn get nameEn => text()();
  TextColumn get nameAr => text()();
  TextColumn get nameHi => text()();
  TextColumn get nameMl => text()();
  TextColumn get brand => text()();
  TextColumn get unitLabel => text()();
  IntColumn get unitPriceFils => integer()();
  IntColumn get currentQty => integer()();
  IntColumn get reorderThreshold => integer()();
  DateTimeColumn get updatedAt => dateTime()();
  BoolColumn get pendingSync => boolean().withDefault(const Constant(true))();

  @override
  Set<Column> get primaryKey => {skuCode};
}

class InventoryCheckIns extends Table {
  IntColumn get id => integer().autoIncrement()();
  TextColumn get skuCode => text()();
  TextColumn get barcode => text()();
  IntColumn get deltaQty => integer()();
  IntColumn get resultingQty => integer()();
  TextColumn get source => text()(); // 'barcode_scan' | 'manual_checkin'
  BoolColumn get synced => boolean().withDefault(const Constant(false))();
  DateTimeColumn get createdAt => dateTime()();
}

class SupplierVolumeDeals extends Table {
  TextColumn get id => text()();
  TextColumn get supplierName => text()();
  TextColumn get targetSkuCode => text()();
  IntColumn get triggerQty => integer()();
  IntColumn get promoQty => integer()();
  RealColumn get discountPct => real()();
  TextColumn get headlineEn => text()();
  TextColumn get headlineAr => text()();
  TextColumn get headlineHi => text()();
  TextColumn get headlineMl => text()();
  BoolColumn get isActive => boolean().withDefault(const Constant(true))();
  BoolColumn get acceptedOffline =>
      boolean().withDefault(const Constant(false))();

  @override
  Set<Column> get primaryKey => {id};
}

class StoreSettings extends Table {
  IntColumn get id => integer()();
  TextColumn get storeId => text()();
  TextColumn get storeName => text()();
  TextColumn get emirate => text()();
  TextColumn get preferredLocale =>
      text().withDefault(const Constant('en'))();
  BoolColumn get tdraOptIn => boolean().withDefault(const Constant(true))();
  DateTimeColumn get lastSyncedAt => dateTime().nullable()();

  @override
  Set<Column> get primaryKey => {id};
}

class DealWithSku {
  const DealWithSku({
    required this.deal,
    required this.sku,
  });

  final SupplierVolumeDeal deal;
  final InventoryItem sku;
}

LazyDatabase _openConnection() {
  return LazyDatabase(() async {
    final dbFolder = await getApplicationDocumentsDirectory();
    final file = File(p.join(dbFolder.path, 'baqala_store.sqlite'));
    return NativeDatabase.createInBackground(file);
  });
}

@DriftDatabase(
  tables: [
    InventoryItems,
    InventoryCheckIns,
    SupplierVolumeDeals,
    StoreSettings,
  ],
)
class AppDatabase extends _$AppDatabase {
  AppDatabase([QueryExecutor? executor]) : super(executor ?? _openConnection());

  @override
  int get schemaVersion => 1;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (Migrator m) async {
          await m.createAll();
          await _seedInitialData();
        },
      );

  Future<void> _seedInitialData() async {
    final now = DateTime.now().toUtc();

    await batch((b) {
      b.insert(
        storeSettings,
        StoreSettingsCompanion.insert(
          id: const Value(1),
          storeId: 'store-dubai-deira-01',
          storeName: 'Al Noor Baqala - Deira',
          emirate: 'Dubai',
          preferredLocale: const Value('en'),
          tdraOptIn: const Value(true),
        ),
      );

      b.insertAll(inventoryItems, [
        InventoryItemsCompanion.insert(
          skuCode: 'SUGAR-1KG',
          barcode: '6291000100012',
          nameEn: 'Fine White Sugar 1kg',
          nameAr: 'سكر أبيض ناعم ١ كغ',
          nameHi: 'महीन सफेद चीनी 1 किग्रा',
          nameMl: 'വെള്ള പഞ്ചസാര 1 കിലോ',
          brand: 'Al Khaleej',
          unitLabel: 'kg',
          unitPriceFils: 450, // AED 4.50
          currentQty: 14,
          reorderThreshold: 25,
          updatedAt: now,
          pendingSync: const Value(false),
        ),
        InventoryItemsCompanion.insert(
          skuCode: 'OIL-1.5L',
          barcode: '6291000100029',
          nameEn: 'Pure Sunflower Oil 1.5L',
          nameAr: 'زيت دوار الشمس النقي ١.٥ لتر',
          nameHi: 'शुद्ध सूरजमुखी तेल 1.5 लीटर',
          nameMl: 'സൺഫ്ലവർ ഓയിൽ 1.5 ലിറ്റർ',
          brand: 'Noor',
          unitLabel: 'bottle',
          unitPriceFils: 1650, // AED 16.50
          currentQty: 6,
          reorderThreshold: 12,
          updatedAt: now,
          pendingSync: const Value(false),
        ),
        InventoryItemsCompanion.insert(
          skuCode: 'RICE-5KG',
          barcode: '6291000100036',
          nameEn: 'Indian Basmati Rice 5kg',
          nameAr: 'أرز بسمتي هندي ٥ كغ',
          nameHi: 'भारतीय बासमती चावल 5 किग्रा',
          nameMl: 'ഇന്ത്യൻ ബസ്മതി അരി 5 കിലോ',
          brand: 'Gulf Harvest',
          unitLabel: 'bag',
          unitPriceFils: 3400, // AED 34.00
          currentQty: 28,
          reorderThreshold: 15,
          updatedAt: now,
          pendingSync: const Value(false),
        ),
        InventoryItemsCompanion.insert(
          skuCode: 'TEA-400G',
          barcode: '6291000100043',
          nameEn: 'Loose Black Tea 400g',
          nameAr: 'شاي أسود ٤٠٠ غرام',
          nameHi: 'काली चाय पत्ती 400 ग्राम',
          nameMl: 'ചായപ്പൊടി 400 ഗ്രാം',
          brand: 'Karak Gold',
          unitLabel: 'box',
          unitPriceFils: 1300, // AED 13.00
          currentQty: 8,
          reorderThreshold: 15,
          updatedAt: now,
          pendingSync: const Value(false),
        ),
        InventoryItemsCompanion.insert(
          skuCode: 'WATER-24PK',
          barcode: '6291000100050',
          nameEn: 'Mineral Water 24x500ml Case',
          nameAr: 'مياه معدنية ٢٤×٥٠٠ مل',
          nameHi: 'मिनरल वाटर 24x500ml केस',
          nameMl: 'മിനറൽ വാട്ടർ 24x500ml കേസ്',
          brand: 'Al Ain',
          unitLabel: 'case',
          unitPriceFils: 1150, // AED 11.50
          currentQty: 32,
          reorderThreshold: 20,
          updatedAt: now,
          pendingSync: const Value(false),
        ),
      ]);

      b.insertAll(supplierVolumeDeals, [
        SupplierVolumeDealsCompanion.insert(
          id: 'promo-sugar-100',
          supplierName: 'Al Khaleej Foods Distribution LLC',
          targetSkuCode: 'SUGAR-1KG',
          triggerQty: 80,
          promoQty: 100,
          discountPct: 8.0,
          headlineEn: 'Buy 100 kg instead of 80 kg Sugar for 8% extra discount',
          headlineAr: 'اشترِ ١٠٠ كغ سكر بدلاً من ٨٠ كغ واحصل على خصم ٨٪ إضافي',
          headlineHi: '80 किग्रा के बजाय 100 किग्रा चीनी पर 8% अतिरिक्त छूट',
          headlineMl: '80 കിലോയ്ക്ക് പകരം 100 കിലോ പഞ്ചസാരയ്ക്ക് 8% അധിക കിഴിവ്',
        ),
        SupplierVolumeDealsCompanion.insert(
          id: 'promo-oil-50',
          supplierName: 'Emirates Edible Oils Co.',
          targetSkuCode: 'OIL-1.5L',
          triggerQty: 30,
          promoQty: 50,
          discountPct: 10.0,
          headlineEn: 'Step up 30 -> 50 bottles Sunflower Oil for 10% off',
          headlineAr: 'ارفع طلب زيت دوار الشمس من ٣٠ إلى ٥٠ عبوة لخصم ١٠٪',
          headlineHi: '30 से 50 बोतल सूरजमुखी तेल पर 10% छूट पाएं',
          headlineMl: '30-ൽ നിന്ന് 50 കുപ്പി ഓയിലിലേക്ക് ഉയർത്തൂ, 10% കിഴിവ് നേടൂ',
        ),
      ]);
    });
  }

  Stream<List<InventoryItem>> watchInventory({bool lowStockOnly = false}) {
    final query = select(inventoryItems)
      ..orderBy([
        (t) => OrderingTerm(expression: t.currentQty, mode: OrderingMode.asc),
        (t) => OrderingTerm(expression: t.skuCode, mode: OrderingMode.asc),
      ]);

    return query.watch().map((items) {
      if (!lowStockOnly) return items;
      return items
          .where((item) => item.currentQty <= item.reorderThreshold)
          .toList();
    });
  }

  Stream<List<InventoryCheckIn>> watchRecentCheckIns({int limit = 20}) {
    return (select(inventoryCheckIns)
          ..orderBy([
            (t) =>
                OrderingTerm(expression: t.createdAt, mode: OrderingMode.desc),
          ])
          ..limit(limit))
        .watch();
  }

  Stream<int> watchPendingSyncCount() {
    return (select(inventoryCheckIns)..where((t) => t.synced.equals(false)))
        .watch()
        .map((rows) => rows.length);
  }

  Future<InventoryItem?> findItemByBarcode(String rawBarcode) {
    final cleaned = rawBarcode.trim();
    return (select(inventoryItems)..where((t) => t.barcode.equals(cleaned)))
        .getSingleOrNull();
  }

  Future<InventoryItem?> recordStockCheckIn({
    required String skuCode,
    required int deltaQty,
    required String source,
  }) {
    return transaction(() async {
      final existing = await (select(inventoryItems)
            ..where((t) => t.skuCode.equals(skuCode)))
          .getSingleOrNull();

      if (existing == null) return null;

      final nextQty = (existing.currentQty + deltaQty).clamp(0, 999999);
      final now = DateTime.now().toUtc();

      await (update(inventoryItems)..where((t) => t.skuCode.equals(skuCode)))
          .write(
        InventoryItemsCompanion(
          currentQty: Value(nextQty),
          updatedAt: Value(now),
          pendingSync: const Value(true),
        ),
      );

      await into(inventoryCheckIns).insert(
        InventoryCheckInsCompanion.insert(
          skuCode: existing.skuCode,
          barcode: existing.barcode,
          deltaQty: deltaQty,
          resultingQty: nextQty,
          source: source,
          createdAt: now,
        ),
      );

      return (select(inventoryItems)..where((t) => t.skuCode.equals(skuCode)))
          .getSingleOrNull();
    });
  }

  Stream<List<DealWithSku>> watchActiveDeals() {
    final joined = select(supplierVolumeDeals).join([
      innerJoin(
        inventoryItems,
        inventoryItems.skuCode.equalsExp(supplierVolumeDeals.targetSkuCode),
      ),
    ])
      ..where(supplierVolumeDeals.isActive.equals(true));

    return joined.watch().map((rows) {
      return rows
          .map(
            (row) => DealWithSku(
              deal: row.readTable(supplierVolumeDeals),
              sku: row.readTable(inventoryItems),
            ),
          )
          .toList();
    });
  }

  Future<void> toggleDealAcceptedOffline(String dealId, bool accepted) async {
    await (update(supplierVolumeDeals)..where((t) => t.id.equals(dealId)))
        .write(SupplierVolumeDealsCompanion(acceptedOffline: Value(accepted)));
  }

  Stream<StoreSetting?> watchStoreSettings() {
    return (select(storeSettings)..where((t) => t.id.equals(1)))
        .watchSingleOrNull();
  }

  Future<void> updateTdraOptIn(bool optedIn) async {
    await (update(storeSettings)..where((t) => t.id.equals(1)))
        .write(StoreSettingsCompanion(tdraOptIn: Value(optedIn)));
  }

  Future<void> updatePreferredLocale(String localeCode) async {
    await (update(storeSettings)..where((t) => t.id.equals(1)))
        .write(StoreSettingsCompanion(preferredLocale: Value(localeCode)));
  }

  Future<int> markOfflineCheckInsSynced() async {
    return transaction(() async {
      final updatedCount = await (update(inventoryCheckIns)
            ..where((t) => t.synced.equals(false)))
          .write(const InventoryCheckInsCompanion(synced: Value(true)));

      await (update(inventoryItems)
            ..where((t) => t.pendingSync.equals(true)))
          .write(const InventoryItemsCompanion(pendingSync: Value(false)));

      await (update(storeSettings)..where((t) => t.id.equals(1))).write(
        StoreSettingsCompanion(lastSyncedAt: Value(DateTime.now().toUtc())),
      );

      return updatedCount;
    });
  }
}
