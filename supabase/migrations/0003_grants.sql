-- New Supabase projects don't grant table access to the API roles by default.
-- Row level security (owner only) still applies to `authenticated`;
-- `service_role` is used only by server jobs.
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to authenticated, service_role;
grant all on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant all on sequences to authenticated, service_role;
