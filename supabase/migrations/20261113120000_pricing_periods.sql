-- ADR-120. Apply this file individually, then repair the migration ledger (ADR-023).
-- The engine continues to read pricing_tiers. Historical rows are immutable here.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table public.pricing_periods (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('base', 'temporary')),
  label text check (label is null or pg_catalog.char_length(pg_catalog.btrim(label)) between 1 and 80),
  first_night date not null,
  last_night date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  archived_by uuid,
  archived_at timestamptz,
  constraint pricing_periods_shape check (
    (kind = 'base' and last_night is null) or
    (kind = 'temporary' and last_night is not null and last_night >= first_night
      and last_night - first_night + 1 <= 366)
  ),
  constraint pricing_periods_no_overlap exclude using gist (
    daterange(first_night, last_night, '[]') with &&
  ) where (kind = 'temporary' and archived_at is null)
);
create unique index pricing_periods_base_date_unique on public.pricing_periods (first_night)
  where kind = 'base' and archived_at is null;

create table public.pricing_period_rates (
  period_id uuid not null references public.pricing_periods(id) on delete restrict,
  nights_tier integer not null check (nights_tier in (1, 2, 3)),
  day_type text not null check (day_type in ('weekday', 'holiday')),
  adult_price integer not null check (adult_price between 1 and 100000),
  kid_price integer not null check (kid_price between 0 and 100000),
  primary key (period_id, nights_tier, day_type)
);
create table public.pricing_schedule_state (
  id boolean primary key default true check (id),
  revision bigint not null check (revision >= 0)
);
insert into public.pricing_schedule_state (revision) values (0);
create table public.pricing_schedule_log (
  revision bigint primary key,
  actor uuid,
  created_at timestamptz not null default now(),
  cutoff date not null,
  ops jsonb not null,
  periods_before jsonb not null,
  periods_after jsonb not null,
  projection_before jsonb not null
);
alter table public.pricing_periods enable row level security;
alter table public.pricing_period_rates enable row level security;
alter table public.pricing_schedule_state enable row level security;
alter table public.pricing_schedule_log enable row level security;
revoke all on table public.pricing_periods from public, anon, authenticated;
revoke all on table public.pricing_period_rates from public, anon, authenticated;
revoke all on table public.pricing_schedule_state from public, anon, authenticated;
revoke all on table public.pricing_schedule_log from public, anon, authenticated;

drop policy "CRM staff can manage pricing_tiers" on public.pricing_tiers;
create policy "CRM staff can read pricing_tiers" on public.pricing_tiers
  for select to authenticated
  using ((select public.ecovila_app_role()) = any (array['diana','angela']));
revoke insert, update, delete, truncate on public.pricing_tiers from anon, authenticated;
alter table public.pricing_tiers add constraint pricing_tiers_adult_price_positive
  check (adult_price > 0) not valid;
alter table public.pricing_tiers validate constraint pricing_tiers_adult_price_positive;

create function public.pricing_business_today() returns date
language sql volatile set search_path = '' as $$
  -- clock_timestamp(), not transaction-start now(): a lock wait can cross midnight.
  -- DST: 2027-03-27 22:30Z -> March 28; 2026-10-24 21:30Z -> October 25.
  select (pg_catalog.clock_timestamp() at time zone 'Europe/Chisinau')::date;
$$;
revoke all on function public.pricing_business_today() from public, anon, authenticated;

create function public.pricing_holidays_digest() returns text
language sql stable set search_path = '' as $$
  select pg_catalog.md5(coalesce(pg_catalog.string_agg(pg_catalog.to_char(h.date, 'MM-DD'), ','
    order by pg_catalog.to_char(h.date, 'MM-DD')), '')) from public.holidays h;
$$;
revoke all on function public.pricing_holidays_digest() from public, anon, authenticated;

create function public.pricing_projection_matrix(p_date date) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'nights_tier', k.tier, 'day_type', k.day_type,
    'adult_price', r.adult_price, 'kid_price', r.kid_price) order by k.tier, k.day_type)
  from pg_catalog.generate_series(1, 3) k0(tier)
  cross join (values ('holiday'), ('weekday')) dt(day_type)
  cross join lateral (select k0.tier, dt.day_type) k
  left join lateral (
    select t.adult_price, t.kid_price from public.pricing_tiers t
    where t.nights_tier = k.tier and t.day_type = k.day_type
    -- Same per-key newest <= date / earliest fallback as findPricingRow.
    order by (t.effective_from <= p_date) desc,
      case when t.effective_from <= p_date then t.effective_from end desc,
      case when t.effective_from > p_date then t.effective_from end asc,
      case when t.effective_from <= p_date then t.created_at end desc,
      t.created_at asc limit 1
  ) r on true;
$$;
revoke all on function public.pricing_projection_matrix(date) from public, anon, authenticated;

create function public.pricing_periods_document(p_cutoff date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'label', p.label,
    'first_night', p.first_night, 'last_night', p.last_night,
    'created_at', p.created_at, 'updated_at', p.updated_at,
    'status', case when p.first_night >= p_cutoff then 'future'
      when p.kind = 'temporary' and p.last_night >= p_cutoff then 'ongoing'
      when p.kind = 'base' and not exists (
        select 1 from public.pricing_periods b where b.archived_at is null and b.kind = 'base'
          and b.first_night > p.first_night and b.first_night <= p_cutoff
      ) then 'ongoing' else 'completed' end,
    'rates', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'nights_tier', r.nights_tier, 'day_type', r.day_type,
      'adult_price', r.adult_price, 'kid_price', r.kid_price)
      order by r.nights_tier, r.day_type)
      from public.pricing_period_rates r where r.period_id = p.id)
  ) order by p.first_night, p.kind), '[]'::jsonb)
  from public.pricing_periods p where p.archived_at is null;
$$;
revoke all on function public.pricing_periods_document(date) from public, anon, authenticated;

-- JSON inputs keep previews and comparisons pure, including the pre-mutation schedule.
create function public.pricing_period_source(p_periods jsonb, p_date date) returns jsonb
language sql immutable set search_path = '' as $$
  select p from pg_catalog.jsonb_array_elements(p_periods) p
  where (p->>'first_night')::date <= p_date
    and (p->>'kind' = 'base' or (p->>'last_night')::date >= p_date)
  order by (p->>'kind' = 'temporary') desc, (p->>'first_night')::date desc limit 1;
$$;
revoke all on function public.pricing_period_source(jsonb, date) from public, anon, authenticated;

create function public.pricing_period_candidates(p_periods jsonb, p_cutoff date)
returns table (d date)
language sql immutable set search_path = '' as $$
  select p_cutoff union
  select (p->>'first_night')::date from pg_catalog.jsonb_array_elements(p_periods) p
    where (p->>'first_night')::date > p_cutoff union
  select (p->>'last_night')::date + 1 from pg_catalog.jsonb_array_elements(p_periods) p
    where p->>'kind' = 'temporary' and (p->>'last_night')::date + 1 > p_cutoff;
$$;
revoke all on function public.pricing_period_candidates(jsonb, date) from public, anon, authenticated;

create function public.pricing_schedule_divergence(p_cutoff date) returns date
language sql stable set search_path = '' as $$
  with periods as (select public.pricing_periods_document(p_cutoff) as doc),
  dates as (
    select d from periods, public.pricing_period_candidates(doc, p_cutoff)
    union select effective_from from public.pricing_tiers where effective_from >= p_cutoff
  )
  select pg_catalog.min(d) from dates, periods
  where public.pricing_projection_matrix(d) is distinct from
    public.pricing_period_source(doc, d)->'rates';
  -- The final candidate tests the unbounded tail as well.
$$;
revoke all on function public.pricing_schedule_divergence(date) from public, anon, authenticated;

create function public.pricing_compiled_boundaries(p_cutoff date)
returns table (effective_from date, nights_tier integer, day_type text, adult_price integer, kid_price integer)
language sql stable set search_path = '' as $$
  with periods as (select public.pricing_periods_document(p_cutoff) doc),
  matrices as (
    select d, public.pricing_period_source(doc, d)->'rates' rates
    from periods, public.pricing_period_candidates(doc, p_cutoff)
  ), compared as (
    select d, rates, pg_catalog.lag(rates, 1, public.pricing_projection_matrix(p_cutoff - 1))
      over (order by d) previous from matrices
  )
  select d, (r->>'nights_tier')::integer, r->>'day_type',
    (r->>'adult_price')::integer, (r->>'kid_price')::integer
  from compared cross join lateral pg_catalog.jsonb_array_elements(rates) r
  where rates is distinct from previous;
$$;
revoke all on function public.pricing_compiled_boundaries(date) from public, anon, authenticated;

create function public.pricing_write_projection(p_cutoff date) returns void
language plpgsql set search_path = '' as $$
begin
  -- Compilation compares to cutoff - 1, whose historical rows survive the delete.
  -- No helper needs definer rights: these run within the caller RPC's definer context.
  delete from public.pricing_tiers where effective_from >= p_cutoff;
  insert into public.pricing_tiers (effective_from, nights_tier, day_type, adult_price, kid_price)
    select * from public.pricing_compiled_boundaries(p_cutoff);
end;
$$;
revoke all on function public.pricing_write_projection(date) from public, anon, authenticated;

create function public.pricing_schedule_segments(p_periods jsonb, p_cutoff date, p_speculative uuid[])
returns jsonb language sql immutable set search_path = '' as $$
  with sources as (
    select d, public.pricing_period_source(p_periods, d) src
    from public.pricing_period_candidates(p_periods, p_cutoff)
  ), compared as (
    select *, pg_catalog.lag(src->>'id') over (order by d) prev from sources
  ), boundaries as (
    select d, src from compared where src->>'id' is distinct from prev
  ), spans as (
    select *, pg_catalog.lead(d) over (order by d) - 1 until from boundaries
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'from', d, 'until', until, 'source_period_id', src->'id',
    'source_kind', src->'kind', 'source_label', src->'label', 'rates', src->'rates'
  ) || case when (src->>'id')::uuid = any(p_speculative)
    then '{"speculative":true}'::jsonb else '{}'::jsonb end order by d), '[]'::jsonb) from spans;
$$;
revoke all on function public.pricing_schedule_segments(jsonb, date, uuid[]) from public, anon, authenticated;

create function public.pricing_schedule_changes(p_before jsonb, p_after jsonb, p_cutoff date)
returns jsonb language sql immutable set search_path = '' as $$
  with dates as (
    select d from public.pricing_period_candidates(p_before, p_cutoff)
    union select d from public.pricing_period_candidates(p_after, p_cutoff)
  ), matrices as (
    select d, public.pricing_period_source(p_before, d)->'rates' b,
      public.pricing_period_source(p_after, d)->'rates' a from dates
  ), compared as (
    select *, pg_catalog.row_number() over (order by d) n,
      pg_catalog.lag(b) over (order by d) pb, pg_catalog.lag(a) over (order by d) pa from matrices
  ), boundaries as (
    select d, b, a from compared where n = 1 or b is distinct from pb or a is distinct from pa
  ), spans as (
    select *, pg_catalog.lead(d) over (order by d) next_d from boundaries
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'from', d, 'until', next_d - 1, 'before_rates', b, 'after_rates', a,
    'resumes_on', next_d, 'resumes_rates', case when next_d is not null
      then public.pricing_period_source(p_after, next_d)->'rates' end
  ) order by d), '[]'::jsonb) from spans where b is distinct from a;
$$;
revoke all on function public.pricing_schedule_changes(jsonb, jsonb, date) from public, anon, authenticated;

create function public.pricing_schedule_error(p_code text, p_context jsonb, p_conflict boolean default false)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = case when p_conflict then 'PT409' else 'PT400' end,
    message = case p_code
      when 'invalid_input' then 'Datele introduse nu sunt valide.'
      when 'rates_invalid' then 'Introduceți toate cele șase tarife, în limitele permise.'
      when 'date_in_past' then 'Perioada nu poate începe în trecut.'
      when 'date_too_far' then 'Perioada poate începe cel mult peste 730 de zile.'
      when 'period_too_long' then 'Perioada specială poate avea cel mult 366 de nopți.'
      when 'period_not_found' then 'Perioada nu mai există sau a fost arhivată.'
      when 'period_started' then 'Perioada a început; modificați doar câmpurile permise.'
      when 'period_completed' then 'Perioada s-a încheiat și nu mai poate fi modificată.'
      when 'period_overlap' then 'Perioadele speciale nu se pot suprapune.'
      when 'base_date_taken' then 'Există deja un tarif standard care începe în această zi.'
      when 'revision_stale' then 'Programul a fost modificat. Reîncărcați datele.'
      when 'cutoff_changed' then 'Ziua de lucru s-a schimbat. Reîncărcați datele.'
      when 'holidays_changed' then 'Sărbătorile au fost modificate. Reîncărcați datele.'
      when 'schedule_diverged' then 'Tarifele publicate diferă de program. Solicitați verificarea lor.'
      else 'Operațiunea nu este permisă.' end,
    hint = p_code, detail = coalesce(p_context, '{}'::jsonb)::text;
end;
$$;
revoke all on function public.pricing_schedule_error(text, jsonb, boolean) from public, anon, authenticated;

create function public.pricing_validate_rates(p_rates jsonb) returns void
language plpgsql set search_path = '' as $$
declare r jsonb;
begin
  if pg_catalog.jsonb_typeof(p_rates) is distinct from 'array' then
    perform public.pricing_schedule_error('rates_invalid', '{}'::jsonb);
  end if;
  if pg_catalog.jsonb_array_length(p_rates) <> 6 then
    perform public.pricing_schedule_error('rates_invalid', '{}'::jsonb);
  end if;
  for r in select value from pg_catalog.jsonb_array_elements(p_rates) loop
    if pg_catalog.jsonb_typeof(r) is distinct from 'object'
      or pg_catalog.jsonb_typeof(r->'nights_tier') is distinct from 'number'
      or coalesce(r->>'nights_tier', '') !~ '^[123]$'
      or coalesce(r->>'day_type', '') not in ('weekday', 'holiday')
      or pg_catalog.jsonb_typeof(r->'adult_price') is distinct from 'number'
      or pg_catalog.jsonb_typeof(r->'kid_price') is distinct from 'number'
      or coalesce(r->>'adult_price', '') !~ '^[0-9]{1,6}$'
      or coalesce(r->>'kid_price', '') !~ '^[0-9]{1,6}$' then
      perform public.pricing_schedule_error('rates_invalid', pg_catalog.jsonb_build_object('rate', r));
    end if;
    if (r->>'adult_price')::integer not between 1 and 100000
      or (r->>'kid_price')::integer not between 0 and 100000 then
      perform public.pricing_schedule_error('rates_invalid', pg_catalog.jsonb_build_object('rate', r));
    end if;
  end loop;
  if (select pg_catalog.count(distinct (item->>'nights_tier', item->>'day_type'))
      from pg_catalog.jsonb_array_elements(p_rates) item) <> 6 then
    perform public.pricing_schedule_error('rates_invalid', '{}'::jsonb);
  end if;
end;
$$;
revoke all on function public.pricing_validate_rates(jsonb) from public, anon, authenticated;

create function public.pricing_input_date(p_value jsonb) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if pg_catalog.jsonb_typeof(p_value) is distinct from 'string'
    or (p_value #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    perform public.pricing_schedule_error('invalid_input', pg_catalog.jsonb_build_object('date', p_value));
  end if;
  return (p_value #>> '{}')::date;
exception when invalid_datetime_format or datetime_field_overflow then
  perform public.pricing_schedule_error('invalid_input', pg_catalog.jsonb_build_object('date', p_value));
end;
$$;
revoke all on function public.pricing_input_date(jsonb) from public, anon, authenticated;

create function public.pricing_schedule_snapshot() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if public.ecovila_app_role() is distinct from 'diana' then
    raise exception using errcode = '42501', message = 'Acces permis doar Dianei.',
      hint = 'not_allowed', detail = '{}';
  end if;
  -- ONE SELECT: revision, day, holidays and periods share one statement snapshot.
  with day as materialized (select public.pricing_business_today() c)
  select pg_catalog.jsonb_build_object('revision', s.revision, 'cutoff', day.c,
    'holidays_digest', public.pricing_holidays_digest(),
    'periods', public.pricing_periods_document(day.c)) into result
  from public.pricing_schedule_state s cross join day where s.id;
  return result;
end;
$$;
revoke all on function public.pricing_schedule_snapshot() from public, anon, authenticated;
grant execute on function public.pricing_schedule_snapshot() to authenticated;

create function public.pricing_schedule_apply(
  p_ops jsonb, p_expected_revision bigint, p_expected_cutoff date,
  p_expected_holidays_digest text, p_dry_run boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c date; rev bigint; digest text; divergent date; affected integer;
  before_doc jsonb; after_doc jsonb; projection_doc jsonb; result jsonb;
  op jsonb; original jsonb; operation text; status text; pid uuid;
  period public.pricing_periods%rowtype;
  first_day date; last_day date; period_kind text; period_label text;
  created_ids uuid[] := '{}'::uuid[]; constraint_name text; conflict_doc jsonb;
begin
  if public.ecovila_app_role() is distinct from 'diana' then
    raise exception using errcode = '42501', message = 'Acces permis doar Dianei.',
      hint = 'not_allowed', detail = '{}';
  end if;
  if p_ops is null or p_expected_revision is null or p_expected_cutoff is null
    or p_expected_holidays_digest is null or p_dry_run is null then
    perform public.pricing_schedule_error('invalid_input', '{}'::jsonb);
  end if;
  lock table public.pricing_tiers in share row exclusive mode;
  lock table public.pricing_periods, public.pricing_period_rates in share row exclusive mode;
  select revision into rev from public.pricing_schedule_state where id for update;
  get diagnostics affected = row_count;
  if affected <> 1 then
    raise exception 'Starea programului de tarife este incompletă.';
  end if;
  c := public.pricing_business_today();
  digest := public.pricing_holidays_digest();
  if c <> p_expected_cutoff then
    perform public.pricing_schedule_error('cutoff_changed', pg_catalog.jsonb_build_object('cutoff', c), true);
  end if;
  if rev <> p_expected_revision then
    perform public.pricing_schedule_error('revision_stale', pg_catalog.jsonb_build_object('revision', rev), true);
  end if;
  if digest <> p_expected_holidays_digest then
    perform public.pricing_schedule_error('holidays_changed', pg_catalog.jsonb_build_object('holidays_digest', digest), true);
  end if;
  divergent := public.pricing_schedule_divergence(c);
  if divergent is not null then
    perform public.pricing_schedule_error('schedule_diverged', pg_catalog.jsonb_build_object('date', divergent), true);
  end if;
  if pg_catalog.jsonb_typeof(p_ops) is distinct from 'array' then
    perform public.pricing_schedule_error('invalid_input', '{}'::jsonb);
  end if;
  if pg_catalog.jsonb_array_length(p_ops) not between 1 and 10 then
    perform public.pricing_schedule_error('invalid_input', '{}'::jsonb);
  end if;
  before_doc := public.pricing_periods_document(c);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.effective_from, t.nights_tier, t.day_type), '[]'::jsonb)
    into projection_doc from public.pricing_tiers t where t.effective_from >= c;
  begin
    begin
      for op in select value from pg_catalog.jsonb_array_elements(p_ops) loop
        operation := op->>'op';
        if pg_catalog.jsonb_typeof(op) is distinct from 'object'
          or operation is null or operation not in ('create', 'update', 'archive') then
          perform public.pricing_schedule_error('invalid_input', pg_catalog.jsonb_build_object('op', op));
        end if;
        if operation = 'create' then
          if exists (select 1 from pg_catalog.jsonb_object_keys(op) k
            where k not in ('op', 'kind', 'label', 'first_night', 'last_night', 'rates')) then
            perform public.pricing_schedule_error('invalid_input', op);
          end if;
          pid := pg_catalog.gen_random_uuid();
          period_kind := op->>'kind';
          period_label := op->>'label';
          first_day := public.pricing_input_date(op->'first_night');
          last_day := case when op->>'last_night' is not null then public.pricing_input_date(op->'last_night') end;
          status := 'future';
        else
          begin
            pid := (op->>'id')::uuid;
          exception when invalid_text_representation then
            perform public.pricing_schedule_error('invalid_input', op);
          end;
          select * into period from public.pricing_periods where id = pid and archived_at is null;
          get diagnostics affected = row_count;
          if affected <> 1 then
            perform public.pricing_schedule_error('period_not_found', op);
          end if;
          select p into original from pg_catalog.jsonb_array_elements(before_doc) p where p->>'id' = pid::text;
          status := coalesce(original->>'status', 'future');
          if status = 'completed' then
            perform public.pricing_schedule_error('period_completed', op);
          end if;
          if status = 'ongoing' and (operation = 'archive' or exists (
            select 1 from pg_catalog.jsonb_object_keys(op) k where k not in ('op', 'id', 'label')
              and not (period.kind = 'temporary' and k = 'last_night')
          )) then
            perform public.pricing_schedule_error('period_started', op);
          end if;
          if exists (select 1 from pg_catalog.jsonb_object_keys(op) k where
            (operation = 'archive' and k not in ('op', 'id')) or
            (operation = 'update' and k not in ('op', 'id', 'label', 'first_night', 'last_night', 'rates'))) then
            perform public.pricing_schedule_error('invalid_input', op);
          end if;
          if operation = 'archive' then
            update public.pricing_periods set archived_at = pg_catalog.now(), archived_by = auth.uid(),
              updated_at = pg_catalog.now(), updated_by = auth.uid() where id = pid and archived_at is null;
            get diagnostics affected = row_count;
            if affected <> 1 then perform public.pricing_schedule_error('period_not_found', op); end if;
            continue;
          end if;
          period_kind := period.kind;
          period_label := case when op ? 'label' then op->>'label' else period.label end;
          first_day := case when op ? 'first_night' then public.pricing_input_date(op->'first_night') else period.first_night end;
          last_day := case when op ? 'last_night' then
            case when op->>'last_night' is not null then public.pricing_input_date(op->'last_night') end
            else period.last_night end;
        end if;
        if period_kind is null or period_kind not in ('base', 'temporary')
          or (op ? 'label' and pg_catalog.jsonb_typeof(op->'label') not in ('null', 'string'))
          or (period_label is not null and pg_catalog.char_length(pg_catalog.btrim(period_label)) not between 1 and 80)
          or (period_kind = 'base' and last_day is not null)
          or (period_kind = 'temporary' and (last_day is null or last_day < first_day)) then
          perform public.pricing_schedule_error('invalid_input', op);
        end if;
        if status = 'future' then
          if first_day < c then perform public.pricing_schedule_error('date_in_past', op); end if;
          if first_day > c + 730 then perform public.pricing_schedule_error('date_too_far', op); end if;
        elsif period_kind = 'temporary' and last_day < c - 1 then
          perform public.pricing_schedule_error('date_in_past', op);
        end if;
        if period_kind = 'temporary' and last_day - first_day + 1 > 366 then
          perform public.pricing_schedule_error('period_too_long', op);
        end if;
        if operation = 'create' or op ? 'rates' then
          perform public.pricing_validate_rates(op->'rates');
        end if;
        if operation = 'create' then
          insert into public.pricing_periods (id, kind, label, first_night, last_night, created_by, updated_by)
            values (pid, period_kind, period_label, first_day, last_day, auth.uid(), auth.uid());
          created_ids := pg_catalog.array_append(created_ids, pid);
        else
          update public.pricing_periods set label = period_label, first_night = first_day, last_night = last_day,
            updated_at = pg_catalog.now(), updated_by = auth.uid() where id = pid and archived_at is null;
          get diagnostics affected = row_count;
          if affected <> 1 then perform public.pricing_schedule_error('period_not_found', op); end if;
        end if;
        if operation = 'create' or op ? 'rates' then
          delete from public.pricing_period_rates where period_id = pid;
          insert into public.pricing_period_rates (period_id, nights_tier, day_type, adult_price, kid_price)
            select pid, (r->>'nights_tier')::integer, r->>'day_type',
              (r->>'adult_price')::integer, (r->>'kid_price')::integer
            from pg_catalog.jsonb_array_elements(op->'rates') r;
        end if;
      end loop;
      if not exists (select 1 from public.pricing_periods where kind = 'base'
        and archived_at is null and first_night <= c) then
        perform public.pricing_schedule_error('invalid_input', '{"reason":"base_required"}'::jsonb);
      end if;
      after_doc := public.pricing_periods_document(c);
      result := pg_catalog.jsonb_build_object('dry_run', p_dry_run, 'base_revision', rev,
        'revision', case when not p_dry_run then rev + 1 end, 'cutoff', c, 'holidays_digest', digest,
        'segments_before', public.pricing_schedule_segments(before_doc, c, '{}'::uuid[]),
        'segments_after', public.pricing_schedule_segments(after_doc, c,
          case when p_dry_run then created_ids else '{}'::uuid[] end),
        'changed_ranges', public.pricing_schedule_changes(before_doc, after_doc, c));
      perform public.pricing_write_projection(c);
      insert into public.pricing_schedule_log
        (revision, actor, cutoff, ops, periods_before, periods_after, projection_before)
        values (rev + 1, auth.uid(), c, p_ops, before_doc, after_doc, projection_doc);
      update public.pricing_schedule_state set revision = rev + 1 where id;
    exception
      when exclusion_violation then
        select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)), '[]'::jsonb) into conflict_doc
          from public.pricing_periods p where p.archived_at is null and p.kind = 'temporary'
          and p.id <> pid and pg_catalog.daterange(p.first_night, p.last_night, '[]') &&
            pg_catalog.daterange(first_day, last_day, '[]');
        perform public.pricing_schedule_error('period_overlap',
          pg_catalog.jsonb_build_object('op', op, 'conflicts', conflict_doc), true);
      when unique_violation then
        get stacked diagnostics constraint_name = constraint_name;
        if constraint_name <> 'pricing_periods_base_date_unique' then raise; end if;
        select pg_catalog.to_jsonb(p) into conflict_doc from public.pricing_periods p
          where p.kind = 'base' and p.archived_at is null and p.first_night = first_day;
        perform public.pricing_schedule_error('base_date_taken',
          pg_catalog.jsonb_build_object('op', op, 'conflict', conflict_doc), true);
    end;
    -- ALL writes above belong to this subtransaction. Only this sentinel is swallowed.
    if p_dry_run then raise exception using errcode = 'PDRY1', message = 'preview'; end if;
  exception when sqlstate 'PDRY1' then null;
  end;
  return result;
end;
$$;
revoke all on function public.pricing_schedule_apply(jsonb, bigint, date, text, boolean) from public, anon, authenticated;
grant execute on function public.pricing_schedule_apply(jsonb, bigint, date, text, boolean) to authenticated;

-- Import uses the same lock order as apply; it NEVER rewrites pricing_tiers.
lock table public.pricing_tiers in share row exclusive mode;
lock table public.pricing_periods, public.pricing_period_rates in share row exclusive mode;
do $$
declare
  c date; b0 jsonb; base_start date; prior_date date; boundary record;
  run_start date; run_matrix jsonb; pid uuid; n integer; projection_doc jsonb;
begin
  perform 1 from public.pricing_schedule_state where id for update;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Import: expected exactly one state row'; end if;
  c := public.pricing_business_today();
  if exists (select 1 from public.pricing_tiers group by effective_from
    having pg_catalog.count(*) <> 6 or pg_catalog.count(distinct (nights_tier, day_type)) <> 6) then
    raise exception 'Import: every effective_from must contain exactly six rate keys';
  end if;
  if (select pg_catalog.count(distinct (nights_tier, day_type)) from public.pricing_tiers
    where effective_from < c) <> 6 then
    raise exception 'Import: every key needs a historical anchor before cutoff';
  end if;
  b0 := public.pricing_projection_matrix(c);
  -- Last unequal boundary terminates the maximal equal run ending at cutoff.
  select pg_catalog.max(effective_from) into prior_date from public.pricing_tiers
    where effective_from <= c and public.pricing_projection_matrix(effective_from) is distinct from b0;
  select pg_catalog.min(effective_from) into base_start from public.pricing_tiers
    where effective_from <= c and (prior_date is null or effective_from > prior_date);
  insert into public.pricing_periods (kind, label, first_night)
    values ('base', 'Tarif standard', base_start) returning id into pid;
  insert into public.pricing_period_rates select pid, (r->>'nights_tier')::integer,
    r->>'day_type', (r->>'adult_price')::integer, (r->>'kid_price')::integer
    from pg_catalog.jsonb_array_elements(b0) r;
  raise notice 'Imported base % from % (Tarif standard)', pid, base_start;
  run_matrix := b0;
  for boundary in select distinct effective_from as d from public.pricing_tiers
    where effective_from > c order by d loop
    if public.pricing_projection_matrix(boundary.d) is not distinct from run_matrix then continue; end if;
    if run_matrix is distinct from b0 then
      if boundary.d - run_start > 366 then raise exception 'Import: temporary exceeds 366 nights'; end if;
      insert into public.pricing_periods (kind, label, first_night, last_night)
        values ('temporary', 'Perioadă importată', run_start, boundary.d - 1) returning id into pid;
      insert into public.pricing_period_rates select pid, (r->>'nights_tier')::integer,
        r->>'day_type', (r->>'adult_price')::integer, (r->>'kid_price')::integer
        from pg_catalog.jsonb_array_elements(run_matrix) r;
      raise notice 'Imported temporary %: % through %', pid, run_start, boundary.d - 1;
    end if;
    run_start := boundary.d;
    run_matrix := public.pricing_projection_matrix(boundary.d);
  end loop;
  if run_matrix is distinct from b0 then
    insert into public.pricing_periods (kind, label, first_night)
      values ('base', 'Tarif standard', run_start) returning id into pid;
    insert into public.pricing_period_rates select pid, (r->>'nights_tier')::integer,
      r->>'day_type', (r->>'adult_price')::integer, (r->>'kid_price')::integer
      from pg_catalog.jsonb_array_elements(run_matrix) r;
    raise notice 'Imported open-ended base % from %', pid, run_start;
  end if;
  prior_date := public.pricing_schedule_divergence(c);
  if prior_date is not null then raise exception 'Import: schedule diverges on %', prior_date; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.effective_from, t.nights_tier, t.day_type), '[]'::jsonb)
    into projection_doc from public.pricing_tiers t where t.effective_from >= c;
  update public.pricing_schedule_state set revision = 1 where id;
  insert into public.pricing_schedule_log
    (revision, actor, cutoff, ops, periods_before, periods_after, projection_before)
    values (1, null, c, '"import"'::jsonb, '[]'::jsonb, public.pricing_periods_document(c), projection_doc);
end;
$$;
commit;
