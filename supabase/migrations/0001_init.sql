-- Fitness app schema. Run once in the Supabase SQL editor.
-- Single-user app: every table is readable and writable only by the owner
-- listed in app_owner. Server jobs use the service role key, which bypasses RLS.

create table if not exists app_owner (
  email text primary key
);

create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_owner where email = lower(auth.jwt() ->> 'email'))
$$;

-- Raw Garmin responses, kept so field mapping can be fixed without re-fetching.
create table if not exists garmin_raw (
  id bigint generated always as identity primary key,
  endpoint text not null,
  request_params jsonb,
  status int,
  payload jsonb,
  fetched_at timestamptz not null default now()
);
create index if not exists garmin_raw_endpoint_idx on garmin_raw (endpoint, fetched_at desc);

create table if not exists activities (
  id text primary key,                  -- Garmin activity id
  start_time timestamptz not null,
  activity_type text not null,          -- e.g. running, strength_training
  name text,
  duration_s numeric,
  distance_m numeric,
  avg_hr int,
  max_hr int,
  calories numeric,
  avg_pace_s_per_km numeric,
  training_load numeric,
  raw jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists activities_start_idx on activities (start_time desc);

create table if not exists lift_sets (
  id bigint generated always as identity primary key,
  activity_id text not null references activities (id) on delete cascade,
  set_index int not null,
  exercise text,
  category text,
  muscle_groups text[] not null default '{}',
  reps int,
  weight_kg numeric,
  duration_s numeric,
  unique (activity_id, set_index)
);

create table if not exists daily_health (
  date date primary key,
  sleep_seconds int,
  sleep_score int,
  hrv_overnight_ms numeric,
  hrv_baseline_low numeric,
  hrv_baseline_high numeric,
  resting_hr int,
  total_kcal numeric,
  active_kcal numeric,
  steps int,
  training_readiness int,
  vo2max numeric,
  race_pred_5k_s int,
  race_pred_10k_s int,
  raw jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists body_measurements (
  id bigint generated always as identity primary key,
  measured_at timestamptz not null,
  source text not null,                 -- xiaomi, manual
  weight_kg numeric,
  body_fat_pct numeric,
  bmi numeric,
  waist_cm numeric,
  created_at timestamptz not null default now(),
  unique (source, measured_at)
);
create index if not exists body_measurements_time_idx on body_measurements (measured_at desc);

create table if not exists meals (
  id uuid primary key default gen_random_uuid(),
  eaten_at timestamptz not null default now(),
  description text,
  photo_path text,                      -- path in the meal-photos bucket
  provider text,                        -- gemini, claude, manual, saved
  ai_raw jsonb,
  confidence text,
  kcal numeric not null default 0,
  protein_g numeric not null default 0,
  carbs_g numeric not null default 0,
  fat_g numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists meals_time_idx on meals (eaten_at desc);

create table if not exists meal_items (
  id bigint generated always as identity primary key,
  meal_id uuid not null references meals (id) on delete cascade,
  name text not null,
  grams numeric,
  kcal numeric not null default 0,
  protein_g numeric not null default 0,
  carbs_g numeric not null default 0,
  fat_g numeric not null default 0
);

create table if not exists saved_meals (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kcal numeric not null,
  protein_g numeric not null,
  carbs_g numeric not null,
  fat_g numeric not null,
  use_count int not null default 0,
  last_used_at timestamptz
);

-- One row per day type. "overridden" means the user set it and the app
-- should stop suggesting changes.
create table if not exists targets (
  day_type text primary key check (day_type in ('run', 'lift', 'both', 'rest')),
  kcal numeric,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  overridden boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into targets (day_type) values ('run'), ('lift'), ('both'), ('rest')
on conflict (day_type) do nothing;

-- Manual override of today's day type from the Today screen.
create table if not exists day_overrides (
  date date primary key,
  day_type text not null check (day_type in ('run', 'lift', 'both', 'rest'))
);

create table if not exists settings (
  key text primary key,
  value jsonb not null
);
insert into settings (key, value) values
  ('height_cm', '170'),
  ('weight_band_kg', '[65, 70]'),
  ('runs_per_week_target', '2'),
  ('food_ai_provider', '"gemini"')
on conflict (key) do nothing;

-- Row level security: owner only.
do $$
declare t text;
begin
  foreach t in array array['garmin_raw','activities','lift_sets','daily_health','body_measurements',
                           'meals','meal_items','saved_meals','targets','day_overrides','settings']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists owner_all on %I', t);
    execute format('create policy owner_all on %I for all to authenticated using (is_owner()) with check (is_owner())', t);
  end loop;
end $$;

alter table app_owner enable row level security;

-- Private bucket for meal photos.
insert into storage.buckets (id, name, public)
values ('meal-photos', 'meal-photos', false)
on conflict (id) do nothing;

drop policy if exists meal_photos_owner on storage.objects;
create policy meal_photos_owner on storage.objects for all to authenticated
  using (bucket_id = 'meal-photos' and is_owner())
  with check (bucket_id = 'meal-photos' and is_owner());

-- Keeps the free project active even on days nothing else happens.
create or replace function keep_alive() returns timestamptz
language sql security definer set search_path = public as $$ select now() $$;
