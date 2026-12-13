import 'package:flutter/material.dart';

import '../data/local/app_database.dart';
import '../domain/tdra_schedule.dart';
import '../l10n/app_strings.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({
    super.key,
    required this.db,
    required this.currentLocaleCode,
    required this.onSelectLocale,
  });

  final AppDatabase db;
  final String currentLocaleCode;
  final ValueChanged<String> onSelectLocale;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final tdraStatus = evaluateTdraCallingWindow();

    return StreamBuilder<StoreSetting?>(
      stream: db.watchStoreSettings(),
      builder: (context, snapshot) {
        final settings = snapshot.data;
        final tdraOptIn = settings?.tdraOptIn ?? true;

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Store Identity Card
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: const BorderSide(color: Color(0xFFDCE5DF)),
              ),
              child: ListTile(
                leading: const CircleAvatar(
                  backgroundColor: Color(0xFFE6F4EE),
                  child: Icon(Icons.storefront, color: Color(0xFF0D6E4E)),
                ),
                title: Text(
                  settings?.storeName ?? 'Al Noor Baqala - Deira',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                subtitle: Text(
                  '${settings?.emirate ?? 'Dubai'} • ${settings?.storeId ?? 'store-dubai-deira-01'} • AED + 5% VAT',
                ),
              ),
            ),
            const SizedBox(height: 14),

            // UAE TDRA Voice-Call Opt-In Card (09:00-18:00 GST)
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: const BorderSide(color: Color(0xFFDCE5DF)),
              ),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      value: tdraOptIn,
                      onChanged: (value) => db.updateTdraOptIn(value),
                      title: Text(
                        strings.tdraCardTitle,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(strings.tdraRuleDescription),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: tdraStatus.isWithinCallingHours
                            ? const Color(0xFFE6F4EE)
                            : const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            tdraStatus.isWithinCallingHours
                                ? Icons.phone_in_talk
                                : Icons.schedule,
                            size: 18,
                            color: tdraStatus.isWithinCallingHours
                                ? const Color(0xFF0D6E4E)
                                : const Color(0xFFB45309),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              '${tdraStatus.formattedGstClock} — ${tdraStatus.isWithinCallingHours ? strings.tdraWithinWindow : strings.tdraOutsideWindow}',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: tdraStatus.isWithinCallingHours
                                    ? const Color(0xFF0D6E4E)
                                    : const Color(0xFFB45309),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),

            // Multilingual + Arabic RTL Switcher Card
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: const BorderSide(color: Color(0xFFDCE5DF)),
              ),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      strings.languageCardTitle,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 8),
                    ...AppStrings.languageOptions.map((option) {
                      return RadioListTile<String>(
                        contentPadding: EdgeInsets.zero,
                        value: option.code,
                        groupValue: currentLocaleCode,
                        title: Text(option.nativeLabel),
                        secondary: Text(
                          option.shortLabel,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF0D6E4E),
                          ),
                        ),
                        onChanged: (value) {
                          if (value != null) {
                            onSelectLocale(value);
                          }
                        },
                      );
                    }),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}
