# Status and next steps

Last updated: 23 December 2026.

## Built (Phases 0 and 1)
- Sign-in with name and 6-digit PIN (owner creates logins), "How to play" page, portfolio, orders, leaderboard, per-player page.
- Order warnings, "Available to invest", (i) notes, English/Hindi, mobile-first layout.
- Sample mode (`?sample=1`, localhost) with its own storage.
- Price script and GitHub workflow (prices and publishing). Real closes fetched up to 21 Dec 2026.
- Shared game over Supabase: **configured** (URL and publishable key in `js/config.js`), SQL run without
  errors. Sign-up works (confirm email off). Two-player privacy check passed; test users kept for now.
- Files (export/import) screen exists but is hidden.

## Verified, and not
| Area | State |
|---|---|
| Engine, storage, i18n, Supabase adapter | 26 JS tests pass |
| Price script | 4 Python tests pass; one real run worked |
| Screens | Driven in headless Chrome; shared mode against a stand-in server |
| `docs/supabase.sql` | Ran on the real project without errors; behaviour not tested |
| GitHub workflow, live Pages site | Manual run and site load work; schedule not yet seen |
| Real phone, Hindi wording | **Not checked** |

## Next, in order
1. Site is live on the organisation's GitHub Pages (repo `portfolio`); manual workflow run succeeded.
   Owner: check it on a phone, and that the scheduled runs keep prices current.
2. Before the family joins: turn sign-ups off, delete test players, add the four players
   ([supabase.md](supabase.md)), NSE holidays in the database.
3. Then bitcoin, then mutual funds.

## Mutual funds (built, not yet pushed)
- 30 direct-growth equity funds: 5 each of index, large, mid, small, flexi cap and sector. Codes and
  NAVs checked on api.mfapi.in.
- Owner: run `supabase-mf.sql`, commit, pull, push, then run the workflow to fetch NAVs.

## Bitcoin and tap-to-open sections (live)
- 24x7 bitcoin trading is a TODO: see [later.md](later.md).

## Four asset classes: plan (step 2 built, 23 December 2026)
Approach: simplest version first; add the rest in stages.

Decided:
- Classes: stocks, mutual funds, gold, bitcoin. A gold ETF or gold fund counts as gold.
- No limits per asset class. 25% per single holding, gold and bitcoin included.
- Mutual funds: a fixed list of about 30 equity funds, not a search across all funds.
- Privacy: hide on screen only for now (others see the split by class). Database enforcement later.


Step 2 is built: gold ETF (GOLDBEES), split by class, others' pages without holdings.
23 JS and 4 Python tests pass; screens checked in headless Chrome with sample prices.
Real GOLDBEES closes fetched up to 17 Dec 2026; the source had none for 18 and 21 Dec (check again,
and spot-check against NSE). Its charges (no STT) are written from memory, and the new Hindi wording is unchecked.

Roadmap:
1. Try the current stocks game live with test players (Supabase, Pages, price Action).
2. Classes, one gold ETF, others' view by class.
3. Bitcoin (fractional quantities, weekend prices).
4. Mutual funds: about 5 each of index, large, mid, small, flexi cap and sector funds.
5. Family joins.
6. Polish: database privacy, SIP, period leaderboards, the rest of "Later".

## Asked 23 December 2026
- "How to play" page, English and Hindi: built; Hindi wording unchecked.
- Mission and story for marketing and polish: first draft in [vision.md](vision.md).
- Sign-in without email or invite code: built (name + PIN); not yet tried on the real Supabase project.

## Ready to re-invite cousins (23 December 2026)
- Done: Buy / Sell opens for a player with no orders; the order message sits by the button
  and gives the fill date; sign-in asks for the name in English letters. New Hindi wording unchecked.
- Done: pending orders show the fill day, when to check and the cancel deadline, using the
  NSE holidays in `js/config.js` (up to the end of 2027). **Owner:** run `supabase-holidays.sql`.
- "How to play" is text only for now; the screenshots in `img/` are not committed. Later idea: meme and
  GIF reactions with family in-jokes (needs media collected first).
- Merged: buy by type, name, then rupee amount; whole-rupee totals; empty
  asset classes hidden; holdings first.
- Merged: tap-your-initials sign-in (not tried on the real Supabase project).
- Merged: asset-class icons and colours, animated
  sign-in tiles.
- Sign-in shows shuffled roasts per player (`ROASTS` in `js/i18n.js`).
- Agreed: after the family is invited, add nothing new for a week. **Not yet tried:** sign-in and a buy on
  the real setup.
- Test before inviting: one person new to it signs in on their own phone and places a buy without help.

## Open questions
- Keep the 7-day hold and charge estimates? (Built as proposed, never confirmed. 25% cap confirmed.)
- Files screen: delete, or bring back as "Backup"? (`showFiles` in `js/config.js`; see [later.md](later.md).)
- Check the Nifty 50 list and charge rates (written from memory) and spot-check prices against NSE,
  including Reliance 2 Nov 2026 and Trent 6 Oct 2026 (large one-day jumps).

## Decisions made
- Hindi is the default language; a player's own choice of English is remembered.
- Kite CLI will not be used for this project.
- Fills at the day's close; 15:30 IST cutoff. Starting cash ₹1,00,00,000 (1 crore).
- A buy that breaks cash or the cap at the close is rejected whole; before that, warn but do not block.
- "Cash" shows real cash; pending buys reduce only "Available to invest".
- Others see totals and the split by class; pending orders stay private until filled.
- Supabase sign-in with name + 6-digit PIN; no email or invite code; public sign-up off.
- Options phase dropped: it works against the slow approach.
- Stored prices are never overwritten.

## Later (roadmap)
- Phase 2: mutual funds (AMFI daily NAV, optional SIP).
- Phase 3: weekly/monthly/all-time boards, season resets, volatility, return vs Nifty 50.
- Phase 4: replay mode. Phase 5: behaviour report card (churn, concentration, holding time).
- Phase 6: install as app, notifications, chat, challenges, rebuy rule.
- Out of scope: live ticker, options (buying or selling), futures, margin, paid data, real money or broker links.

## Known gaps
- Missing closes: orders wait up to 5 trading days (`maxWaitDays`). A close arriving later than that
  can still move a fill, and a late close for another holding can shift past drawdown slightly.
- Splits, bonuses, dividends, demergers and symbol renames are not handled.
- Local mode runs on trust (device clock, editable files).
- Yahoo's source is unofficial and can publish a day's close many hours late.
