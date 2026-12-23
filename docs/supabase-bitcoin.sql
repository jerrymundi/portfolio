-- Adds bitcoin to a database made with the earlier supabase.sql. Run once, in the SQL Editor.
begin;
alter table public.orders drop constraint orders_qty_check;
alter table public.orders alter column qty type numeric(18, 8);
alter table public.orders alter column qty drop not null;
alter table public.orders add column amount numeric(14, 2);
alter table public.orders add constraint orders_size check (
  (amount is null and qty is not null and qty > 0 and qty <= 1000000 and (symbol = 'BTC' or qty = trunc(qty)))
  or (qty is null and amount is not null and symbol = 'BTC' and side = 'buy' and amount between 100 and 1000000000));
grant insert (amount) on public.orders to authenticated;

create or replace function public.cancel_order(order_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update orders set cancelled_at = now()
  where id = order_id and user_id = auth.uid() and cancelled_at is null
    -- Bitcoin trades every day, so its deadline does not skip weekends.
    and now() < case when symbol = 'BTC'
      then (((placed_at at time zone 'Asia/Kolkata') + interval '8 hours 30 minutes')::date + time '15:30') at time zone 'Asia/Kolkata'
      else first_close(placed_at, false) end;
  return found;
end $$;
commit;
