-- Existing schema default privileges grant ALL to service_role; narrow these new tables.
revoke all on risk_dashboard.fred_series, risk_dashboard.fred_observations, risk_dashboard.fred_sync_runs from service_role;
grant select, insert, update on risk_dashboard.fred_series, risk_dashboard.fred_observations, risk_dashboard.fred_sync_runs to service_role;
