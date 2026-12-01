-- Wholesale Forms: four email recipients, Retail Requisitions keeps its own list, and an optional
-- payment note on each form (for accounting; emailed at the top, never printed on the PDF).

-- 1. Retail Requisitions shared wholesale_form_settings.email_recipients. Give them their own list,
--    copied from today's value, so changing the wholesale list leaves requisitions exactly as they are.
alter table public.wholesale_form_settings
  add column retail_requisition_recipients text[];
update public.wholesale_form_settings set retail_requisition_recipients = email_recipients;
alter table public.wholesale_form_settings
  alter column retail_requisition_recipients set not null,
  add constraint wholesale_form_settings_retail_recipients_check
    check (cardinality(retail_requisition_recipients) between 1 and 10);

-- 2. Wholesale Forms are now sent to four people.
update public.wholesale_form_settings
   set email_recipients = array['dsprequest@highbankco.com', 'msmith@highbankco.com', 'jmoorman@highbankco.com', 'accounting@highbankco.com'],
       updated_at = now();

-- 3. Optional payment note ("Paying via Fintech"). Existing forms stay blank.
alter table public.wholesale_forms
  add column payment_note text check (payment_note is null or char_length(payment_note) between 1 and 200);
comment on column public.wholesale_forms.payment_note is 'How the customer will pay, for accounting (e.g. "Paying via Fintech"). Shown in the app and bold at the top of the email; not printed on the state PDF.';

-- save_wholesale_form: identical to before, plus payment_note on insert and update.
create or replace function public.save_wholesale_form(p_form_id uuid, p_form jsonb, p_quantities jsonb)
returns uuid
language plpgsql
set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_status text := coalesce(p_form->>'status', 'draft');
  v_was_final boolean;
  v_warehouse uuid := nullif(p_form->>'warehouse_id', '')::uuid;
begin
  if not public.can_use_wholesale_forms() then
    raise exception 'Not authorized';
  end if;
  if v_status not in ('draft', 'final') then
    raise exception 'Invalid status';
  end if;

  if p_form_id is null then
    insert into public.wholesale_forms (
      sales_date, customer_id, recipient_name, recipient_address_line1, recipient_city,
      recipient_state, recipient_zip, recipient_phone, account_type, account_number,
      customer_id_number, notes, status, warehouse_id, description, payment_note
    ) values (
      (p_form->>'sales_date')::date, nullif(p_form->>'customer_id', '')::uuid,
      nullif(trim(p_form->>'recipient_name'), ''), nullif(trim(p_form->>'recipient_address_line1'), ''),
      nullif(trim(p_form->>'recipient_city'), ''), nullif(trim(p_form->>'recipient_state'), ''),
      nullif(trim(p_form->>'recipient_zip'), ''), nullif(trim(p_form->>'recipient_phone'), ''),
      coalesce(nullif(p_form->>'account_type', ''), 'wholesale'), nullif(trim(p_form->>'account_number'), ''),
      nullif(trim(p_form->>'customer_id_number'), ''), nullif(trim(p_form->>'notes'), ''), 'draft', v_warehouse,
      nullif(trim(p_form->>'description'), ''),
      nullif(trim(p_form->>'payment_note'), '')
    )
    returning id into v_id;

    insert into public.wholesale_form_lines (
      form_id, product_id, brand_code, description, unit_type, price_cents, quantity, line_total_cents, sort_order
    )
    select v_id, p.id, p.brand_code, p.description, p.unit_type, p.price_cents,
           q.qty, p.price_cents::bigint * q.qty, p.sort_order
      from public.wholesale_products p
      cross join lateral (select coalesce((p_quantities->>p.id::text)::integer, 0) as qty) q
     where p.active;
  else
    select status = 'final' into v_was_final
      from public.wholesale_forms where id = p_form_id for update;
    if not found then
      raise exception 'Form not found';
    end if;
    v_id := p_form_id;

    update public.wholesale_forms set
      sales_date = (p_form->>'sales_date')::date,
      customer_id = nullif(p_form->>'customer_id', '')::uuid,
      recipient_name = nullif(trim(p_form->>'recipient_name'), ''),
      recipient_address_line1 = nullif(trim(p_form->>'recipient_address_line1'), ''),
      recipient_city = nullif(trim(p_form->>'recipient_city'), ''),
      recipient_state = nullif(trim(p_form->>'recipient_state'), ''),
      recipient_zip = nullif(trim(p_form->>'recipient_zip'), ''),
      recipient_phone = nullif(trim(p_form->>'recipient_phone'), ''),
      account_type = coalesce(nullif(p_form->>'account_type', ''), 'wholesale'),
      account_number = nullif(trim(p_form->>'account_number'), ''),
      customer_id_number = nullif(trim(p_form->>'customer_id_number'), ''),
      notes = nullif(trim(p_form->>'notes'), ''),
      description = nullif(trim(p_form->>'description'), ''),
      -- only callers that send the key change it (older app versions leave it alone)
      payment_note = case when p_form ? 'payment_note' then nullif(trim(p_form->>'payment_note'), '') else payment_note end,
      warehouse_id = coalesce(v_warehouse, warehouse_id)
    where id = v_id;

    update public.wholesale_form_lines l set
      quantity = q.qty,
      line_total_cents = l.price_cents::bigint * q.qty
      from (select l2.id, coalesce((p_quantities->>l2.product_id::text)::integer, 0) as qty
              from public.wholesale_form_lines l2
             where l2.form_id = v_id and l2.product_id is not null) q
     where l.id = q.id;

    if v_was_final then
      v_status := 'final';
    end if;
  end if;

  if p_form ? 'custom_lines' then
    if jsonb_typeof(p_form->'custom_lines') <> 'array' or jsonb_array_length(p_form->'custom_lines') > 50 then
      raise exception 'Invalid custom lines';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_form->'custom_lines') c
       where coalesce(trim(c->>'brand_code'), '') = '' or coalesce(trim(c->>'description'), '') = ''
          or coalesce(c->>'price_cents', '') !~ '^\d{1,9}$' or coalesce(c->>'quantity', '') !~ '^\d{1,5}$'
    ) then
      raise exception 'Each added item needs a brand code, description, price, and whole-number quantity';
    end if;

    delete from public.wholesale_form_lines where form_id = v_id and product_id is null;
    insert into public.wholesale_form_lines (
      form_id, product_id, brand_code, description, unit_type, price_cents, quantity, line_total_cents, sort_order
    )
    select v_id, null, upper(trim(c->>'brand_code')), trim(c->>'description'),
           coalesce(nullif(trim(c->>'unit_type'), ''), 'Bottles'),
           (c->>'price_cents')::integer, (c->>'quantity')::integer,
           (c->>'price_cents')::bigint * (c->>'quantity')::integer, 100000 + n
      from jsonb_array_elements(p_form->'custom_lines') with ordinality as t(c, n);
  end if;

  update public.wholesale_forms set updated_at = now() where id = v_id;

  if v_status = 'final' then
    update public.wholesale_forms set
      status = 'final',
      completed_by = coalesce(completed_by, auth.uid()),
      finalized_at = coalesce(finalized_at, now())
    where id = v_id;
  end if;

  return v_id;
end;
$function$;
