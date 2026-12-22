-- PharmaTrack: atomic Receive Stock.
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.

create or replace function public.receive_stock(
  p_product_id uuid,
  p_batch_number text,
  p_manufacturing_date date default null,
  p_expiry_date date default null,
  p_supplier text default null,
  p_quantity integer default 0,
  p_unit_cost numeric default 0,
  p_selling_price numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_batch_id uuid;
begin
  if not public.is_manager() then
    raise exception 'You do not have permission to receive stock.';
  end if;

  if p_product_id is null then
    raise exception 'Select a medicine.';
  end if;
  if p_batch_number is null or btrim(p_batch_number) = '' then
    raise exception 'Enter a batch number.';
  end if;
  if p_expiry_date is null then
    raise exception 'Enter an expiry date.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be a positive whole number.';
  end if;
  if p_unit_cost is null or p_unit_cost < 0 then
    raise exception 'Unit cost cannot be negative.';
  end if;
  if p_selling_price is null or p_selling_price < 0 then
    raise exception 'Selling price cannot be negative.';
  end if;
  if p_expiry_date <= current_date then
    raise exception 'Expiry date must be in the future.';
  end if;

  insert into public.product_batches (
    product_id, batch_number, manufacturing_date, expiry_date, supplier,
    quantity_on_hand, unit_cost, selling_price
  ) values (
    p_product_id, btrim(p_batch_number), p_manufacturing_date, p_expiry_date, nullif(btrim(coalesce(p_supplier, '')), ''),
    p_quantity, p_unit_cost, p_selling_price
  )
  returning id into v_batch_id;

  insert into public.stock_movements (
    batch_id, movement_type, quantity, reference_number, notes, created_by
  ) values (
    v_batch_id, 'received', p_quantity, btrim(p_batch_number), 'Initial stock received', v_uid
  );

  return jsonb_build_object('batch_id', v_batch_id);
end;
$$;
