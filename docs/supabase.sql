-- Jerrymundi schema. Paste the whole file into Supabase > SQL Editor and run it once.
-- Then add your invite code (see supabase.md). Do not write the code into this file.

create table public.invite (code_hash text primary key);
create table public.holidays (d date primary key);  -- NSE weekday holidays
create table public.players (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 30),
  created_at timestamptz not null default now()
);
create unique index players_name on public.players (lower(name));
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.players on delete cascade,
  symbol text not null check (char_length(symbol) between 1 and 20),
  side text not null check (side in ('buy', 'sell')),
  qty numeric(18, 8),
  amount numeric(14, 2),  -- rupees, for a fund or bitcoin buy instead of qty
  placed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  constraint orders_size check (
    (amount is null and qty is not null and qty > 0 and qty <= 1000000 and (symbol = 'BTC' or symbol ~ '^MF[0-9]+$' or qty = trunc(qty)))
    or (qty is null and amount is not null and (symbol = 'BTC' or symbol ~ '^MF[0-9]+$') and side = 'buy' and amount between 100 and 1000000000))
);

alter table public.invite enable row level security;    -- no policies: clients cannot touch it
alter table public.holidays enable row level security;  -- no policies: clients cannot touch it
alter table public.players enable row level security;
alter table public.orders enable row level security;

-- 15:30 IST on the first day, from the order's eligible date, that is not a weekend
-- (and, if asked, not a listed holiday).
create function public.first_close(placed timestamptz, skip_holidays boolean) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  local_ts timestamp := placed at time zone 'Asia/Kolkata';
  day date := local_ts::date;
begin
  if local_ts::time >= time '15:30' then day := day + 1; end if;
  while extract(isodow from day) > 5
        or (skip_holidays and exists (select 1 from holidays h where h.d = day)) loop
    day := day + 1;
  end loop;
  return (day + time '15:30') at time zone 'Asia/Kolkata';
end $$;

create function public.is_player() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from players where id = auth.uid()) $$;

create policy read_players on public.players for select to authenticated using (public.is_player());

-- THE PRIVACY RULE. You always see your own orders. Others see one only after the close it
-- fills at has passed, so it cannot be copied at the same price.
create policy read_orders on public.orders for select to authenticated using (
  user_id = auth.uid()
  or (public.is_player() and cancelled_at is null and now() >= public.first_close(placed_at, true))
);
create policy add_order on public.orders for insert to authenticated
  with check (user_id = auth.uid() and public.is_player());

create function public.join_game(invite_code text, player_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (
    select 1 from invite where code_hash = encode(sha256(convert_to(invite_code, 'UTF8')), 'hex')
  ) then
    raise exception 'wrong_code';
  end if;
  insert into players (id, name) values (auth.uid(), trim(player_name));
end $$;

-- Same deadline as the app (weekends skipped, holidays not). Returns false when too late.
create function public.cancel_order(order_id uuid) returns boolean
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

-- Permissions. Clients may choose only symbol, side and size: the server sets who and when.
revoke all on public.invite, public.holidays, public.players, public.orders from anon, authenticated;
grant select on public.players, public.orders to authenticated;
grant insert (symbol, side, qty, amount) on public.orders to authenticated;
revoke execute on function public.first_close(timestamptz, boolean), public.is_player(),
  public.join_game(text, text), public.cancel_order(uuid) from public, anon;
grant execute on function public.first_close(timestamptz, boolean), public.is_player(),
  public.join_game(text, text), public.cancel_order(uuid) to authenticated;

insert into public.holidays values ('2026-12-25'), ('2027-01-26');
