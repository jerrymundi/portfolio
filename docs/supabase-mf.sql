-- Adds mutual funds to a database that already has bitcoin. Run once, in the SQL Editor.
begin;
alter table public.orders drop constraint orders_size;
alter table public.orders add constraint orders_size check (
  (amount is null and qty is not null and qty > 0 and qty <= 1000000
    and (symbol = 'BTC' or symbol ~ '^MF[0-9]+$' or qty = trunc(qty)))
  or (qty is null and amount is not null and (symbol = 'BTC' or symbol ~ '^MF[0-9]+$') and side = 'buy'
    and amount between 100 and 1000000000));
commit;
