-- PharmaTrack: correct stocktake approval calculation
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
--
-- Problem fixed: approval compared the physical count with the system
-- quantity from when the count started, then added that difference to the
-- CURRENT quantity. Dispensing during the count was therefore counted twice.
--
-- Example: opening 100, count starts, 10 dispensed, physical count 90.
--   Old result: 90 + (90 - 100) = 80  (wrong)
--   New result: 90             (correct)
--
-- The new function rebuilds the expected quantity for each batch at the time
-- the item was counted, using the stock movements recorded after that count.
-- It also stores the system quantity, variance, final quantity and approval
-- details, and keeps the existing duplicate-approval guard.

-- ============================================================
-- 1) Store the audit values on each counted item
-- ============================================================

alter table public.stocktake_items
  add column if not exists system_quantity integer;
alter table public.stocktake_items
  add column if not exists variance integer;
alter table public.stocktake_items
  add column if not exists movements_after_count integer;
alter table public.stocktake_items
  add column if not exists approved_quantity integer;
alter table public.stocktake_items
  add column if not exists adjusted_at timestamptz;

-- ============================================================
-- 2) Approve a stocktake (manager only)
-- ============================================================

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
  v_batch public.product_batches%rowtype;
  v_ref_time timestamptz;
  v_net_after bigint;
  v_expected integer;
  v_diff integer;
  v_new_qty integer;
  v_adjusted integer := 0;
  v_net_delta integer := 0;
  v_notes text := nullif(btrim(coalesce(p_review_notes, '')), '');
  v_note_text text;
begin
  if not public.is_manager() then
    raise exception 'Only a manager can approve a stocktake.';
  end if;
  if p_stocktake_id is null then
    raise exception 'Select a stocktake.';
  end if;

  -- Row lock serialises two managers who approve at the same time.
  select * into v_st
  from public.stocktakes
  where id = p_stocktake_id
  for update;

  if not found then
    raise exception 'Stocktake not found.';
  end if;
  if v_st.status = 'completed' or v_st.approved_at is not null then
    raise exception 'This stocktake is already approved. It cannot be approved again.';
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
    if v_item.batch_id is null then
      raise exception 'Batch for % no longer exists. The stocktake cannot be approved.', v_item.medicine_name;
    end if;

    -- Lock the batch before reading its live quantity.
    select * into v_batch
    from public.product_batches
    where id = v_item.batch_id
    for update;

    if not found then
      raise exception 'Batch for % no longer exists. The stocktake cannot be approved.', v_item.medicine_name;
    end if;

    -- Rebuild the expected quantity at the moment the item was counted.
    -- Movements after that moment must not be treated as a counting error.
    v_ref_time := coalesce(v_item.counted_at, v_st.submitted_at, v_st.started_at, now());

    select coalesce(sum(
      case
        when sm.movement_type in ('received', 'adjustment_in', 'customer_return_release') then sm.quantity
        when sm.movement_type in ('dispensed', 'adjustment_out', 'damaged', 'expired', 'disposed', 'supplier_return') then -sm.quantity
        else 0
      end
    ), 0)
    into v_net_after
    from public.stock_movements sm
    where sm.batch_id = v_item.batch_id
      and sm.created_at > v_ref_time;

    v_expected := v_batch.quantity_on_hand - v_net_after::integer;
    v_diff := v_item.physical_quantity - v_expected;
    v_new_qty := v_batch.quantity_on_hand + v_diff;

    if v_new_qty < 0 then
      raise exception 'Approving % would make batch % negative. Current quantity is %.',
        v_item.medicine_name, coalesce(v_item.batch_number, '-'), v_batch.quantity_on_hand;
    end if;

    update public.stocktake_items
      set system_quantity = v_expected,
          variance = v_diff,
          movements_after_count = v_net_after::integer,
          approved_quantity = v_new_qty,
          adjusted_at = now()
      where id = v_item.id;

    if v_diff <> 0 then
      v_note_text := concat_ws(' · ',
        'Stocktake: ' || coalesce(v_st.title, 'Physical count'),
        'Recorded at count: ' || coalesce(v_item.recorded_quantity, 0),
        'Expected at count: ' || v_expected,
        'Physical count: ' || v_item.physical_quantity,
        'Variance: ' || v_diff,
        'Movements after count: ' || v_net_after,
        v_notes
      );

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
        v_note_text,
        'stocktake',
        v_uid
      );

      v_adjusted := v_adjusted + 1;
      v_net_delta := v_net_delta + v_diff;
    end if;
  end loop;

  update public.stocktakes
    set status = 'completed',
        approved_by = v_uid,
        approved_at = now(),
        review_notes = v_notes,
        updated_at = now()
    where id = p_stocktake_id;

  insert into public.audit_logs (actor_id, action, table_name, record_id, old_values, new_values)
  values (
    v_uid,
    'approve_stocktake',
    'stocktakes',
    p_stocktake_id,
    jsonb_build_object('status', v_st.status, 'approved_at', v_st.approved_at),
    jsonb_build_object(
      'status', 'completed',
      'approved_by', v_uid,
      'approved_at', now(),
      'items_adjusted', v_adjusted,
      'net_quantity_change', v_net_delta
    )
  );

  return jsonb_build_object(
    'stocktake_number', v_st.stocktake_number,
    'status', 'completed',
    'items_adjusted', v_adjusted,
    'net_quantity_change', v_net_delta
  );
end;
$$;

revoke all on function public.approve_stocktake(uuid, text) from public;
grant execute on function public.approve_stocktake(uuid, text) to authenticated;
