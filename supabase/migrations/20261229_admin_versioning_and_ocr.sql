-- Migration: Additive Admin Versioning & Import Batches for /admin Materials, Offers & Smart OCR
-- Created: 2026-12-29
-- Preserves all existing tables and columns used by /api/voice-sim and /store.

create table if not exists public.inventory_versions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  version_number integer not null,
  source text not null check (source in ('manual', 'csv', 'ocr', 'restore')),
  change_summary text,
  snapshot_json jsonb not null,
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_versions_store_ver
  on public.inventory_versions (store_id, version_number desc);

create index if not exists idx_inventory_versions_created_at
  on public.inventory_versions (created_at desc);

create table if not exists public.promotion_versions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references public.stores(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  version_number integer not null,
  source text not null check (source in ('manual', 'csv', 'ocr', 'restore')),
  change_summary text,
  snapshot_json jsonb not null,
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists idx_promotion_versions_store_ver
  on public.promotion_versions (store_id, version_number desc);

create index if not exists idx_promotion_versions_created_at
  on public.promotion_versions (created_at desc);

create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  source text not null,
  filename text,
  row_count integer not null default 0,
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists idx_import_batches_created_at
  on public.import_batches (created_at desc);
