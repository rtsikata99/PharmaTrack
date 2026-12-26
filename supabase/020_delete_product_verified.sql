-- PharmaTrack: verified drug removal
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
--
-- Problem this fixes:
-- A DELETE from the browser could remove zero rows and still return no error.
-- The app then showed "deleted" while the drug was still in the table.
--
-- This file keeps the archive rule from 015 and adds proof of the write:
--   1) The archive update must change exactly one row, and archived_at must be
--      set afterwards. Otherwise the function raises an error.
--   2) The permanent delete must remove exactly one row. Zero rows raises an
--      error instead of a false success.
--   3) A foreign key block on delete is caught as foreign_key_violation OR
--      restrict_violation and becomes an archive, not a silent no-op.
--   4) A drug that is already archived returns its archived state.
--
-- No cascading delete is added. Batches, movements, returns and Staff Activity
-- rows stay intact.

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
  v_rows integer := 0;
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

  -- Already archived: report the stored state, do not touch it again.
  if v_product.archived_at is not null then
    return jsonb_build_object(
      'status', 'archived',
      'already_archived', true,
      'product_id', v_product.id,
      'generic_name', v_product.generic_name,
      'reason', coalesce(v_product.archive_reason, 'This drug is already archived.')
    );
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
      where id = p_product_id
        and archived_at is null;

    get diagnostics v_rows = row_count;

    if v_rows <> 1 or not exists (
      select 1 from public.products
      where id = p_product_id and archived_at is not null
    ) then
      raise exception 'The archive did not save. The database changed no row. Refresh the page and try again.';
    end if;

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
    get diagnostics v_rows = row_count;
  exception
    when foreign_key_violation or restrict_violation then
      v_rows := 0;
      v_blocked_by := sqlerrm;
      v_reason := 'Archived instead of deleted: this drug is still referenced by another record.';

      update public.products
        set archived_at = now(),
            archived_by = v_uid,
            archive_reason = v_reason,
            updated_at = now()
        where id = p_product_id
          and archived_at is null;

      get diagnostics v_rows = row_count;

      if v_rows <> 1 or not exists (
        select 1 from public.products
        where id = p_product_id and archived_at is not null
      ) then
        raise exception 'The drug is referenced by another record and could not be archived. Nothing was changed.';
      end if;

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

  -- Zero rows means something blocked the delete (for example a database
  -- trigger or a security rule). Never report this as a success.
  if v_rows <> 1 then
    raise exception 'The database did not delete this drug. No row was removed. Refresh the page and check the drug again.';
  end if;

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

revoke all on function public.delete_product(uuid) from public;
grant execute on function public.delete_product(uuid) to authenticated;
