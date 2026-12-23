# Shared game with Supabase

With the two settings in step 5 empty, the app runs in local mode (each device on its own).
Sample mode (`?sample=1`) is always local.

**Status:** the app side is tested against a stand-in server. The SQL has not been run on a real
database yet, so do the checks at the end.

## Setup (once)
1. Create a free project at supabase.com.
2. **Authentication > Sign In / Providers**: under Email, turn **Confirm email** off.
   (The built-in mailer cannot send to your family.) Anyone can then create a login, but sees and
   does nothing without the invite code.
3. **SQL Editor**: paste all of [supabase.sql](supabase.sql) and run it.
4. In the SQL Editor, add your invite code. Make it long, since it can be guessed against:
   ```sql
   insert into public.invite values (encode(sha256(convert_to('YOUR-CODE', 'UTF8')), 'hex'));
   ```
5. Put the project URL and the **publishable** (or legacy **anon**) key in `js/config.js`.
   Both are safe to publish. **Never** use the secret or `service_role` key.

A database set up before bitcoin was added also needs [supabase-bitcoin.sql](supabase-bitcoin.sql), once,
then [supabase-mf.sql](supabase-mf.sql) for mutual funds.

## Who sees what
- The app shows each player only their own holdings and trades; for others it shows totals and the
  split by asset class. This is on screen only: any player can still read filled orders from the
  database with browser developer tools. Enforcing it in the database is planned (STATUS.md).
- A pending order is private to its owner. The database releases it at 15:30 IST on the day it
  fills; the screen shows it to others once the closing price has arrived.
- Cancelled orders stay private.

## Holidays (yearly)
Add NSE's weekday holidays, or a pending order placed around one is released a day early and can
be copied:
```sql
insert into public.holidays values ('2027-MM-DD') on conflict do nothing;
```

## Check before the family joins
Make two test players on two devices (or one normal and one private window).
1. A places a buy. B must **not** see it, and it must not appear in
   the network response for `orders` in B's browser.
2. A cancels it. B still never sees it.
3. A wrong invite code is refused.

To delete test players: **Authentication > Users**. Their orders go with them.

## Also
- A forgotten password is reset by you in the dashboard.
- Free projects can be paused after a period of inactivity; resume from the dashboard.
