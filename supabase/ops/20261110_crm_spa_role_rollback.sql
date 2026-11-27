-- Rollback runbook for 20261110120000_crm_spa_role.sql (ADR-119).
-- Drops every "SPA ..." policy, which returns the 'spa' role to zero data
-- access. Diana's and Angela's policies are untouched.
--
-- To lock the SPA login out completely, also delete or ban the auth user
-- spa@crm.ecovila.local (Supabase dashboard -> Authentication).
--
-- Migration-ledger procedure after a rollback:
--   supabase migration repair --status reverted 20261110120000
-- and remove that migration file from the repository (or supersede it with a
-- new migration), so a later deployment does not re-apply it unexpectedly.

begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

drop policy if exists "SPA can read rooms" on public.rooms;
drop policy if exists "SPA can read towel counts" on public.crm_towel_counts;
drop policy if exists "SPA can add towel counts" on public.crm_towel_counts;
drop policy if exists "SPA can update towel counts" on public.crm_towel_counts;
drop policy if exists "SPA can read complaints" on public.complaints;
drop policy if exists "SPA can mark complaints solved" on public.complaints;
drop policy if exists "SPA manages own complaint read state" on public.complaint_read_state;
drop policy if exists "SPA can read booking failures" on public.booking_failures;

commit;
