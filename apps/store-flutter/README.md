# GCC Baqala Store App (`store_flutter`)

Offline-first Flutter app for baqala store owners and staff in Dubai, Abu Dhabi, and the GCC.

## Features
- **Local SQLite (`drift`) storage**: Offline inventory tracking, stock check-in ledger, and barcode lookup.
- **Barcode scanning**: Integrated `mobile_scanner` camera sheet plus quick manual/demo barcode entry.
- **Multilingual + Arabic RTL**: Instant switcher for English (`en`), Arabic (`ar`, full RTL), Hindi (`hi`), and Malayalam (`ml`).
- **Supplier Volume-Tier Deals**: Deterministic AED + 5% UAE VAT comparison for supplier-funded step-ups (e.g., `80 kg -> 100 kg` sugar for `8%` off).
- **TDRA Voice-Call Opt-In**: Store consent toggle enforcing UAE TDRA calling hours (`09:00-18:00 GST`, `UTC+4`).

## Setup & Codegen
```powershell
cd c:\V\gcc-grocery-mvp\apps\store-flutter
flutter pub get
dart run build_runner build --delete-conflicting-outputs
flutter analyze
flutter run
```
