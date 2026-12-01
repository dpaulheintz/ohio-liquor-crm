-- Barrel Picks: the CRM account is optional ("guest" picks for nonprofits, companies, influencers...).
--
-- A guest pick's KPI still pays out: its visit has no account_id, and guest_name = the pick's customer
-- name instead. Every visit has one or the other. Existing rows all have an account, so nothing changes
-- for them.

alter table public.visit_logs alter column account_id drop not null;
alter table public.visit_logs add column guest_name text
  check (guest_name is null or char_length(btrim(guest_name)) between 1 and 200);
alter table public.visit_logs add constraint visit_logs_account_or_guest_check
  check (account_id is not null or guest_name is not null);

comment on column public.visit_logs.account_id is 'CRM account visited. NULL only for a guest visit (see guest_name), e.g. a barrel pick for a customer who isn''t a CRM account.';
comment on column public.visit_logs.guest_name is 'For visits with no CRM account: who it was with (a barrel pick''s customer name). Show it with a "Guest" tag wherever the account name would appear.';

-- Close out: no account needed. Without one, the KPI visit is a guest visit named after the customer.
create or replace function public.barrel_pick_close_out(
  p_pick_id uuid,
  p_close_date date,
  p_barrel_type text,
  p_is_half boolean,
  p_notes text,
  p_account_id uuid,
  p_add_kpi boolean,
  p_kpi_type text default 'Barrel Pick',
  p_credit_to uuid default null,
  p_sold_status text default 'unsold',
  p_display_type text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pick public.barrel_picks;
  v_at timestamptz := (p_close_date + time '12:00') at time zone 'America/New_York';
  v_account uuid;
  v_visit uuid;
  v_credit public.profiles;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_summary text;
begin
  if auth.uid() is null or not public.barrel_pick_can_manage() then raise exception 'Not authorized'; end if;
  if p_close_date is null then raise exception 'Pick a close date.'; end if;
  if p_close_date > (now() at time zone 'America/New_York')::date + 1 then raise exception 'The close date can''t be in the future.'; end if;
  if p_barrel_type is null or p_barrel_type not in ('Barrel Select', 'Cigar Cask', 'Double Double Oaked', 'Double Oaked') then
    raise exception 'Pick the final barrel type (TBD can''t be closed out).';
  end if;

  select * into v_pick from public.barrel_picks where id = p_pick_id for update;
  if not found then raise exception 'Barrel pick not found.'; end if;
  if v_pick.status = 'closed' then raise exception 'This pick is already closed out.'; end if;
  if v_pick.status = 'cancelled' then raise exception 'A cancelled pick can''t be closed out.'; end if;

  v_account := coalesce(p_account_id, v_pick.account_id);

  if p_add_kpi then
    if v_pick.kpi_visit_id is not null then raise exception 'A KPI was already added for this pick.'; end if;
    if p_kpi_type not in ('Display', 'Menu', 'Feature', 'Event', 'Barrel Pick') then raise exception 'Unknown KPI type.'; end if;
    if p_sold_status not in ('sold', 'unsold') then raise exception 'Invalid sold status.'; end if;
    select * into v_credit from public.profiles where id = p_credit_to;
    if not found or v_credit.role = 'pending' then raise exception 'Pick who gets credit for the KPI.'; end if;

    insert into public.visit_logs (account_id, guest_name, rep_id, visited_at, notes, visit_type)
    values (v_account, case when v_account is null then left(btrim(v_pick.customer_name), 200) end,
            v_credit.id, v_at, 'Barrel pick closed out: ' || v_pick.customer_name, 'in_person')
    returning id into v_visit;

    insert into public.visit_kpis (visit_id, kpi_type, kpi_quantity, sold_status, display_type, barrel_type, is_half_barrel)
    values (
      v_visit, p_kpi_type, 1, p_sold_status,
      case when p_kpi_type = 'Display' then p_display_type end,
      case when p_kpi_type = 'Barrel Pick' then p_barrel_type end,
      case when p_kpi_type = 'Barrel Pick' then coalesce(p_is_half, false) else false end
    );
  end if;

  update public.barrel_picks
     set status = 'closed', closed_at = v_at, closed_by = auth.uid(),
         barrel_type = p_barrel_type, is_half_barrel = coalesce(p_is_half, false),
         close_notes = v_notes, account_id = v_account,
         kpi_visit_id = coalesce(v_visit, kpi_visit_id)
   where id = p_pick_id;

  v_summary := 'Closed out ' || to_char(p_close_date, 'Mon FMDD, YYYY') || ' · ' || p_barrel_type || case when coalesce(p_is_half, false) then ' (Half)' else '' end
    || case when v_visit is not null then ' · KPI: ' || p_kpi_type || ' → ' || coalesce(v_credit.full_name, v_credit.email) || case when v_account is null then ' (guest)' else '' end else '' end
    || case when v_notes is not null then E'\n' || v_notes else '' end;
  insert into public.barrel_pick_notes (barrel_pick_id, author_id, content) values (p_pick_id, auth.uid(), v_summary);

  return jsonb_build_object('pick_id', p_pick_id, 'visit_id', v_visit, 'closed_at', v_at);
end $$;
revoke execute on function public.barrel_pick_close_out(uuid, date, text, boolean, text, uuid, boolean, text, uuid, text, text) from public, anon;
grant execute on function public.barrel_pick_close_out(uuid, date, text, boolean, text, uuid, boolean, text, uuid, text, text) to authenticated;
