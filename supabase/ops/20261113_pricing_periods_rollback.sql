-- ADR-120 rollback. pricing_tiers keeps whatever the last compile wrote:
-- valid rows understood by the unchanged booking engine.
-- Apply individually; then: supabase migration repair --status reverted 20261113120000
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.pricing_tiers in share row exclusive mode;
lock table public.pricing_periods, public.pricing_period_rates in share row exclusive mode;
select revision from public.pricing_schedule_state where id for update;

drop policy "CRM staff can read pricing_tiers" on public.pricing_tiers;
create policy "CRM staff can manage pricing_tiers" on public.pricing_tiers
  for all to authenticated
  using ((select public.ecovila_app_role()) = ANY (ARRAY['diana'::text, 'angela'::text]))
  with check ((select public.ecovila_app_role()) = ANY (ARRAY['diana'::text, 'angela'::text]));
grant insert, update, delete, truncate on public.pricing_tiers to anon, authenticated;
alter table public.pricing_tiers drop constraint pricing_tiers_adult_price_positive;

drop function public.pricing_schedule_apply(jsonb, bigint, date, text, boolean);
drop function public.pricing_schedule_snapshot();
drop function public.pricing_input_date(jsonb);
drop function public.pricing_validate_rates(jsonb);
drop function public.pricing_schedule_error(text, jsonb, boolean);
drop function public.pricing_schedule_changes(jsonb, jsonb, date);
drop function public.pricing_schedule_segments(jsonb, date, uuid[]);
drop function public.pricing_write_projection(date);
drop function public.pricing_compiled_boundaries(date);
drop function public.pricing_schedule_divergence(date);
drop function public.pricing_period_candidates(jsonb, date);
drop function public.pricing_period_source(jsonb, date);
drop function public.pricing_periods_document(date);
drop function public.pricing_projection_matrix(date);
drop function public.pricing_holidays_digest();
drop function public.pricing_business_today();

drop table public.pricing_period_rates;
drop table public.pricing_schedule_log;
drop table public.pricing_schedule_state;
drop table public.pricing_periods;
commit;
