-- Migration: Demo Multi-Role Users, Store Metadata & WhatsApp Asset Logs
-- Created: 2026-12-30

-- 1. Additive optional columns on public.stores
alter table public.stores
  add column if not exists whatsapp_opt_in boolean not null default true,
  add column if not exists country_code text not null default 'AE',
  add column if not exists tax_rate_pct numeric(5,2) not null default 5.00,
  add column if not exists reliability_score integer not null default 100;

-- 2. WhatsApp delivery & mock-audit log table
create table if not exists public.whatsapp_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references public.stores(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  phone_e164 text not null,
  asset_type text not null,
  status text not null,
  provider_message_id text,
  payload_preview text,
  created_at timestamptz not null default now()
);

create index if not exists idx_whatsapp_logs_store_created
  on public.whatsapp_logs (store_id, created_at desc);

-- 3. Ensure app_users role check supports all 6 production/demo roles + legacy 'supplier'
do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'app_users_role_check'
  ) then
    alter table public.app_users drop constraint app_users_role_check;
  end if;
  alter table public.app_users
    add constraint app_users_role_check check (
      role in (
        'superadmin',
        'supplier',
        'supplier_admin',
        'supplier_ops',
        'store_owner',
        'store_manager',
        'superstore_buyer'
      )
    );
exception
  when undefined_table then null;
end $$;

-- 4. Idempotent seed of demo users across all 6 roles
insert into public.app_users (email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active)
select 'admin@dhatuganga.shop', 'Dhatuganga Superadmin', '+971500000001', 'superadmin', null, null, 'en', true
where not exists (select 1 from public.app_users where lower(email) = 'admin@dhatuganga.shop');

insert into public.app_users (email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active)
select 'supplier.admin@dhatuganga.shop', 'Al Khaleej Supplier Admin', '+971501112201', 'supplier_admin', null,
  (select id from public.suppliers order by company_name asc limit 1),
  'en', true
where not exists (select 1 from public.app_users where lower(email) = 'supplier.admin@dhatuganga.shop');

insert into public.app_users (email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active)
select 'supplier.ops@dhatuganga.shop', 'Emirates Oils Dispatch Ops', '+971501112202', 'supplier_ops', null,
  (select id from public.suppliers where company_name ilike '%Emirates%' limit 1),
  'hinglish', true
where not exists (select 1 from public.app_users where lower(email) = 'supplier.ops@dhatuganga.shop');

insert into public.app_users (email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active)
select 'salim@almadinamart.ae', 'Salim Al Hashimi', '+971502223301', 'store_owner',
  coalesce(
    (select id from public.stores where id = '22222222-2222-4222-8222-222222220001'),
    (select id from public.stores order by name asc limit 1)
  ),
  null, 'hinglish', true
where not exists (select 1 from public.app_users where lower(email) = 'salim@almadinamart.ae');

insert into public.app_users (email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active)
select 'manager@alnoorbaqala.ae', 'Rashid Al Noor Manager', '+971502223302', 'store_manager',
  coalesce(
    (select id from public.stores where id = '22222222-2222-4222-8222-222222220002'),
    (select id from public.stores order by name asc limit 1)
  ),
  null, 'ar', true
where not exists (select 1 from public.app_users where lower(email) = 'manager@alnoorbaqala.ae');

insert into public.app_users (email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active)
select 'buyer@jebelalisuperstore.ae', 'Jebel Ali Superstore Buyer', '+971502223303', 'superstore_buyer',
  coalesce(
    (select id from public.stores where name ilike '%SUPERSTORE%' order by name asc limit 1),
    (select id from public.stores order by name asc limit 1)
  ),
  null, 'en', true
where not exists (select 1 from public.app_users where lower(email) = 'buyer@jebelalisuperstore.ae');
