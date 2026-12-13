import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'data/local/app_database.dart';
import 'l10n/app_strings.dart';
import 'ui/deals_screen.dart';
import 'ui/inventory_screen.dart';
import 'ui/settings_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(BaqalaStoreApp(db: AppDatabase()));
}

class BaqalaStoreApp extends StatefulWidget {
  const BaqalaStoreApp({
    super.key,
    required this.db,
  });

  final AppDatabase db;

  @override
  State<BaqalaStoreApp> createState() => _BaqalaStoreAppState();
}

class _BaqalaStoreAppState extends State<BaqalaStoreApp> {
  String _localeCode = 'en';

  @override
  void initState() {
    super.initState();
    widget.db.watchStoreSettings().first.then((settings) {
      if (mounted && settings != null && settings.preferredLocale != _localeCode) {
        setState(() {
          _localeCode = settings.preferredLocale;
        });
      }
    });
  }

  @override
  void dispose() {
    widget.db.close();
    super.dispose();
  }

  void _changeLocale(String code) {
    setState(() {
      _localeCode = code;
    });
    widget.db.updatePreferredLocale(code);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      locale: Locale(_localeCode),
      supportedLocales: AppStrings.supportedLocales,
      localizationsDelegates: const [
        AppStrings.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0D6E4E),
        ),
        scaffoldBackgroundColor: const Color(0xFFF4F7F5),
      ),
      home: _BaqalaHomeShell(
        db: widget.db,
        currentLocaleCode: _localeCode,
        onSelectLocale: _changeLocale,
      ),
    );
  }
}

class _BaqalaHomeShell extends StatefulWidget {
  const _BaqalaHomeShell({
    required this.db,
    required this.currentLocaleCode,
    required this.onSelectLocale,
  });

  final AppDatabase db;
  final String currentLocaleCode;
  final ValueChanged<String> onSelectLocale;

  @override
  State<_BaqalaHomeShell> createState() => _BaqalaHomeShellState();
}

class _BaqalaHomeShellState extends State<_BaqalaHomeShell> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);

    final pages = [
      InventoryScreen(db: widget.db),
      DealsScreen(db: widget.db),
      SettingsScreen(
        db: widget.db,
        currentLocaleCode: widget.currentLocaleCode,
        onSelectLocale: widget.onSelectLocale,
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.appTitle),
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        actions: [
          PopupMenuButton<String>(
            tooltip: strings.languageCardTitle,
            initialValue: widget.currentLocaleCode,
            onSelected: widget.onSelectLocale,
            icon: const Icon(Icons.translate),
            itemBuilder: (context) => AppStrings.languageOptions
                .map(
                  (opt) => PopupMenuItem<String>(
                    value: opt.code,
                    child: Text('${opt.shortLabel} — ${opt.nativeLabel}'),
                  ),
                )
                .toList(),
          ),
        ],
      ),
      body: IndexedStack(
        index: _selectedIndex,
        children: pages,
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.inventory_2_outlined),
            selectedIcon: const Icon(Icons.inventory_2),
            label: strings.navInventory,
          ),
          NavigationDestination(
            icon: const Icon(Icons.local_offer_outlined),
            selectedIcon: const Icon(Icons.local_offer),
            label: strings.navDeals,
          ),
          NavigationDestination(
            icon: const Icon(Icons.settings_phone_outlined),
            selectedIcon: const Icon(Icons.settings_phone),
            label: strings.navSettings,
          ),
        ],
      ),
    );
  }
}
