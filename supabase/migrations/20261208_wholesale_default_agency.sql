-- Wholesale Forms: a default agency (warehouse) per user, and extra pages for standard users.
--
-- 1. profiles.default_warehouse_id: the warehouse a user's new wholesale forms start on.
--    Null = the warehouse marked is_default (Grandview), as before. Existing forms are unchanged.
-- 2. profiles.extra_pages: /admin pages a standard user (visible_pages null) may also open, on top of
--    everything they already see. visible_pages is an allowlist (it hides every other page), so it
--    can't be used to add one page for a normal rep.
-- Both are admin-only, like role, approval and visible_pages.

alter table public.profiles
  add column default_warehouse_id uuid references public.wholesale_warehouses(id) on delete set null,
  add column extra_pages text[];

create index profiles_default_warehouse_id_idx on public.profiles (default_warehouse_id);

comment on column public.profiles.default_warehouse_id is
  'Wholesale Forms: the warehouse (agency) new forms start on for this user. Null = the is_default warehouse. Admins only.';
comment on column public.profiles.extra_pages is
  'Admin pages a standard user (visible_pages null) can also open, e.g. {/admin/sales-dashboard}. Ignored when visible_pages is set. Admins only.';

create or replace function public.profiles_guard_privileged()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if current_user in ('authenticated', 'anon') then
    if new.payroll_access is distinct from old.payroll_access then
      raise exception 'payroll_access can only be changed by a database administrator';
    end if;
    if new.accounting_access is distinct from old.accounting_access then
      raise exception 'accounting_access can only be changed by a database administrator';
    end if;
    if (new.role is distinct from old.role
        or new.is_approved is distinct from old.is_approved
        or new.visible_pages is distinct from old.visible_pages
        or new.extra_pages is distinct from old.extra_pages
        or new.default_warehouse_id is distinct from old.default_warehouse_id)
       and not public.is_admin() then
      raise exception 'Only admins can change roles, page access or default agency';
    end if;
  end if;
  return new;
end;
$function$;

-- Default agencies (by name: Westerville and PO Box 21 share agency number 90286).
update public.profiles p
   set default_warehouse_id = w.id
  from (values ('kbosse@highbankco.com', 'Grandview'),
               ('esparks@highbankco.com', 'Gahanna'),
               ('lholmes@highbankco.com', 'Westerville')) v(email, warehouse)
  join public.wholesale_warehouses w on w.name = v.warehouse
 where lower(p.email) = v.email;

-- Jenna Fisher keeps her normal rep pages and also gets the Sales Dashboard.
update public.profiles
   set extra_pages = array['/admin/sales-dashboard']
 where lower(email) = 'jfisher@highbankco.com';
