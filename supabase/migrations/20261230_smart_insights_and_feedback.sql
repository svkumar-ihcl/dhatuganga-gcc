-- Migration: Proactive Demand Events (Smart Insights) & Two-Way User Feedback
-- Created: 2026-12-30

create table if not exists public.demand_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_type text not null check (
    event_type in ('festival', 'school_college', 'local_event', 'weather', 'horeca_weekend')
  ),
  region text not null default 'AE',
  start_date date not null,
  end_date date not null,
  recommended_categories text[] not null,
  demand_multiplier numeric(4,2) not null default 1.50,
  insight_message text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_demand_events_active_dates
  on public.demand_events (is_active, start_date, end_date);

create table if not exists public.user_feedback (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references public.stores(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  sku_id uuid references public.skus(id) on delete set null,
  role text,
  channel text not null default 'voice' check (channel in ('voice', 'web', 'whatsapp')),
  sentiment text not null default 'neutral' check (sentiment in ('positive', 'neutral', 'negative')),
  category text not null default 'app_ux' check (
    category in ('pricing', 'quality', 'delivery', 'missing_sku', 'app_ux', 'praise')
  ),
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_feedback_store_created
  on public.user_feedback (store_id, created_at desc);

-- Idempotent seed of 6 realistic GCC demand events mapped to catalog categories
insert into public.demand_events (title, event_type, region, start_date, end_date, recommended_categories, demand_multiplier, insight_message, is_active)
select
  'Eid & Ramadan Family Feast Prep',
  'festival',
  'AE',
  current_date,
  current_date + interval '30 days',
  array['Staples & Grains', 'Edible Oils & Ghee', 'Sweeteners', 'Chocolates & Dry Fruits'],
  1.85,
  'Families stock up early on 5kg Basmati Rice, Cooking Oil, Sugar, and Dry Fruits ahead of Eid & Ramadan gatherings.',
  true
where not exists (select 1 from public.demand_events where title = 'Eid & Ramadan Family Feast Prep');

insert into public.demand_events (title, event_type, region, start_date, end_date, recommended_categories, demand_multiplier, insight_message, is_active)
select
  'Diwali & Onam Diaspora Celebration',
  'festival',
  'AE',
  current_date + interval '3 days',
  current_date + interval '25 days',
  array['Sweeteners', 'Edible Oils & Ghee', 'Spices & Condiments', 'Chocolates & Dry Fruits'],
  1.75,
  'High diaspora demand in Deira, Karama & Abu Dhabi for Ghee, Sugar, Heritage Masalas, and festive Dry Fruit packs.',
  true
where not exists (select 1 from public.demand_events where title = 'Diwali & Onam Diaspora Celebration');

insert into public.demand_events (title, event_type, region, start_date, end_date, recommended_categories, demand_multiplier, insight_message, is_active)
select
  'Back-to-School & College Annual Day Rush',
  'school_college',
  'AE',
  current_date,
  current_date + interval '21 days',
  array['Packaged Foods & Snacks', 'Beverages', 'Dairy & Bakery'],
  1.55,
  'Morning tiffin and campus break traffic boosts impulse Biscuits, Juice packs, Tea, and Bakery cartons.',
  true
where not exists (select 1 from public.demand_events where title = 'Back-to-School & College Annual Day Rush');

insert into public.demand_events (title, event_type, region, start_date, end_date, recommended_categories, demand_multiplier, insight_message, is_active)
select
  'Dubai & Sharjah Match Night Surge',
  'local_event',
  'AE',
  current_date,
  current_date + interval '14 days',
  array['Beverages', 'Packaged Foods & Snacks'],
  1.65,
  'Evening cricket and football screenings drive 65% higher cold-beverage and snack carton turnover.',
  true
where not exists (select 1 from public.demand_events where title = 'Dubai & Sharjah Match Night Surge');

insert into public.demand_events (title, event_type, region, start_date, end_date, recommended_categories, demand_multiplier, insight_message, is_active)
select
  'GCC Summer Hydration & Cooling Peak',
  'weather',
  'AE',
  current_date,
  current_date + interval '45 days',
  array['Beverages', 'Dairy & Bakery'],
  1.80,
  'Rising afternoon temperatures accelerate 500ml Mineral Water cases and chilled beverage restocks.',
  true
where not exists (select 1 from public.demand_events where title = 'GCC Summer Hydration & Cooling Peak');

insert into public.demand_events (title, event_type, region, start_date, end_date, recommended_categories, demand_multiplier, insight_message, is_active)
select
  'Weekend HoReCa & Baqala Catering Spike',
  'horeca_weekend',
  'AE',
  current_date,
  current_date + interval '10 days',
  array['Staples & Grains', 'Spices & Condiments', 'Edible Oils & Ghee'],
  1.45,
  'Thursday-Sunday catering and cafeteria orders lift bulk Rice, Masala, and Cooking Oil movement.',
  true
where not exists (select 1 from public.demand_events where title = 'Weekend HoReCa & Baqala Catering Spike');
