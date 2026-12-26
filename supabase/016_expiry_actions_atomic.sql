-- PharmaTrack: atomic expiry actions (disposal, supplier return, quarantine)
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
--
-- Problem fixed: the Expiry Tracking screen used to write the movement, the
-- batch quantity and the expiry log as three separate requests, using a stock
-- quantity read earlier by the browser. A newer dispense could be overwritten.
--
-- These functions now lock the batch row, read the live quantity, validate the
-- request, change stock and write all records in one transaction. If any step
-- fails, the whole action rolls back.
--
-- Manager only, matching the existing rule on the Expiry Tracking screen.

-- ============================================================
-- 1) Record disposal of expired / damaged stock
-- ============================================================

create or replace function public.dispose_stock(
  p_batch_id uuid,
  p_quantity integer,
  p_reason text default null,
  p_notes text default null,
  p_reference text default null,
  p_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_batch public.product_batches%rowtype;
  v_previous integer;
  v_new_qty integer;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_note_text text;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can record stock disposal.';
  end if;
  if p_batch_id is null then
    raise exception 'Select a batch.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Enter a whole quantity of 1 or more.';
  end if;

  -- Duplicate protection for double clicks and retries.
  if p_request_id is not null then
    insert into public.stock_operations (id, operation_type, created_by)
    values (p_request_id, 'dispose', v_uid)
    on conflict (id) do nothing;

    if not found then
      select pb.quantity_on_hand into v_previous
      from public.product_batches pb
      where pb.id = p_batch_id;
      return jsonb_build_object(
        'duplicate', true,
        'batch_id', p_batch_id,
        'new_quantity', coalesce(v_previous, 0)
      );
    end if;
  end if;

  -- Lock the row so no concurrent dispense or return can change it.
  select * into v_batch
  from public.product_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'Batch not found.';
  end if;

  v_previous := v_batch.quantity_on_hand;

  if p_quantity > v_previous then
    raise exception 'Quantity cannot be more than the % unit(s) on hand.', v_previous;
  end if;

  v_new_qty := v_previous - p_quantity;
  v_note_text := concat_ws(' · ',
    coalesce(v_reason, 'Expired stock disposed'),
    'Quantity: ' || p_quantity,
    'On hand before: ' || v_previous,
    v_notes
  );

  update public.product_batches
    set quantity_on_hand = v_new_qty, updated_at = now()
    where id = v_batch.id;

  insert into public.stock_movements
    (batch_id, movement_type, quantity, reference_number, notes, reason, created_by)
  values (
    v_batch.id, 'disposed', p_quantity, v_reference, v_note_text,
    coalesce(v_reason, 'disposed'), v_uid
  );

  insert into public.expiry_action_log
    (batch_id, action_type, quantity_affected, notes, performed_by)
  values (v_batch.id, 'disposed', p_quantity, v_note_text, v_uid);

  return jsonb_build_object(
    'duplicate', false,
    'batch_id', v_batch.id,
    'previous_quantity', v_previous,
    'quantity_disposed', p_quantity,
    'new_quantity', v_new_qty
  );
end;
$$;

-- ============================================================
-- 2) Return expired / quarantined stock to the supplier
-- ============================================================

create or replace function public.return_stock_to_supplier(
  p_batch_id uuid,
  p_quantity integer,
  p_reason text default null,
  p_notes text default null,
  p_reference text default null,
  p_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_batch public.product_batches%rowtype;
  v_previous integer;
  v_new_qty integer;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_note_text text;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can record a supplier return.';
  end if;
  if p_batch_id is null then
    raise exception 'Select a batch.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Enter a whole quantity of 1 or more.';
  end if;

  if p_request_id is not null then
    insert into public.stock_operations (id, operation_type, created_by)
    values (p_request_id, 'expiry_supplier_return', v_uid)
    on conflict (id) do nothing;

    if not found then
      select pb.quantity_on_hand into v_previous
      from public.product_batches pb
      where pb.id = p_batch_id;
      return jsonb_build_object(
        'duplicate', true,
        'batch_id', p_batch_id,
        'new_quantity', coalesce(v_previous, 0)
      );
    end if;
  end if;

  select * into v_batch
  from public.product_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'Batch not found.';
  end if;

  if exists (
    select 1 from public.products p
    where p.id = v_batch.product_id and p.archived_at is not null
  ) then
    raise exception 'This drug is archived. Restore it before you record a supplier return.';
  end if;

  if v_batch.supplier is null or btrim(v_batch.supplier) = '' then
    raise exception 'This batch has no supplier recorded. Add a supplier before recording a return.';
  end if;

  v_previous := v_batch.quantity_on_hand;

  if p_quantity > v_previous then
    raise exception 'Quantity cannot be more than the % unit(s) on hand.', v_previous;
  end if;

  v_new_qty := v_previous - p_quantity;
  v_note_text := concat_ws(' · ',
    coalesce(v_reason, 'Expired stock returned to supplier: ' || v_batch.supplier),
    'Quantity: ' || p_quantity,
    'On hand before: ' || v_previous,
    v_notes
  );

  update public.product_batches
    set quantity_on_hand = v_new_qty, updated_at = now()
    where id = v_batch.id;

  insert into public.stock_movements
    (batch_id, movement_type, quantity, reference_number, notes, reason, created_by)
  values (
    v_batch.id, 'return', p_quantity, v_reference, v_note_text,
    coalesce(v_reason, 'returned_to_supplier'), v_uid
  );

  insert into public.expiry_action_log
    (batch_id, action_type, quantity_affected, notes, performed_by)
  values (v_batch.id, 'returned_to_supplier', p_quantity, v_note_text, v_uid);

  return jsonb_build_object(
    'duplicate', false,
    'batch_id', v_batch.id,
    'previous_quantity', v_previous,
    'quantity_returned', p_quantity,
    'new_quantity', v_new_qty
  );
end;
$$;

-- ============================================================
-- 3) Quarantine a batch
--    Quarantine is a status change, not a quantity change.
-- ============================================================

create or replace function public.quarantine_batch(
  p_batch_id uuid,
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
  v_batch public.product_batches%rowtype;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_note_text text;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can quarantine a batch.';
  end if;
  if p_batch_id is null then
    raise exception 'Select a batch.';
  end if;

  select * into v_batch
  from public.product_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'Batch not found.';
  end if;
  if coalesce(v_batch.stock_status, 'available') = 'quarantined' then
    raise exception 'This batch is already quarantined.';
  end if;

  v_note_text := coalesce(v_notes, 'Batch marked as quarantined');

  update public.product_batches
    set stock_status = 'quarantined', updated_at = now()
    where id = v_batch.id;

  insert into public.stock_movements
    (batch_id, movement_type, quantity, reference_number, notes, reason, created_by)
  values (
    v_batch.id, 'quarantined', greatest(coalesce(v_batch.quantity_on_hand, 0), 0),
    v_reference, v_note_text, 'quarantined', v_uid
  );

  insert into public.expiry_action_log
    (batch_id, action_type, quantity_affected, notes, performed_by)
  values (
    v_batch.id, 'quarantined', greatest(coalesce(v_batch.quantity_on_hand, 0), 0),
    v_note_text, v_uid
  );

  return jsonb_build_object(
    'batch_id', v_batch.id,
    'stock_status', 'quarantined',
    'quantity_on_hand', v_batch.quantity_on_hand
  );
end;
$$;

-- ============================================================
-- 4) Permissions
-- ============================================================

revoke all on function public.dispose_stock(uuid, integer, text, text, text, uuid) from public;
grant execute on function public.dispose_stock(uuid, integer, text, text, text, uuid) to authenticated;

revoke all on function public.return_stock_to_supplier(uuid, integer, text, text, text, uuid) from public;
grant execute on function public.return_stock_to_supplier(uuid, integer, text, text, text, uuid) to authenticated;

revoke all on function public.quarantine_batch(uuid, text, text) from public;
grant execute on function public.quarantine_batch(uuid, text, text) to authenticated;
