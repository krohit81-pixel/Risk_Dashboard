-- Isolated, additive FRED persistence; no policies for browser roles.
create table if not exists risk_dashboard.fred_series (
 id text primary key,
 metadata jsonb not null default '{}'::jsonb,
 last_success_at timestamptz,
 last_checked_at timestamptz,
 next_check_at timestamptz,
 lease_until timestamptz,
 lease_token text,
 error text,
 observation_count integer not null default 0
);
create table if not exists risk_dashboard.fred_observations (
 series_id text not null references risk_dashboard.fred_series(id),
 observation_date date not null,
 value double precision check (value > '-Infinity'::float8 and value < 'Infinity'::float8),
 fetched_at timestamptz not null default now(),
 primary key (series_id, observation_date)
);
create table if not exists risk_dashboard.fred_sync_runs (
 id uuid primary key,
 started_at timestamptz not null default now(),
 finished_at timestamptz,
 result jsonb not null default '{}'::jsonb
);
alter table risk_dashboard.fred_series enable row level security;
alter table risk_dashboard.fred_observations enable row level security;
alter table risk_dashboard.fred_sync_runs enable row level security;
revoke all on risk_dashboard.fred_series, risk_dashboard.fred_observations, risk_dashboard.fred_sync_runs from anon, authenticated;
grant select, insert, update on risk_dashboard.fred_series, risk_dashboard.fred_observations, risk_dashboard.fred_sync_runs to service_role;
