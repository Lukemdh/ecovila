-- ADR-119: SPA CRM role — sees only the Ștergare (towels) and Probleme tabs.
--
-- Login "spa" = auth user spa@crm.ecovila.local with app_metadata.role = 'spa'.
-- Every existing authenticated policy names diana/angela explicitly, so a new
-- role starts with NO data access. This migration grants exactly what the two
-- tabs read and write, and nothing else:
--
--   Ștergare  (admin/js/crm-towels.js)
--     rooms                 read (the anon "Public can read rooms" policy does
--                           not cover logged-in users)
--     crm_towel_counts      read, add, update — no delete; a write must be
--                           stamped with the SPA user's own id
--   Probleme  (admin/js/crm-complaints.js)
--     complaints            read; flip a NEW complaint to solved, as yourself
--     complaint_read_state  own "last seen" row only (unread badge)
--     booking_failures      read (the failed-bookings list on that tab)
--
-- Reservations, finance, payments, guest notes, photos, pricing and holidays
-- stay closed to this role. Staff edge functions already reject it
-- (requireStaffRole allowlists never include 'spa').
--
-- Each grant is its own "SPA ..." policy, so withdrawing the role is a matter
-- of dropping these policies; Diana's and Angela's policies are not touched.
-- Table-level GRANTs to authenticated already exist for all five tables.
-- Realtime postgres_changes honour these SELECT policies, so live refresh of
-- both tabs works. The role helper and auth.uid() are wrapped in (select ...)
-- so they are evaluated once per statement (ADR-115).

begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

-- Ștergare ------------------------------------------------------------------

drop policy if exists "SPA can read rooms" on public.rooms;
create policy "SPA can read rooms"
  on public.rooms
  for select
  to authenticated
  using ((select public.ecovila_app_role()) = 'spa');

drop policy if exists "SPA can read towel counts" on public.crm_towel_counts;
create policy "SPA can read towel counts"
  on public.crm_towel_counts
  for select
  to authenticated
  using ((select public.ecovila_app_role()) = 'spa');

-- The towels tab saves with an upsert (INSERT ... ON CONFLICT DO UPDATE), which
-- needs both the insert and the update policy below.
drop policy if exists "SPA can add towel counts" on public.crm_towel_counts;
create policy "SPA can add towel counts"
  on public.crm_towel_counts
  for insert
  to authenticated
  with check (
    (select public.ecovila_app_role()) = 'spa'
    and updated_by = (select auth.uid())
  );

drop policy if exists "SPA can update towel counts" on public.crm_towel_counts;
create policy "SPA can update towel counts"
  on public.crm_towel_counts
  for update
  to authenticated
  using ((select public.ecovila_app_role()) = 'spa')
  with check (
    (select public.ecovila_app_role()) = 'spa'
    and updated_by = (select auth.uid())
  );

-- Probleme ------------------------------------------------------------------

drop policy if exists "SPA can read complaints" on public.complaints;
create policy "SPA can read complaints"
  on public.complaints
  for select
  to authenticated
  using ((select public.ecovila_app_role()) = 'spa');

-- The only complaint write in the UI is markComplaintSolved (status new ->
-- solved, solved_by = the viewer). Unlike Diana and Angela, SPA cannot reopen a
-- solved complaint or solve one in someone else's name.
drop policy if exists "SPA can mark complaints solved" on public.complaints;
create policy "SPA can mark complaints solved"
  on public.complaints
  for update
  to authenticated
  using (
    (select public.ecovila_app_role()) = 'spa'
    and status = 'new'
  )
  with check (
    (select public.ecovila_app_role()) = 'spa'
    and status = 'solved'
    and solved_by = (select auth.uid())
  );

drop policy if exists "SPA manages own complaint read state" on public.complaint_read_state;
create policy "SPA manages own complaint read state"
  on public.complaint_read_state
  for all
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.ecovila_app_role()) = 'spa'
  )
  with check (
    user_id = (select auth.uid())
    and (select public.ecovila_app_role()) = 'spa'
  );

drop policy if exists "SPA can read booking failures" on public.booking_failures;
create policy "SPA can read booking failures"
  on public.booking_failures
  for select
  to authenticated
  using ((select public.ecovila_app_role()) = 'spa');

commit;
