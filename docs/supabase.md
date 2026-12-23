# Shared game with Supabase

With the two settings in step 5 empty, the app runs in local mode (each device on its own).
Sample mode (`?sample=1`) is always local.

**Status:** the app side is tested against a stand-in server. The SQL has not been run on a real
database yet, so do the checks at the end.

## Setup (once)
1. Create a free project at supabase.com.
2. **Authentication > Sign In / Providers**: turn **Allow new users to sign up** off.
3. **SQL Editor**: paste all of [supabase.sql](supabase.sql) and run it.
4. Add the players (below).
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
Run [supabase-holidays.sql](supabase-holidays.sql), or a pending order placed around a holiday is
released a day early and can be copied. Each new year, add the dates there and to `holidays` in
`js/config.js`.

## Players
The sign-in tiles come from `players` in `js/config.js`; each needs a login with the same name.

No email or invite code is needed. The app turns the name a player types into `name@example.com`
(lower case, Roman letters and digits only), and the PIN is that login's password.

1. **Authentication > Users > Add user > Create new user**, once per player: email `name@example.com`
   (one word, such as the first name), password a 6-digit PIN, **Auto Confirm User** ticked.
2. In the SQL Editor, turn those logins into players:
   ```sql
   insert into public.players (id, name)
   select id, initcap(split_part(email, '@', 1)) from auth.users where email like '%@example.com'
   on conflict do nothing;
   ```
3. A database that already has an invite code: `delete from public.invite;`

A 6-digit PIN is weak by design: fine for pretend money, so do not reuse a bank or card PIN.

## Check before the family joins
Sign in as two players on two devices (or one normal and one private window).
1. A places a buy. B must **not** see it, and it must not appear in
   the network response for `orders` in B's browser.
2. A cancels it. B still never sees it.
3. A wrong PIN is refused.

To delete a player: **Authentication > Users**. Their orders go with them.

## Also
- A forgotten PIN is reset by you in the dashboard.
- Free projects can be paused after a period of inactivity; resume from the dashboard.
