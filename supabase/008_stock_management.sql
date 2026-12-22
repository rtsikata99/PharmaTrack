-- PharmaTrack: Stock Management module
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
--
-- Reuses: profiles, products, product_batches, stock_movements, suppliers.
-- Adds: stocktakes, stocktake_items, stock_returns, purchase_orders,
--       purchase_order_items, and an internal stock_operations table used
--       only to block duplicate submissions.
-- All stock-changing work happens inside security-definer RPC functions,
-- so batch updates and movement records succeed or roll back together.

-- ============================================================
-- 1) Extend the existing stock_movements audit table
-- ============================================================

alter table public.stock_movements
  add column if not exists reason text;
alter table public.stock_movements
  add column if not exists operation_id uuid;

create index if not exists idx_stock_movements_operation_id
  on public.stock_movements(operation_id)
  where operation_id is not null;
create index if not exists idx_stock_movements_reason
  on public.stock_movements(reason);

-- Wider movement types: old values are kept, new stock-management values added.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.stock_movements'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%movement_type%'
  loop
    execute format('alter table public.stock_movements drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.stock_movements
  add constraint stock_movements_movement_type_check
  check (movement_type in (
    'received', 'dispensed', 'adjustment_in', 'adjustment_out',
    'customer_return', 'customer_return_release', 'supplier_return',
    'damaged', 'expired', 'return', 'transfer', 'quarantined', 'disposed'
  ));

-- Make sure the batch status column from migration 006 exists.
alter table public.product_batches
  add column if not exists stock_status text not null default 'available';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.product_batches'::regclass
      and conname = 'product_batches_stock_status_check'
  ) then
    alter table public.product_batches
      add constraint product_batches_stock_status_check
      check (stock_status in ('available', 'quarantined'));
  end if;
end $$;

-- ============================================================
-- 2) Internal idempotency log (no direct client access)
-- ============================================================

create table if not exists public.stock_operations (
  id uuid primary key,
  operation_type text not null,
  created_by uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.stock_operations enable row level security;

-- Shared human-readable document number source.
create sequence if not exists public.stock_doc_number_seq start 1;

-- ============================================================
-- 3) Stocktake tables
-- ============================================================

create table if not exists public.stocktakes (
  id uuid default gen_random_uuid() primary key,
  stocktake_number text unique not null,
  title text,
  notes text,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'pending_review', 'completed', 'cancelled')),
  started_by uuid default auth.uid() references public.profiles(id),
  started_at timestamptz not null default now(),
  submitted_by uuid references public.profiles(id),
  submitted_at timestamptz,
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.stocktake_items (
  id uuid default gen_random_uuid() primary key,
  stocktake_id uuid not null references public.stocktakes(id) on delete cascade,
  batch_id uuid references public.product_batches(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  medicine_name text not null,
  batch_number text,
  expiry_date date,
  recorded_quantity integer not null check (recorded_quantity >= 0),
  physical_quantity integer check (physical_quantity >= 0),
  counted_by uuid references public.profiles(id),
  counted_at timestamptz,
  unique (stocktake_id, batch_id)
);

create index if not exists idx_stocktake_items_stocktake_id
  on public.stocktake_items(stocktake_id);
create index if not exists idx_stocktakes_status
  on public.stocktakes(status);

-- ============================================================
-- 4) Stock returns table (customer + supplier)
-- ============================================================

create table if not exists public.stock_returns (
  id uuid default gen_random_uuid() primary key,
  return_number text unique not null,
  return_type text not null check (return_type in ('customer', 'supplier')),
  status text not null check (status in ('pending_inspection', 'approved', 'rejected', 'confirmed')),
  product_id uuid references public.products(id) on delete set null,
  batch_id uuid references public.product_batches(id) on delete set null,
  quantity integer not null check (quantity > 0),
  reason text,
  return_date date not null default current_date,
  reference_number text,
  condition text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  notes text,
  created_by uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_notes text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_stock_returns_type_status
  on public.stock_returns(return_type, status);
create index if not exists idx_stock_returns_created_at
  on public.stock_returns(created_at desc);

-- ============================================================
-- 5) Purchase orders
-- ============================================================

create table if not exists public.purchase_orders (
  id uuid default gen_random_uuid() primary key,
  po_number text unique not null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'sent', 'partially_received', 'fully_received', 'cancelled')),
  expected_delivery_date date,
  notes text,
  ordered_by uuid default auth.uid() references public.profiles(id),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_order_items (
  id uuid default gen_random_uuid() primary key,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(12, 2) not null default 0 check (unit_cost >= 0),
  received_quantity integer not null default 0 check (received_quantity >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_purchase_order_items_po_id
  on public.purchase_order_items(purchase_order_id);
create index if not exists idx_purchase_orders_status
  on public.purchase_orders(status);

-- ============================================================
-- 6) Row Level Security
--    Direct writes are blocked. Reads follow the existing role model.
-- ============================================================

alter table public.stocktakes enable row level security;
alter table public.stocktake_items enable row level security;
alter table public.stock_returns enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;

do $$
declare
  p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'stocktakes', 'stocktake_items', 'stock_returns',
        'purchase_orders', 'purchase_order_items', 'stock_operations'
      )
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "stocktakes read staff"
  on public.stocktakes for select to authenticated
  using (public.is_staff());

create policy "stocktake_items read staff"
  on public.stocktake_items for select to authenticated
  using (public.is_staff());

create policy "stock_returns read staff"
  on public.stock_returns for select to authenticated
  using (public.is_staff());

create policy "purchase_orders read manager"
  on public.purchase_orders for select to authenticated
  using (public.is_manager());

create policy "purchase_order_items read manager"
  on public.purchase_order_items for select to authenticated
  using (public.is_manager());

-- ============================================================
-- 7) Helper RPC: staff names for movement history (no emails)
-- ============================================================

create or replace function public.get_staff_directory()
returns table(id uuid, full_name text, role text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.role
  from public.profiles p
  where public.is_staff()
  order by p.full_name;
$$;

-- ============================================================
-- 8) Issue / Dispense stock (FEFO)
-- ============================================================

create or replace function public.issue_stock(
  p_product_id uuid,
  p_quantity integer,
  p_reason text,
  p_reference text default null,
  p_notes text default null,
  p_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_batch record;
  v_remaining integer := p_quantity;
  v_take integer;
  v_new_qty integer;
  v_allocations jsonb := '[]'::jsonb;
  v_existing jsonb;
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if not public.is_staff() then
    raise exception 'You do not have permission to issue stock.';
  end if;
  if p_product_id is null then
    raise exception 'Select a medicine.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be a positive whole number.';
  end if;
  if p_reason is null or p_reason not in ('customer_sale', 'prescription_dispensing', 'internal_use', 'other') then
    raise exception 'Select a valid reason for issuing stock.';
  end if;

  -- Duplicate protection: the same request id is processed only once.
  if p_request_id is not null then
    insert into public.stock_operations (id, operation_type, created_by)
    values (p_request_id, 'issue', v_uid)
    on conflict (id) do nothing;

    if not found then
      select coalesce(jsonb_agg(jsonb_build_object(
        'batch_id', sm.batch_id,
        'batch_number', pb.batch_number,
        'expiry_date', pb.expiry_date,
        'quantity', sm.quantity,
        'remaining_quantity', pb.quantity_on_hand
      ) order by pb.expiry_date, sm.created_at), '[]'::jsonb)
      into v_existing
      from public.stock_movements sm
      join public.product_batches pb on pb.id = sm.batch_id
      where sm.operation_id = p_request_id;

      return jsonb_build_object('duplicate', true, 'allocations', v_existing);
    end if;
  end if;

  -- Lock eligible batches in FEFO order.
  for v_batch in
    select pb.id, pb.batch_number, pb.expiry_date, pb.quantity_on_hand
    from public.product_batches pb
    where pb.product_id = p_product_id
      and pb.quantity_on_hand > 0
      and pb.expiry_date >= current_date
      and coalesce(pb.stock_status, 'available') = 'available'
    order by pb.expiry_date asc, pb.created_at asc, pb.id asc
    for update
  loop
    exit when v_remaining <= 0;

    v_take := least(v_batch.quantity_on_hand, v_remaining);
    v_new_qty := v_batch.quantity_on_hand - v_take;

    update public.product_batches
      set quantity_on_hand = v_new_qty, updated_at = now()
      where id = v_batch.id;

    insert into public.stock_movements
      (batch_id, movement_type, quantity, reference_number, notes, reason, created_by, operation_id)
    values
      (v_batch.id, 'dispensed', v_take, v_reference, v_notes, p_reason, v_uid, p_request_id);

    v_allocations := v_allocations || jsonb_build_array(jsonb_build_object(
      'batch_id', v_batch.id,
      'batch_number', v_batch.batch_number,
      'expiry_date', v_batch.expiry_date,
      'quantity', v_take,
      'remaining_quantity', v_new_qty
    ));

    v_remaining := v_remaining - v_take;
  end loop;

  if v_remaining > 0 then
    raise exception 'Not enough usable stock. Short by % unit(s).', v_remaining;
  end if;

  return jsonb_build_object('duplicate', false, 'allocations', v_allocations);
end;
$$;

-- ============================================================
-- 9) Stock adjustment (manager only)
-- ============================================================

create or replace function public.adjust_stock(
  p_batch_id uuid,
  p_direction text,
  p_quantity integer,
  p_reason text,
  p_notes text default null,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_batch record;
  v_previous integer;
  v_new_qty integer;
  v_movement_type text;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
begin
  if not public.is_manager() then
    raise exception 'Only a manager can adjust stock.';
  end if;
  if p_batch_id is null then
    raise exception 'Select a batch.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Adjustment quantity must be a positive whole number.';
  end if;
  if p_direction not in ('increase', 'decrease') then
    raise exception 'Select increase or decrease.';
  end if;
  if p_reason is null or p_reason not in ('damaged', 'expired', 'missing', 'discrepancy', 'data_correction', 'other') then
    raise exception 'Select a valid adjustment reason.';
  end if;

  select pb.id, pb.product_id, pb.batch_number, pb.quantity_on_hand
    into v_batch
  from public.product_batches pb
  where pb.id = p_batch_id
  for update;

  if not found then
    raise exception 'Batch not found.';
  end if;

  v_previous := v_batch.quantity_on_hand;
  v_new_qty := case when p_direction = 'increase' then v_previous + p_quantity else v_previous - p_quantity end;

  if v_new_qty < 0 then
    raise exception 'This adjustment would make stock negative. Current quantity is %.', v_previous;
  end if;

  if p_direction = 'decrease' and p_reason = 'damaged' then
    v_movement_type := 'damaged';
  elsif p_direction = 'decrease' and p_reason = 'expired' then
    v_movement_type := 'expired';
  elsif p_direction = 'increase' then
    v_movement_type := 'adjustment_in';
  else
    v_movement_type := 'adjustment_out';
  end if;

  update public.product_batches
    set quantity_on_hand = v_new_qty, updated_at = now()
    where id = p_batch_id;

  insert into public.stock_movements
    (batch_id, movement_type, quantity, reference_number, notes, reason, created_by)
  values
    (p_batch_id, v_movement_type, p_quantity, v_reference, v_notes, p_reason, v_uid);

  return jsonb_build_object(
    'batch_id', p_batch_id,
    'previous_quantity', v_previous,
    'adjustment_quantity', p_quantity,
    'new_quantity', v_new_qty,
    'movement_type', v_movement_type
  );
end;
$$;

-- ============================================================
-- 10) Stocktake RPCs
-- ============================================================

create or replace function public.start_stocktake(
  p_title text,
  p_notes text default null,
  p_batch_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_st public.stocktakes%rowtype;
  v_count integer;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if not public.is_staff() then
    raise exception 'You do not have permission to start a stocktake.';
  end if;
  if p_batch_ids is not null and coalesce(array_length(p_batch_ids, 1), 0) = 0 then
    raise exception 'Select at least one batch.';
  end if;

  insert into public.stocktakes (stocktake_number, title, notes, started_by)
  values (
    'ST-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.stock_doc_number_seq')::text, 4, '0'),
    coalesce(nullif(btrim(coalesce(p_title, '')), ''), 'Physical stock count'),
    v_notes,
    v_uid
  )
  returning * into v_st;

  insert into public.stocktake_items
    (stocktake_id, batch_id, product_id, medicine_name, batch_number, expiry_date, recorded_quantity)
  select
    v_st.id,
    pb.id,
    pb.product_id,
    btrim(coalesce(p.generic_name, 'Unknown medicine') || ' ' || coalesce(p.strength, '')),
    pb.batch_number,
    pb.expiry_date,
    pb.quantity_on_hand
  from public.product_batches pb
  left join public.products p on p.id = pb.product_id
  where (p_batch_ids is null and pb.quantity_on_hand > 0)
     or (p_batch_ids is not null and pb.id = any(p_batch_ids));

  get diagnostics v_count = row_count;

  if v_count = 0 then
    raise exception 'No matching batches were found for this stocktake.';
  end if;

  return jsonb_build_object(
    'id', v_st.id,
    'stocktake_number', v_st.stocktake_number,
    'title', v_st.title,
    'status', v_st.status,
    'item_count', v_count
  );
end;
$$;

create or replace function public.save_stocktake_counts(
  p_stocktake_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_st public.stocktakes%rowtype;
  v_item jsonb;
  v_batch_id uuid;
  v_qty integer;
  v_saved integer := 0;
begin
  if not public.is_staff() then
    raise exception 'You do not have permission to count stock.';
  end if;
  if p_stocktake_id is null then
    raise exception 'Stocktake is required.';
  end if;

  select * into v_st from public.stocktakes where id = p_stocktake_id for update;
  if not found then
    raise exception 'Stocktake not found.';
  end if;
  if v_st.status <> 'in_progress' then
    raise exception 'Counts can only be changed while the stocktake is in progress.';
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    v_batch_id := nullif(v_item->>'batch_id', '')::uuid;
    if v_batch_id is null then
      continue;
    end if;

    if v_item ? 'physical_quantity' and v_item->>'physical_quantity' is not null
       and btrim(v_item->>'physical_quantity') <> '' then
      begin
        v_qty := (v_item->>'physical_quantity')::integer;
      exception when others then
        raise exception 'Physical quantity must be a whole number.';
      end;
      if v_qty < 0 then
        raise exception 'Physical quantity cannot be negative.';
      end if;

      update public.stocktake_items
        set physical_quantity = v_qty, counted_by = v_uid, counted_at = now()
        where stocktake_id = p_stocktake_id and batch_id = v_batch_id;
    else
      update public.stocktake_items
        set physical_quantity = null, counted_by = null, counted_at = null
        where stocktake_id = p_stocktake_id and batch_id = v_batch_id;
    end if;

    if found then
      v_saved := v_saved + 1;
    end if;
  end loop;

  update public.stocktakes set updated_at = now() where id = p_stocktake_id;

  return jsonb_build_object('saved_items', v_saved);
end;
$$;

create or replace function public.submit_stocktake(p_stocktake_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_st public.stocktakes%rowtype;
  v_missing integer;
  v_total integer;
begin
  if not public.is_staff() then
    raise exception 'You do not have permission to submit a stocktake.';
  end if;

  select * into v_st from public.stocktakes where id = p_stocktake_id for update;
  if not found then
    raise exception 'Stocktake not found.';
  end if;
  if v_st.status <> 'in_progress' then
    raise exception 'Only an in-progress stocktake can be submitted.';
  end if;

  select count(*) filter (where physical_quantity is null), count(*)
    into v_missing, v_total
  from public.stocktake_items
  where stocktake_id = p_stocktake_id;

  if v_total = 0 then
    raise exception 'This stocktake has no items.';
  end if;
  if v_missing > 0 then
    raise exception '% item(s) still need a physical count before submission.', v_missing;
  end if;

  update public.stocktakes
    set status = 'pending_review', submitted_by = v_uid, submitted_at = now(), updated_at = now()
    where id = p_stocktake_id;

  return jsonb_build_object('status', 'pending_review', 'submitted_items', v_total);
end;
$$;

create or replace function public.approve_stocktake(
  p_stocktake_id uuid,
  p_review_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_st public.stocktakes%rowtype;
  v_item record;
  v_batch record;
  v_diff integer;
  v_new_qty integer;
  v_adjusted integer := 0;
  v_net_delta integer := 0;
  v_notes text := nullif(btrim(coalesce(p_review_notes, '')), '');
begin
  if not public.is_manager() then
    raise exception 'Only a manager can approve a stocktake.';
  end if;

  select * into v_st from public.stocktakes where id = p_stocktake_id for update;
  if not found then
    raise exception 'Stocktake not found.';
  end if;
  if v_st.status <> 'pending_review' then
    raise exception 'Only a submitted stocktake can be approved.';
  end if;

  for v_item in
    select * from public.stocktake_items
    where stocktake_id = p_stocktake_id
    order by id
  loop
    if v_item.physical_quantity is null then
      raise exception 'Stocktake item % has no physical count.', v_item.medicine_name;
    end if;

    v_diff := v_item.physical_quantity - v_item.recorded_quantity;
    continue when v_diff = 0;

    if v_item.batch_id is null then
      raise exception 'Batch for % no longer exists. The stocktake cannot be approved.', v_item.medicine_name;
    end if;

    select pb.id, pb.quantity_on_hand
      into v_batch
    from public.product_batches pb
    where pb.id = v_item.batch_id
    for update;

    if not found then
      raise exception 'Batch for % no longer exists. The stocktake cannot be approved.', v_item.medicine_name;
    end if;

    v_new_qty := v_batch.quantity_on_hand + v_diff;
    if v_new_qty < 0 then
      raise exception 'Approving % would make batch % negative. Current quantity is %.', v_item.medicine_name, coalesce(v_item.batch_number, '-'), v_batch.quantity_on_hand;
    end if;

    update public.product_batches
      set quantity_on_hand = v_new_qty, updated_at = now()
      where id = v_item.batch_id;

    insert into public.stock_movements
      (batch_id, movement_type, quantity, reference_number, notes, reason, created_by)
    values (
      v_item.batch_id,
      case when v_diff > 0 then 'adjustment_in' else 'adjustment_out' end,
      abs(v_diff),
      v_st.stocktake_number,
      concat_ws(' · ', 'Stocktake: ' || coalesce(v_st.title, 'Physical count'), 'Recorded: ' || v_item.recorded_quantity, 'Counted: ' || v_item.physical_quantity, v_notes),
      'stocktake',
      v_uid
    );

    v_adjusted := v_adjusted + 1;
    v_net_delta := v_net_delta + v_diff;
  end loop;

  update public.stocktakes
    set status = 'completed', approved_by = v_uid, approved_at = now(),
        review_notes = v_notes, updated_at = now()
    where id = p_stocktake_id;

  return jsonb_build_object(
    'stocktake_number', v_st.stocktake_number,
    'status', 'completed',
    'items_adjusted', v_adjusted,
    'net_quantity_change', v_net_delta
  );
end;
$$;

create or replace function public.cancel_stocktake(p_stocktake_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_st public.stocktakes%rowtype;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can cancel a stocktake.';
  end if;

  select * into v_st from public.stocktakes where id = p_stocktake_id for update;
  if not found then
    raise exception 'Stocktake not found.';
  end if;
  if v_st.status not in ('in_progress', 'pending_review') then
    raise exception 'Only an open stocktake can be cancelled.';
  end if;

  update public.stocktakes set status = 'cancelled', updated_at = now() where id = p_stocktake_id;
  return jsonb_build_object('status', 'cancelled');
end;
$$;

-- ============================================================
-- 11) Customer returns (staff record; manager reviews)
-- ============================================================

create or replace function public.create_customer_return(
  p_batch_id uuid,
  p_quantity integer,
  p_return_date date,
  p_reason text,
  p_reference text default null,
  p_condition text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_batch record;
  v_number text;
  v_return public.stock_returns%rowtype;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_date date := coalesce(p_return_date, current_date);
begin
  if not public.is_staff() then
    raise exception 'You do not have permission to record a customer return.';
  end if;
  if p_batch_id is null then
    raise exception 'Select the original batch.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Return quantity must be a positive whole number.';
  end if;
  if p_condition is null or p_condition not in ('good', 'damaged', 'opened', 'inspection') then
    raise exception 'Select the condition of the returned medicine.';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Enter a return reason.';
  end if;
  if v_date > current_date then
    raise exception 'Return date cannot be in the future.';
  end if;

  select pb.id, pb.product_id, pb.batch_number
    into v_batch
  from public.product_batches pb
  where pb.id = p_batch_id;

  if not found then
    raise exception 'Batch not found.';
  end if;

  v_number := 'CR-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.stock_doc_number_seq')::text, 4, '0');

  insert into public.stock_returns
    (return_number, return_type, status, product_id, batch_id, quantity, reason, return_date, reference_number, condition, notes, created_by)
  values
    (v_number, 'customer', 'pending_inspection', v_batch.product_id, p_batch_id, p_quantity, btrim(p_reason), v_date, v_reference, p_condition, v_notes, v_uid)
  returning * into v_return;

  -- Quarantine entry only. Batch quantity is NOT increased here.
  insert into public.stock_movements
    (batch_id, movement_type, quantity, reference_number, notes, reason, created_by)
  values (
    p_batch_id, 'customer_return', p_quantity, v_number,
    concat_ws(' · ', 'Customer return placed in quarantine (not available for dispensing)', 'Condition: ' || p_condition, case when v_reference is not null then 'Original reference: ' || v_reference end, v_notes),
    btrim(p_reason), v_uid
  );

  return jsonb_build_object(
    'id', v_return.id,
    'return_number', v_return.return_number,
    'status', v_return.status,
    'return_date', v_return.return_date
  );
end;
$$;

create or replace function public.review_customer_return(
  p_return_id uuid,
  p_decision text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_return public.stock_returns%rowtype;
  v_batch record;
  v_new_qty integer;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if not public.is_manager() then
    raise exception 'Only a manager can review a customer return.';
  end if;
  if p_decision not in ('release', 'reject') then
    raise exception 'Decision must be release or reject.';
  end if;

  select * into v_return from public.stock_returns
  where id = p_return_id and return_type = 'customer'
  for update;

  if not found then
    raise exception 'Customer return not found.';
  end if;
  if v_return.status <> 'pending_inspection' then
    raise exception 'This return has already been reviewed.';
  end if;

  if p_decision = 'reject' then
    update public.stock_returns
      set status = 'rejected', reviewed_by = v_uid, reviewed_at = now(),
          review_notes = v_notes, updated_at = now()
      where id = p_return_id;
    return jsonb_build_object('status', 'rejected', 'return_number', v_return.return_number);
  end if;

  if v_return.batch_id is null then
    raise exception 'The original batch no longer exists. This return cannot be released.';
  end if;

  select pb.id, pb.batch_number, pb.quantity_on_hand, pb.expiry_date, coalesce(pb.stock_status, 'available') as stock_status
    into v_batch
  from public.product_batches pb
  where pb.id = v_return.batch_id
  for update;

  if not found then
    raise exception 'The original batch no longer exists. This return cannot be released.';
  end if;
  if v_batch.expiry_date < current_date then
    raise exception 'Batch % is expired. This return cannot be released into usable stock.', v_batch.batch_number;
  end if;
  if v_batch.stock_status = 'quarantined' then
    raise exception 'Batch % is quarantined. This return cannot be released into usable stock.', v_batch.batch_number;
  end if;

  v_new_qty := v_batch.quantity_on_hand + v_return.quantity;

  update public.product_batches
    set quantity_on_hand = v_new_qty, updated_at = now()
    where id = v_batch.id;

  insert into public.stock_movements
    (batch_id, movement_type, quantity, reference_number, notes, reason, created_by)
  values (
    v_batch.id, 'customer_return_release', v_return.quantity, v_return.return_number,
    concat_ws(' · ', 'Released from customer-return quarantine into usable stock', v_notes),
    'customer_return_release', v_uid
  );

  update public.stock_returns
    set status = 'approved', reviewed_by = v_uid, reviewed_at = now(),
        review_notes = v_notes, updated_at = now()
    where id = p_return_id;

  return jsonb_build_object(
    'status', 'approved',
    'return_number', v_return.return_number,
    'new_quantity', v_new_qty
  );
end;
$$;

-- ============================================================
-- 12) Supplier returns (manager only; deducts stock immediately)
-- ============================================================

create or replace function public.create_supplier_return(
  p_batch_id uuid,
  p_supplier_id uuid,
  p_quantity integer,
  p_return_date date,
  p_reason text,
  p_reference text default null,
  p_notes text default null,
  p_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_batch record;
  v_supplier record;
  v_number text;
  v_return public.stock_returns%rowtype;
  v_new_qty integer;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_date date := coalesce(p_return_date, current_date);
begin
  if not public.is_manager() then
    raise exception 'Only a manager can record a supplier return.';
  end if;
  if p_batch_id is null then
    raise exception 'Select a batch.';
  end if;
  if p_supplier_id is null then
    raise exception 'Select a supplier.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Return quantity must be a positive whole number.';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Enter a return reason.';
  end if;
  if v_date > current_date then
    raise exception 'Return date cannot be in the future.';
  end if;

  if p_request_id is not null then
    insert into public.stock_operations (id, operation_type, created_by)
    values (p_request_id, 'supplier_return', v_uid)
    on conflict (id) do nothing;

    if not found then
      return jsonb_build_object('duplicate', true);
    end if;
  end if;

  select s.id, s.name into v_supplier from public.suppliers s where s.id = p_supplier_id;
  if not found then
    raise exception 'Supplier not found.';
  end if;

  select pb.id, pb.product_id, pb.batch_number, pb.quantity_on_hand
    into v_batch
  from public.product_batches pb
  where pb.id = p_batch_id
  for update;

  if not found then
    raise exception 'Batch not found.';
  end if;
  if p_quantity > v_batch.quantity_on_hand then
    raise exception 'Cannot return more than the available quantity (%).', v_batch.quantity_on_hand;
  end if;

  v_new_qty := v_batch.quantity_on_hand - p_quantity;
  v_number := 'SR-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.stock_doc_number_seq')::text, 4, '0');

  update public.product_batches
    set quantity_on_hand = v_new_qty, updated_at = now()
    where id = p_batch_id;

  insert into public.stock_returns
    (return_number, return_type, status, product_id, batch_id, quantity, reason, return_date, reference_number, supplier_id, notes, created_by)
  values
    (v_number, 'supplier', 'confirmed', v_batch.product_id, p_batch_id, p_quantity, btrim(p_reason), v_date, v_reference, p_supplier_id, v_notes, v_uid)
  returning * into v_return;

  insert into public.stock_movements
    (batch_id, movement_type, quantity, reference_number, notes, reason, created_by, operation_id)
  values (
    p_batch_id, 'supplier_return', p_quantity, v_number,
    concat_ws(' · ', 'Returned to supplier: ' || v_supplier.name, case when v_reference is not null then 'Supplier reference: ' || v_reference end, v_notes),
    btrim(p_reason), v_uid, p_request_id
  );

  return jsonb_build_object(
    'return_number', v_return.return_number,
    'status', 'confirmed',
    'new_quantity', v_new_qty,
    'duplicate', false
  );
end;
$$;

-- ============================================================
-- 13) Purchase order RPCs (manager only; never changes batch stock)
-- ============================================================

create or replace function public.create_purchase_order(
  p_supplier_id uuid,
  p_expected_delivery_date date,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_po public.purchase_orders%rowtype;
  v_item jsonb;
  v_product record;
  v_qty integer;
  v_cost numeric(12, 2);
  v_count integer := 0;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can create purchase orders.';
  end if;
  if p_supplier_id is null then
    raise exception 'Select a supplier.';
  end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id) then
    raise exception 'Supplier not found.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one medicine to the purchase order.';
  end if;

  insert into public.purchase_orders
    (po_number, supplier_id, expected_delivery_date, notes, ordered_by, status)
  values (
    'PO-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.stock_doc_number_seq')::text, 4, '0'),
    p_supplier_id,
    p_expected_delivery_date,
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_uid,
    'draft'
  )
  returning * into v_po;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      v_qty := (v_item->>'quantity')::integer;
      v_cost := coalesce((v_item->>'unit_cost')::numeric, 0);
    exception when others then
      raise exception 'Each item needs a valid quantity and unit cost.';
    end;

    if v_qty is null or v_qty <= 0 then
      raise exception 'Item quantity must be a positive whole number.';
    end if;
    if v_cost < 0 then
      raise exception 'Unit cost cannot be negative.';
    end if;

    select p.id, btrim(coalesce(p.generic_name, 'Unknown') || ' ' || coalesce(p.strength, '')) as name
      into v_product
    from public.products p
    where p.id = nullif(v_item->>'product_id', '')::uuid;

    if not found then
      raise exception 'A selected medicine was not found.';
    end if;

    insert into public.purchase_order_items
      (purchase_order_id, product_id, product_name, quantity, unit_cost)
    values
      (v_po.id, v_product.id, v_product.name, v_qty, v_cost);

    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('id', v_po.id, 'po_number', v_po.po_number, 'status', v_po.status, 'item_count', v_count);
end;
$$;

create or replace function public.update_purchase_order(
  p_po_id uuid,
  p_supplier_id uuid,
  p_expected_delivery_date date,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_po public.purchase_orders%rowtype;
  v_item jsonb;
  v_product record;
  v_qty integer;
  v_cost numeric(12, 2);
  v_count integer := 0;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can edit purchase orders.';
  end if;
  if p_supplier_id is null or not exists (select 1 from public.suppliers where id = p_supplier_id) then
    raise exception 'Select a valid supplier.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one medicine to the purchase order.';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Purchase order not found.';
  end if;
  if v_po.status not in ('draft', 'pending') then
    raise exception 'Only draft or pending purchase orders can be edited.';
  end if;

  delete from public.purchase_order_items where purchase_order_id = p_po_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      v_qty := (v_item->>'quantity')::integer;
      v_cost := coalesce((v_item->>'unit_cost')::numeric, 0);
    exception when others then
      raise exception 'Each item needs a valid quantity and unit cost.';
    end;

    if v_qty is null or v_qty <= 0 then
      raise exception 'Item quantity must be a positive whole number.';
    end if;
    if v_cost < 0 then
      raise exception 'Unit cost cannot be negative.';
    end if;

    select p.id, btrim(coalesce(p.generic_name, 'Unknown') || ' ' || coalesce(p.strength, '')) as name
      into v_product
    from public.products p
    where p.id = nullif(v_item->>'product_id', '')::uuid;

    if not found then
      raise exception 'A selected medicine was not found.';
    end if;

    insert into public.purchase_order_items
      (purchase_order_id, product_id, product_name, quantity, unit_cost)
    values
      (p_po_id, v_product.id, v_product.name, v_qty, v_cost);

    v_count := v_count + 1;
  end loop;

  update public.purchase_orders
    set supplier_id = p_supplier_id,
        expected_delivery_date = p_expected_delivery_date,
        notes = nullif(btrim(coalesce(p_notes, '')), ''),
        updated_at = now()
    where id = p_po_id;

  return jsonb_build_object('id', p_po_id, 'po_number', v_po.po_number, 'item_count', v_count);
end;
$$;

create or replace function public.set_purchase_order_status(
  p_po_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_po public.purchase_orders%rowtype;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can change purchase order status.';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Purchase order not found.';
  end if;

  if p_status = 'pending' and v_po.status = 'draft' then
    update public.purchase_orders set status = 'pending', updated_at = now() where id = p_po_id;
  elsif p_status = 'sent' and v_po.status in ('draft', 'pending') then
    update public.purchase_orders set status = 'sent', sent_at = coalesce(sent_at, now()), updated_at = now() where id = p_po_id;
  elsif p_status = 'cancelled' and v_po.status in ('draft', 'pending', 'sent', 'partially_received') then
    update public.purchase_orders set status = 'cancelled', updated_at = now() where id = p_po_id;
  else
    raise exception 'This status change is not allowed.';
  end if;

  return jsonb_build_object('id', p_po_id, 'status', p_status);
end;
$$;

create or replace function public.record_purchase_order_receipt(
  p_po_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_po public.purchase_orders%rowtype;
  v_item jsonb;
  v_row public.purchase_order_items%rowtype;
  v_add integer;
  v_any_received boolean := false;
  v_all_received boolean := true;
  v_new_status text;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can record purchase order deliveries.';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Purchase order not found.';
  end if;
  if v_po.status not in ('sent', 'partially_received') then
    raise exception 'Only sent or partially received orders can record a delivery.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Delivery items are required.';
  end if;

  -- Update only the purchase order's received quantities. No batch or stock
  -- movement is changed here: stock must be added with Drug Inventory's
  -- existing Receive Stock feature.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if nullif(v_item->>'item_id', '') is null then
      continue;
    end if;

    begin
      v_add := coalesce((v_item->>'received_quantity')::integer, 0);
    exception when others then
      raise exception 'Received quantity must be a whole number.';
    end;
    continue when v_add = 0;
    if v_add < 0 then
      raise exception 'Received quantity cannot be negative.';
    end if;

    select * into v_row from public.purchase_order_items
    where id = (v_item->>'item_id')::uuid and purchase_order_id = p_po_id
    for update;
    if not found then
      raise exception 'A purchase order item was not found.';
    end if;
    if v_row.received_quantity + v_add > v_row.quantity then
      raise exception 'Cannot receive more than ordered for %.', v_row.product_name;
    end if;

    update public.purchase_order_items
      set received_quantity = received_quantity + v_add
      where id = v_row.id;

    v_any_received := true;
  end loop;

  if not v_any_received then
    raise exception 'Enter at least one received quantity.';
  end if;

  select bool_and(received_quantity >= quantity) into v_all_received
  from public.purchase_order_items
  where purchase_order_id = p_po_id;

  v_new_status := case when coalesce(v_all_received, false) then 'fully_received' else 'partially_received' end;

  update public.purchase_orders set status = v_new_status, updated_at = now() where id = p_po_id;

  return jsonb_build_object('id', p_po_id, 'status', v_new_status);
end;
$$;

-- ============================================================
-- 14) Function permissions
-- ============================================================

revoke all on function public.get_staff_directory() from public;
grant execute on function public.get_staff_directory() to authenticated;

revoke all on function public.issue_stock(uuid, integer, text, text, text, uuid) from public;
grant execute on function public.issue_stock(uuid, integer, text, text, text, uuid) to authenticated;

revoke all on function public.adjust_stock(uuid, text, integer, text, text, text) from public;
grant execute on function public.adjust_stock(uuid, text, integer, text, text, text) to authenticated;

revoke all on function public.start_stocktake(text, text, uuid[]) from public;
grant execute on function public.start_stocktake(text, text, uuid[]) to authenticated;

revoke all on function public.save_stocktake_counts(uuid, jsonb) from public;
grant execute on function public.save_stocktake_counts(uuid, jsonb) to authenticated;

revoke all on function public.submit_stocktake(uuid) from public;
grant execute on function public.submit_stocktake(uuid) to authenticated;

revoke all on function public.approve_stocktake(uuid, text) from public;
grant execute on function public.approve_stocktake(uuid, text) to authenticated;

revoke all on function public.cancel_stocktake(uuid) from public;
grant execute on function public.cancel_stocktake(uuid) to authenticated;

revoke all on function public.create_customer_return(uuid, integer, date, text, text, text, text) from public;
grant execute on function public.create_customer_return(uuid, integer, date, text, text, text, text) to authenticated;

revoke all on function public.review_customer_return(uuid, text, text) from public;
grant execute on function public.review_customer_return(uuid, text, text) to authenticated;

revoke all on function public.create_supplier_return(uuid, uuid, integer, date, text, text, text, uuid) from public;
grant execute on function public.create_supplier_return(uuid, uuid, integer, date, text, text, text, uuid) to authenticated;

revoke all on function public.create_purchase_order(uuid, date, text, jsonb) from public;
grant execute on function public.create_purchase_order(uuid, date, text, jsonb) to authenticated;

revoke all on function public.update_purchase_order(uuid, uuid, date, text, jsonb) from public;
grant execute on function public.update_purchase_order(uuid, uuid, date, text, jsonb) to authenticated;

revoke all on function public.set_purchase_order_status(uuid, text) from public;
grant execute on function public.set_purchase_order_status(uuid, text) to authenticated;

revoke all on function public.record_purchase_order_receipt(uuid, jsonb) from public;
grant execute on function public.record_purchase_order_receipt(uuid, jsonb) to authenticated;
