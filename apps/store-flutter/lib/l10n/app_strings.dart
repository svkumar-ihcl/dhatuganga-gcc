import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import '../data/local/app_database.dart';

class LanguageOption {
  const LanguageOption({
    required this.code,
    required this.nativeLabel,
    required this.shortLabel,
  });

  final String code;
  final String nativeLabel;
  final String shortLabel;
}

class AppStrings {
  const AppStrings(this.languageCode);

  final String languageCode;

  static const List<Locale> supportedLocales = [
    Locale('en'),
    Locale('ar'),
    Locale('hi'),
    Locale('ml'),
  ];

  static const List<LanguageOption> languageOptions = [
    LanguageOption(code: 'en', nativeLabel: 'English', shortLabel: 'EN'),
    LanguageOption(code: 'ar', nativeLabel: 'العربية (RTL)', shortLabel: 'AR'),
    LanguageOption(code: 'hi', nativeLabel: 'हिन्दी', shortLabel: 'HI'),
    LanguageOption(code: 'ml', nativeLabel: 'മലയാളം', shortLabel: 'ML'),
  ];

  static const LocalizationsDelegate<AppStrings> delegate =
      _AppStringsDelegate();

  static AppStrings of(BuildContext context) {
    return Localizations.of<AppStrings>(context, AppStrings) ??
        const AppStrings('en');
  }

  static String localizedSkuName(InventoryItem item, String code) {
    switch (code) {
      case 'ar':
        return item.nameAr;
      case 'hi':
        return item.nameHi;
      case 'ml':
        return item.nameMl;
      default:
        return item.nameEn;
    }
  }

  static String localizedDealHeadline(SupplierVolumeDeal deal, String code) {
    switch (code) {
      case 'ar':
        return deal.headlineAr;
      case 'hi':
        return deal.headlineHi;
      case 'ml':
        return deal.headlineMl;
      default:
        return deal.headlineEn;
    }
  }

  String _pick({
    required String en,
    required String ar,
    required String hi,
    required String ml,
  }) {
    switch (languageCode) {
      case 'ar':
        return ar;
      case 'hi':
        return hi;
      case 'ml':
        return ml;
      default:
        return en;
    }
  }

  String get appTitle => _pick(
        en: 'Baqala Stock & Deals',
        ar: 'مخزون وعروض البقالة',
        hi: 'बक़ाला स्टॉक और डील्स',
        ml: 'ബഖാല സ്റ്റോക്കും ഡീലുകളും',
      );

  String get navInventory => _pick(
        en: 'Inventory',
        ar: 'المخزون',
        hi: 'इन्वेंटरी',
        ml: 'സ്റ്റോക്ക്',
      );

  String get navDeals => _pick(
        en: 'Volume Deals',
        ar: 'عروض الكمية',
        hi: 'वॉल्यूम डील्स',
        ml: 'വോളിയം ഡീലുകൾ',
      );

  String get navSettings => _pick(
        en: 'Store & TDRA',
        ar: 'المتجر و TDRA',
        hi: 'स्टोर और TDRA',
        ml: 'സ്റ്റോറും TDRA',
      );

  String get offlineDbBadge => _pick(
        en: 'Offline SQLite Ready',
        ar: 'قاعدة SQLite محلية جاهزة',
        hi: 'ऑफ़लाइन SQLite तैयार',
        ml: 'ഓഫ്‌ലൈൻ SQLite സജ്ജം',
      );

  String get scanBarcode => _pick(
        en: 'Scan Barcode',
        ar: 'مسح الباركود',
        hi: 'बारकोड स्कैन करें',
        ml: 'ബാർകോഡ് സ്കാൻ ചെയ്യുക',
      );

  String get allItems => _pick(
        en: 'All SKUs',
        ar: 'كل الأصناف',
        hi: 'सभी आइटम',
        ml: 'എല്ലാ ഇനങ്ങളും',
      );

  String get lowStockOnly => _pick(
        en: 'Low Stock',
        ar: 'مخزون منخفض',
        hi: 'कम स्टॉक',
        ml: 'കുറഞ്ഞ സ്റ്റോക്ക്',
      );

  String get lowStockBadge => _pick(
        en: 'LOW STOCK',
        ar: 'نقص مخزون',
        hi: 'कम स्टॉक',
        ml: 'സ്റ്റോക്ക് കുറവ്',
      );

  String get inStockLabel => _pick(
        en: 'In Stock',
        ar: 'الرصيد الحالي',
        hi: 'मौजूदा स्टॉक',
        ml: 'നിലവിലെ സ്റ്റോക്ക്',
      );

  String get thresholdLabel => _pick(
        en: 'Min Threshold',
        ar: 'الحد الأدنى',
        hi: 'न्यूनतम सीमा',
        ml: 'കുറഞ്ഞ പരിധി',
      );

  String get checkInPlus10 => _pick(
        en: '+10 Check-in',
        ar: '+١٠ إدخال',
        hi: '+10 चेक-इन',
        ml: '+10 ചെക്ക്-ഇൻ',
      );

  String get pendingSyncLabel => _pick(
        en: 'Pending Sync',
        ar: 'بانتظار المزامنة',
        hi: 'सिंक बाकी',
        ml: 'സിങ്ക് ബാക്കിയുണ്ട്',
      );

  String get syncNowButton => _pick(
        en: 'Mark Synced',
        ar: 'تأكيد المزامنة',
        hi: 'सिंक करें',
        ml: 'സിങ്ക് ചെയ്യുക',
      );

  String get scannerTitle => _pick(
        en: 'Barcode Stock Check-In',
        ar: 'إدخال المخزون بالباركود',
        hi: 'बारकोड स्टॉक चेक-इन',
        ml: 'ബാർകോഡ് സ്റ്റോക്ക് ചെക്ക്-ഇൻ',
      );

  String get manualBarcodeHint => _pick(
        en: 'Enter barcode (e.g. 6291000100012)',
        ar: 'أدخل الباركود (مثال 6291000100012)',
        hi: 'बारकोड दर्ज करें (उदा. 6291000100012)',
        ml: 'ബാർകോഡ് നൽകുക (ഉദാ. 6291000100012)',
      );

  String get lookupBarcodeButton => _pick(
        en: 'Lookup & Check In +10',
        ar: 'بحث وإدخال +١٠',
        hi: 'खोजें और +10 जोड़ें',
        ml: 'തിരഞ്ഞ് +10 ചേർക്കുക',
      );

  String get quickDemoBarcodes => _pick(
        en: 'Quick Demo Barcodes',
        ar: 'باركود تجريبي سريع',
        hi: 'त्वरित डेमो बारकोड',
        ml: 'ക്വിക്ക് ഡെമോ ബാർകോഡുകൾ',
      );

  String get barcodeNotFound => _pick(
        en: 'Barcode not found in local catalog.',
        ar: 'الباركود غير موجود في الكتالوج المحلي.',
        hi: 'स्थानीय कैटलॉग में बारकोड नहीं मिला।',
        ml: 'പ്രാദേശിക കാറ്റലോഗിൽ ബാർകോഡ് കണ്ടെത്തിയില്ല.',
      );

  String get volumeDealsHeader => _pick(
        en: 'Supplier Volume-Tier Deals',
        ar: 'عروض الموردين للكميات',
        hi: 'सप्लायर वॉल्यूम-टियर डील्स',
        ml: 'സപ്ലയർ വോളിയം-ടയർ ഡീലുകൾ',
      );

  String get volumeDealsSubtitle => _pick(
        en: 'All totals are computed deterministically in AED with 5% UAE VAT.',
        ar: 'تُحسب جميع المبالغ بالدرهم الإماراتي شاملة ٥٪ ضريبة القيمة المضافة.',
        hi: 'सभी कुल राशि AED में 5% UAE VAT के साथ सटीक गणना की जाती है।',
        ml: 'എല്ലാ തുകയും AED-ൽ 5% UAE VAT സഹിതം കൃത്യമായി കണക്കാക്കുന്നു.',
      );

  String get triggerTierLabel => _pick(
        en: 'Trigger Order',
        ar: 'الكمية الأساسية',
        hi: 'ट्रिगर ऑर्डर',
        ml: 'ട്രിഗർ ഓർഡർ',
      );

  String get promoTierLabel => _pick(
        en: 'Promo Tier',
        ar: 'باقة العرض',
        hi: 'प्रोमो टियर',
        ml: 'പ്രൊമോ ടയർ',
      );

  String get inclVat5 => _pick(
        en: 'Incl. 5% UAE VAT',
        ar: 'شامل ٥٪ ضريبة القيمة المضافة',
        hi: '5% UAE VAT सहित',
        ml: '5% UAE VAT ഉൾപ്പെടെ',
      );

  String get supplierRebate => _pick(
        en: 'Supplier Discount',
        ar: 'خصم المورد',
        hi: 'सप्लायर छूट',
        ml: 'സപ്ലയർ കിഴിവ്',
      );

  String get queueDealOffline => _pick(
        en: 'Queue Upsell Order Offline',
        ar: 'حجز العرض دون اتصال',
        hi: 'ऑफ़लाइन अपसेल ऑर्डर जोड़ें',
        ml: 'ഓഫ്‌ലൈനായി അപ്സെൽ ഓർഡർ ചേർക്കുക',
      );

  String get dealQueuedOffline => _pick(
        en: 'Queued Offline (Tap to Cancel)',
        ar: 'محجوز دون اتصال (اضغط للإلغاء)',
        hi: 'ऑफ़लाइन कतार में (रद्द करने के लिए टैप करें)',
        ml: 'ഓഫ്‌ലൈനിൽ ക്യൂവിലാണ് (റദ്ദാക്കാൻ ടാപ്പ് ചെയ്യുക)',
      );

  String get tdraCardTitle => _pick(
        en: 'UAE TDRA Voice-Call Opt-In',
        ar: 'الموافقة على مكالمات TDRA الإماراتية',
        hi: 'UAE TDRA वॉइस-कॉल ऑप्ट-इन',
        ml: 'UAE TDRA വോയ്‌സ്-കോൾ ഒപ്റ്റ്-ഇൻ',
      );

  String get tdraRuleDescription => _pick(
        en: 'Automated supplier & restock voice calls are permitted ONLY with store opt-in and strictly between 09:00–18:00 GST (Asia/Dubai).',
        ar: 'تُسمح المكالمات الصوتية لإعادة التزويد فقط بموافقة المتجر وبين الساعة ٠٩:٠٠ صباحاً و٠٦:٠٠ مساءً بتوقيت الإمارات (GST).',
        hi: 'ऑटोमेटेड रीस्टॉक वॉइस कॉल केवल स्टोर की सहमति से और 09:00–18:00 GST (दुबई समय) के बीच ही किए जाएंगे।',
        ml: 'ഓട്ടോമേറ്റഡ് റീസ്റ്റോക്ക് വോയ്‌സ് കോളുകൾ സ്റ്റോറിന്റെ സമ്മതത്തോടെ 09:00–18:00 GST സമയത്ത് മാത്രമേ അനുവദിക്കൂ.',
      );

  String get tdraWithinWindow => _pick(
        en: 'Calling Window Open (09:00–18:00 GST)',
        ar: 'نافذة الاتصال متاحة (٠٩:٠٠–١٨:٠٠ GST)',
        hi: 'कॉलिंग समय खुला है (09:00–18:00 GST)',
        ml: 'കോളിംഗ് സമയം തുറന്നിരിക്കുന്നു (09:00–18:00 GST)',
      );

  String get tdraOutsideWindow => _pick(
        en: 'Outside Calling Hours — Calls Paused Until 09:00 GST',
        ar: 'خارج ساعات الاتصال — المكالمات متوقفة حتى ٠٩:٠٠ صباحاً GST',
        hi: 'कॉलिंग समय से बाहर — 09:00 GST तक कॉल बंद हैं',
        ml: 'കോളിംഗ് സമയത്തിന് പുറത്ത് — 09:00 GST വരെ കോളുകൾ നിർത്തി',
      );

  String get languageCardTitle => _pick(
        en: 'App Language & Layout',
        ar: 'لغة التطبيق والاتجاه',
        hi: 'ऐप की भाषा',
        ml: 'ആപ്പ് ഭാഷ',
      );
}

class _AppStringsDelegate extends LocalizationsDelegate<AppStrings> {
  const _AppStringsDelegate();

  @override
  bool isSupported(Locale locale) =>
      ['en', 'ar', 'hi', 'ml'].contains(locale.languageCode);

  @override
  Future<AppStrings> load(Locale locale) {
    return SynchronousFuture<AppStrings>(AppStrings(locale.languageCode));
  }

  @override
  bool shouldReload(covariant LocalizationsDelegate<AppStrings> old) => false;
}
