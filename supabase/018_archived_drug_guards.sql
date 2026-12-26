-- PharmaTrack: archived drug guards
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
--
-- Archiving already exists (015_product_admin_and_corrections.sql). This file
-- adds the database guards that make archiving safe:
--   1) No direct DELETE from the browser. Drugs are removed only through
--      delete_product(), which archives any drug that has history.
--   2) A new batch cannot be received for an archived drug.
--   3) Archived drugs cannot be dispensed.
--
-- Historical batches, movements, returns and Staff Activity rows stay readable.

-- ============================================================
-- 1) Only delete_product() may remove a drug
-- ============================================================

do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'products'
      and cmd = 'DELETE'
  loop
    execute format('drop policy if exists %I on public.products', p.policyname);
  end loop;
end $$;

-- No delete policy means no row can be deleted from the client. The
-- delete_product() function still works because it runs as the table owner.

-- ============================================================
-- 2) Block new batches for archived drugs
-- ============================================================

create or replace function public.block_archived_product_batch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.products
    where id = new.product_id
      and archived_at is not null
  ) then
    raise exception 'This drug is archived. Restore it before you receive new stock.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_block_archived_product_batch on public.product_batches;
create trigger trg_block_archived_product_batch
  before insert on public.product_batches
  for each row execute function public.block_archived_product_batch();

-- ============================================================
-- 3) Block dispensing of archived drugs
-- ============================================================

create or replace function public.block_archived_product_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_archived_at timestamptz;
begin
  if new.movement_type = 'dispensed' then
    select p.archived_at
      into v_archived_at
    from public.product_batches pb
    join public.products p on p.id = pb.product_id
    where pb.id = new.batch_id;

    if v_archived_at is not null then
      raise exception 'This drug is archived. It cannot be dispensed. Restore it first.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_block_archived_product_movement on public.stock_movements;
create trigger trg_block_archived_product_movement
  before insert on public.stock_movements
  for each row execute function public.block_archived_product_movement();
