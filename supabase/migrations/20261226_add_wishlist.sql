-- Migration: Add store_wishlist table for Back-in-Stock & Unmet Demand Capture
-- Created: 2026-12-26

create table if not exists public.store_wishlist (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  supplier_id uuid references public.suppliers(id) on delete set null,
  sku_id uuid references public.skus(id) on delete set null,
  requested_item_name text not null,
  requested_qty numeric(12,2) not null check (requested_qty > 0),
  unit text not null default 'units',
  notes text,
  notify_channel text not null default 'both' check (notify_channel in ('call', 'whatsapp', 'both')),
  status text not null default 'open' check (status in ('open', 'back_in_stock', 'notified', 'ordered', 'cancelled')),
  created_at timestamptz not null default now(),
  notified_at timestamptz
);

create index if not exists idx_store_wishlist_store_id on public.store_wishlist (store_id);
create index if not exists idx_store_wishlist_supplier_id on public.store_wishlist (supplier_id);
create index if not exists idx_store_wishlist_sku_id on public.store_wishlist (sku_id);
create index if not exists idx_store_wishlist_status on public.store_wishlist (status);

alter table public.store_wishlist enable row level security;

-- Store owners/admins can SELECT, INSERT, and UPDATE their own store's wishlist rows
drop policy if exists "store_owners_select_own_wishlist" on public.store_wishlist;
create policy "store_owners_select_own_wishlist"
  on public.store_wishlist
  for select
  using (
    exists (
      select 1
      from public.app_users u
      where u.id = auth.uid()
        and u.active = true
        and u.role = 'store_owner'
        and u.store_id = store_wishlist.store_id
    )
  );

drop policy if exists "store_owners_insert_own_wishlist" on public.store_wishlist;
create policy "store_owners_insert_own_wishlist"
  on public.store_wishlist
  for insert
  with check (
    exists (
      select 1
      from public.app_users u
      where u.id = auth.uid()
        and u.active = true
        and u.role = 'store_owner'
        and u.store_id = store_wishlist.store_id
    )
  );

drop policy if exists "store_owners_update_own_wishlist" on public.store_wishlist;
create policy "store_owners_update_own_wishlist"
  on public.store_wishlist
  for update
  using (
    exists (
      select 1
      from public.app_users u
      where u.id = auth.uid()
        and u.active = true
        and u.role = 'store_owner'
        and u.store_id = store_wishlist.store_id
    )
  )
  with check (
    exists (
      select 1
      from public.app_users u
      where u.id = auth.uid()
        and u.active = true
        and u.role = 'store_owner'
        and u.store_id = store_wishlist.store_id
    )
  );

-- Suppliers can SELECT wishlist rows matching their supplier_id or unmatched demand (supplier_id IS NULL)
drop policy if exists "suppliers_select_matching_or_unmatched_wishlist" on public.store_wishlist;
create policy "suppliers_select_matching_or_unmatched_wishlist"
  on public.store_wishlist
  for select
  using (
    exists (
      select 1
      from public.app_users u
      where u.id = auth.uid()
        and u.active = true
        and u.role = 'supplier'
        and (store_wishlist.supplier_id is null or u.supplier_id = store_wishlist.supplier_id)
    )
  );

-- Superadmins have full access
drop policy if exists "superadmin_full_access_wishlist" on public.store_wishlist;
create policy "superadmin_full_access_wishlist"
  on public.store_wishlist
  for all
  using (
    exists (
      select 1
      from public.app_users u
      where u.id = auth.uid()
        and u.active = true
        and u.role = 'superadmin'
    )
  )
  with check (
    exists (
      select 1
      from public.app_users u
      where u.id = auth.uid()
        and u.active = true
        and u.role = 'superadmin'
    )
  );
