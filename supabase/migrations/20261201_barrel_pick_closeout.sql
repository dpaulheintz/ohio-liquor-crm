-- Barrel Picks: "Close Out" + optional KPI.
--
-- A finished pick is closed out (new final status 'closed'), with its final barrel type and half-barrel
-- flag. Optionally the close-out also logs a KPI: a visit for the pick's CRM account dated the close
-- date, credited to the chosen person, with one visit_kpis row (Barrel Pick by default). The visit is
-- linked on the pick (kpi_visit_id, unique), so a pick can create at most one KPI. Everything happens in
-- one transaction inside barrel_pick_close_out(), which runs as definer so a barrel-picks user who isn't
-- an admin can still credit the KPI to someone else; it checks access itself.

alter table public.barrel_picks
  add column account_id uuid references public.accounts(id) on delete set null,
  add column closed_at timestamptz,
  add column closed_by uuid references public.profiles(id),
  add column close_notes text check (close_notes is null or char_length(close_notes) <= 2000),
  add column kpi_visit_id uuid unique references public.visit_logs(id) on delete set null;

alter table public.barrel_picks drop constraint barrel_picks_status_check;
alter table public.barrel_picks add constraint barrel_picks_status_check
  check (status = any (array['prospect', 'scheduled', 'picked', 'in_production', 'ready_for_delivery', 'delivered', 'completed', 'closed', 'cancelled']));
-- a closed pick always has a real barrel type and a close date
alter table public.barrel_picks add constraint barrel_picks_closed_check
  check (status <> 'closed' or (closed_at is not null and barrel_type in ('Barrel Select', 'Cigar Cask', 'Double Double Oaked', 'Double Oaked')));

create index barrel_picks_account_idx on public.barrel_picks (account_id);

-- Same rule as the barrel_picks RLS policies: admins, or anyone given the Barrel Picks page.
create or replace function public.barrel_pick_can_manage()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid()
       and (p.role = 'admin' or '/admin/barrel-picks' = any (coalesce(p.visible_pages, '{}')))
  );
$$;
revoke execute on function public.barrel_pick_can_manage() from public, anon;
grant execute on function public.barrel_pick_can_manage() to authenticated;

-- p_close_date is a calendar date in America/New_York; the visit (and closed_at) are stamped at noon
-- Eastern that day, so the KPI always lands in the close date's quarter.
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
    if v_account is null then raise exception 'Link the pick to a CRM account before adding a KPI.'; end if;
    if p_kpi_type not in ('Display', 'Menu', 'Feature', 'Event', 'Barrel Pick') then raise exception 'Unknown KPI type.'; end if;
    if p_sold_status not in ('sold', 'unsold') then raise exception 'Invalid sold status.'; end if;
    select * into v_credit from public.profiles where id = p_credit_to;
    if not found or v_credit.role = 'pending' then raise exception 'Pick who gets credit for the KPI.'; end if;

    insert into public.visit_logs (account_id, rep_id, visited_at, notes, visit_type)
    values (v_account, v_credit.id, v_at, 'Barrel pick closed out: ' || v_pick.customer_name, 'in_person')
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
    || case when v_visit is not null then ' · KPI: ' || p_kpi_type || ' → ' || coalesce(v_credit.full_name, v_credit.email) else '' end
    || case when v_notes is not null then E'\n' || v_notes else '' end;
  insert into public.barrel_pick_notes (barrel_pick_id, author_id, content) values (p_pick_id, auth.uid(), v_summary);

  return jsonb_build_object('pick_id', p_pick_id, 'visit_id', v_visit, 'closed_at', v_at);
end $$;
revoke execute on function public.barrel_pick_close_out(uuid, date, text, boolean, text, uuid, boolean, text, uuid, text, text) from public, anon;
grant execute on function public.barrel_pick_close_out(uuid, date, text, boolean, text, uuid, boolean, text, uuid, text, text) to authenticated;

-- Admins only: back to 'completed' (the stage before closed). Optionally deletes the KPI visit (its
-- visit_kpis row goes with it). If the KPI is kept, the link stays, so closing again can't add a second.
create or replace function public.barrel_pick_reopen(p_pick_id uuid, p_remove_kpi boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pick public.barrel_picks;
  v_removed boolean := false;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Only admins can reopen a closed pick.'; end if;
  select * into v_pick from public.barrel_picks where id = p_pick_id for update;
  if not found then raise exception 'Barrel pick not found.'; end if;
  if v_pick.status <> 'closed' then raise exception 'This pick isn''t closed.'; end if;

  update public.barrel_picks
     set status = 'completed', closed_at = null, closed_by = null,
         kpi_visit_id = case when p_remove_kpi then null else kpi_visit_id end
   where id = p_pick_id;
  if p_remove_kpi and v_pick.kpi_visit_id is not null then
    delete from public.visit_logs where id = v_pick.kpi_visit_id; -- cascades to visit_kpis
    v_removed := found;
  end if;

  insert into public.barrel_pick_notes (barrel_pick_id, author_id, content)
  values (p_pick_id, auth.uid(), 'Reopened' || case when v_pick.kpi_visit_id is null then '' when v_removed then ' · KPI removed' else ' · KPI kept' end);
  return jsonb_build_object('pick_id', p_pick_id, 'kpi_removed', v_removed);
end $$;
revoke execute on function public.barrel_pick_reopen(uuid, boolean) from public, anon;
grant execute on function public.barrel_pick_reopen(uuid, boolean) to authenticated;
