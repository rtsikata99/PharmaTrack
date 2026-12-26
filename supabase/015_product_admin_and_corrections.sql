-- PharmaTrack: safe drug removal + manager transaction corrections
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
--
-- 1) products: archive columns, so a drug with stock history is never erased.
-- 2) delete_product(): manager-only RPC. Deletes a drug only when it has no
--    stock history. Otherwise archives it and reports why.
-- 3) restore_product(): manager-only RPC to bring an archived drug back.
-- 4) stock_movements: void columns, so a wrong transaction is kept in the
--    audit trail and marked as voided, with a balancing reversal movement.
-- 5) void_stock_movement(): manager-only RPC. Requires a reason, corrects the
--    batch balance and writes an audit log entry.

-- ============================================================
-- 1) Products archive columns
-- ============================================================

alter table public.products
  add column if not exists archived_at timestamptz;
alter table public.products
  add column if not exists archived_by uuid references public.profiles(id) on delete set null;
alter table public.products
  add column if not exists archive_reason text;

create index if not exists idx_products_archived_at
  on public.products(archived_at)
  where archived_at is not null;

-- ============================================================
-- 2) delete_product (manager only)
-- ============================================================

create or replace function public.delete_product(p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_product public.products%rowtype;
  v_batches integer := 0;
  v_movements integer := 0;
  v_stocktake_items integer := 0;
  v_stock_returns integer := 0;
  v_po_items integer := 0;
  v_in_stock integer := 0;
  v_reason text;
  v_blocked_by text;
  v_old jsonb;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can delete a drug.';
  end if;
  if p_product_id is null then
    raise exception 'Select a drug.';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'This drug does not exist in inventory. Refresh the page and try again.';
  end if;

  select count(*), coalesce(sum(greatest(coalesce(quantity_on_hand, 0), 0)), 0)
    into v_batches, v_in_stock
  from public.product_batches
  where product_id = p_product_id;

  select count(*)
    into v_movements
  from public.stock_movements sm
  join public.product_batches pb on pb.id = sm.batch_id
  where pb.product_id = p_product_id;

  select count(*)
    into v_stocktake_items
  from public.stocktake_items
  where product_id = p_product_id;

  select count(*)
    into v_stock_returns
  from public.stock_returns
  where product_id = p_product_id;

  select count(*)
    into v_po_items
  from public.purchase_order_items
  where product_id = p_product_id;

  v_old := jsonb_build_object(
    'id', v_product.id,
    'sku', v_product.sku,
    'generic_name', v_product.generic_name,
    'strength', v_product.strength,
    'batch_count', v_batches,
    'movement_count', v_movements
  );

  -- A drug with batches, movements or other stock records keeps its history.
  if v_batches > 0 or v_movements > 0 or v_stocktake_items > 0
     or v_stock_returns > 0 or v_po_items > 0 then
    v_reason := format(
      'Archived instead of deleted: %s batch(es), %s stock movement(s), %s stocktake item(s), %s return(s), %s purchase order item(s).',
      v_batches, v_movements, v_stocktake_items, v_stock_returns, v_po_items
    );

    update public.products
      set archived_at = now(),
          archived_by = v_uid,
          archive_reason = v_reason,
          updated_at = now()
      where id = p_product_id;

    insert into public.audit_logs (actor_id, action, table_name, record_id, old_values, new_values)
    values (
      v_uid, 'archive_product', 'products', p_product_id,
      v_old,
      jsonb_build_object('archived_at', now(), 'reason', v_reason)
    );

    return jsonb_build_object(
      'status', 'archived',
      'product_id', v_product.id,
      'generic_name', v_product.generic_name,
      'batch_count', v_batches,
      'movement_count', v_movements,
      'in_stock', v_in_stock,
      'reason', v_reason
    );
  end if;

  -- No history: a real delete is safe. Any hidden constraint is caught and
  -- reported instead of failing silently or deleting history.
  begin
    delete from public.products where id = p_product_id;
  exception when foreign_key_violation then
    v_blocked_by := sqlerrm;
    v_reason := 'Archived instead of deleted: this drug is still referenced by another record.';

    update public.products
      set archived_at = now(),
          archived_by = v_uid,
          archive_reason = v_reason,
          updated_at = now()
      where id = p_product_id;

    insert into public.audit_logs (actor_id, action, table_name, record_id, old_values, new_values)
    values (
      v_uid, 'archive_product', 'products', p_product_id,
      v_old,
      jsonb_build_object('archived_at', now(), 'reason', v_reason, 'blocked_by', v_blocked_by)
    );

    return jsonb_build_object(
      'status', 'archived',
      'product_id', v_product.id,
      'generic_name', v_product.generic_name,
      'batch_count', v_batches,
      'movement_count', v_movements,
      'in_stock', v_in_stock,
      'reason', v_reason,
      'blocked_by', v_blocked_by
    );
  end;

  insert into public.audit_logs (actor_id, action, table_name, record_id, old_values, new_values)
  values (v_uid, 'delete_product', 'products', p_product_id, v_old, null);

  return jsonb_build_object(
    'status', 'deleted',
    'product_id', v_product.id,
    'generic_name', v_product.generic_name,
    'batch_count', 0,
    'movement_count', 0,
    'in_stock', 0
  );
end;
$$;

-- ============================================================
-- 3) restore_product (manager only)
-- ============================================================

create or replace function public.restore_product(p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_product public.products%rowtype;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can restore a drug.';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'This drug does not exist in inventory.';
  end if;
  if v_product.archived_at is null then
    return jsonb_build_object('status', 'active', 'product_id', p_product_id);
  end if;

  update public.products
    set archived_at = null, archived_by = null, archive_reason = null, updated_at = now()
    where id = p_product_id;

  insert into public.audit_logs (actor_id, action, table_name, record_id, old_values, new_values)
  values (
    v_uid, 'restore_product', 'products', p_product_id,
    jsonb_build_object('archived_at', v_product.archived_at, 'archive_reason', v_product.archive_reason),
    jsonb_build_object('archived_at', null)
  );

  return jsonb_build_object('status', 'active', 'product_id', p_product_id);
end;
$$;

-- ============================================================
-- 4) stock_movements void columns
-- ============================================================

alter table public.stock_movements
  add column if not exists voided_at timestamptz;
alter table public.stock_movements
  add column if not exists voided_by uuid references public.profiles(id) on delete set null;
alter table public.stock_movements
  add column if not exists void_reason text;
alter table public.stock_movements
  add column if not exists reversal_of uuid references public.stock_movements(id) on delete set null;

create index if not exists idx_stock_movements_voided_at
  on public.stock_movements(voided_at)
  where voided_at is not null;
create index if not exists idx_stock_movements_reversal_of
  on public.stock_movements(reversal_of)
  where reversal_of is not null;

-- ============================================================
-- 5) void_stock_movement (manager only)
--    The original row is kept and marked as voided. A balancing reversal
--    movement is added so the batch balance stays correct. No record is deleted.
-- ============================================================

create or replace function public.void_stock_movement(
  p_movement_id uuid,
  p_reason text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_movement public.stock_movements%rowtype;
  v_batch public.product_batches%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_stock_delta integer := 0; -- stock change caused by the original movement
  v_new_qty integer;
  v_reversal_id uuid;
  v_reversal_type text;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can void a transaction.';
  end if;
  if p_movement_id is null then
    raise exception 'Select a transaction.';
  end if;
  if v_reason is null or length(v_reason) < 5 then
    raise exception 'Enter a reason with at least 5 characters for voiding this transaction.';
  end if;

  select * into v_movement
  from public.stock_movements
  where id = p_movement_id
  for update;

  if not found then
    raise exception 'Transaction not found.';
  end if;
  if v_movement.voided_at is not null then
    raise exception 'This transaction is already voided.';
  end if;
  if v_movement.reversal_of is not null then
    raise exception 'A reversal record cannot be voided. Void the original transaction instead.';
  end if;

  select * into v_batch
  from public.product_batches
  where id = v_movement.batch_id
  for update;

  if not found then
    raise exception 'The batch for this transaction no longer exists.';
  end if;

  -- Stock effect of the original transaction.
  v_stock_delta := case
    when v_movement.movement_type in ('received', 'adjustment_in', 'customer_return_release') then abs(v_movement.quantity)
    when v_movement.movement_type in ('dispensed', 'adjustment_out', 'damaged', 'expired', 'disposed', 'supplier_return') then -abs(v_movement.quantity)
    else 0
  end;

  if v_stock_delta <> 0 then
    v_new_qty := v_batch.quantity_on_hand - v_stock_delta;

    if v_new_qty < 0 then
      raise exception 'This transaction cannot be voided. Batch % only has % unit(s) on hand and % unit(s) would have to be removed.',
        v_batch.batch_number, v_batch.quantity_on_hand, abs(v_stock_delta);
    end if;

    update public.product_batches
      set quantity_on_hand = v_new_qty, updated_at = now()
      where id = v_batch.id;

    v_reversal_type := case when v_stock_delta > 0 then 'adjustment_out' else 'adjustment_in' end;

    insert into public.stock_movements
      (batch_id, movement_type, quantity, reference_number, notes, reason, created_by, reversal_of)
    values (
      v_batch.id,
      v_reversal_type,
      abs(v_stock_delta),
      v_movement.reference_number,
      concat_ws(' · ', 'Reversal of voided transaction ' || v_movement.id, 'Void reason: ' || v_reason, v_notes),
      'void_reversal',
      v_uid,
      v_movement.id
    )
    returning id into v_reversal_id;
  end if;

  update public.stock_movements
    set voided_at = now(),
        voided_by = v_uid,
        void_reason = v_reason
    where id = p_movement_id;

  insert into public.audit_logs (actor_id, action, table_name, record_id, old_values, new_values)
  values (
    v_uid,
    'void_stock_movement',
    'stock_movements',
    p_movement_id,
    to_jsonb(v_movement),
    jsonb_build_object(
      'voided_at', now(),
      'voided_by', v_uid,
      'void_reason', v_reason,
      'reversal_movement_id', v_reversal_id,
      'batch_new_quantity', v_new_qty,
      'notes', v_notes
    )
  );

  return jsonb_build_object(
    'movement_id', p_movement_id,
    'status', 'voided',
    'reversal_movement_id', v_reversal_id,
    'batch_id', v_batch.id,
    'batch_new_quantity', coalesce(v_new_qty, v_batch.quantity_on_hand),
    'stock_adjusted', v_stock_delta <> 0
  );
end;
$$;

-- ============================================================
-- 6) Function permissions
-- ============================================================

revoke all on function public.delete_product(uuid) from public;
grant execute on function public.delete_product(uuid) to authenticated;

revoke all on function public.restore_product(uuid) from public;
grant execute on function public.restore_product(uuid) to authenticated;

revoke all on function public.void_stock_movement(uuid, text, text) from public;
grant execute on function public.void_stock_movement(uuid, text, text) to authenticated;

-- ============================================================
-- 7) Diagnostics (read only, not run automatically)
--    Use these queries to inspect one drug before you delete it.
-- ============================================================
/*
-- a) The drug row itself: check the id, name and text columns.
select id, sku, generic_name, brand_name, strength, dosage_form, category,
       manufacturer, reorder_level, archived_at, created_at
from public.products
order by created_at asc;

-- b) How much history the drug holds.
select p.id, p.generic_name,
       count(distinct pb.id) as batches,
       coalesce(sum(pb.quantity_on_hand), 0) as units_on_hand,
       count(sm.id) as stock_movements
from public.products p
left join public.product_batches pb on pb.product_id = p.id
left join public.stock_movements sm on sm.batch_id = pb.id
group by p.id, p.generic_name
order by batches desc;

-- c) Foreign keys that reference products (to find hidden blockers).
select conname, conrelid::regclass as child_table, confdeltype
from pg_constraint
where confrelid = 'public.products'::regclass and contype = 'f';

-- d) Products table shape (to compare old and new records).
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'products'
order by ordinal_position;
*/
