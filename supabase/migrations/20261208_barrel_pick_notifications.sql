-- Barrel Picks: email notification when a pick changes stage.
--
-- 1. barrel_pick_settings: one row with the notification recipient list (like
--    wholesale_form_settings.email_recipients). Anyone who can manage barrel picks can read it (the
--    server sends as the person who moved the pick); only admins can change it.
-- 2. barrel_pick_notifications: one row per stage-change email (sent or failed), shown on the pick.

create table public.barrel_pick_settings (
  id boolean primary key default true check (id),
  notification_recipients text[] not null
    check (cardinality(notification_recipients) between 1 and 10),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
comment on table public.barrel_pick_settings is 'Single row. notification_recipients get an email whenever a barrel pick changes stage.';

insert into public.barrel_pick_settings (id, notification_recipients)
values (true, array['sales@highbankco.com', 'distillery@highbankco.com', 'accounting@highbankco.com']);

alter table public.barrel_pick_settings enable row level security;
create policy barrel_pick_settings_read on public.barrel_pick_settings
  for select to authenticated using (public.barrel_pick_can_manage());
create policy barrel_pick_settings_admin_update on public.barrel_pick_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table public.barrel_pick_notifications (
  id uuid primary key default gen_random_uuid(),
  barrel_pick_id uuid not null references public.barrel_picks(id) on delete cascade,
  old_stage text not null,
  new_stage text not null,
  moved_by uuid references public.profiles(id) on delete set null,
  recipients text[] not null default '{}',
  subject text,
  status text not null check (status in ('sent', 'failed')),
  error text,
  sent_at timestamptz not null default now()
);
comment on table public.barrel_pick_notifications is 'Log of stage-change emails for barrel picks (status sent/failed, with the error when it failed).';
create index barrel_pick_notifications_pick_idx on public.barrel_pick_notifications (barrel_pick_id, sent_at desc);
create index barrel_pick_notifications_moved_by_idx on public.barrel_pick_notifications (moved_by);

alter table public.barrel_pick_notifications enable row level security;
create policy barrel_pick_notifications_read on public.barrel_pick_notifications
  for select to authenticated using (public.barrel_pick_can_manage());
create policy barrel_pick_notifications_insert on public.barrel_pick_notifications
  for insert to authenticated with check (public.barrel_pick_can_manage() and moved_by = auth.uid());
