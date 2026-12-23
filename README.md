# Jerrymundi

Family paper-trading game: ₹1,00,00,000 (1 crore) pretend money, Nifty 50 stocks, 30 equity mutual funds, a gold ETF and bitcoin, end-of-day prices.
Where things stand: [docs/STATUS.md](docs/STATUS.md).

Static site: no build step, no packages. Mobile-first, in English and Hindi (text is in `js/i18n.js`).

## Run locally
    python3 -m http.server 8000      # from this folder, then open http://localhost:8000

With made-up prices for testing:

    python3 scripts/make_sample_prices.py
    # open http://localhost:8000/?sample=1  (works on localhost only)

Sample prices run 60 days into the future so that holds can be tested: a new order fills at once.

Sample mode saves its players and orders separately from real mode.

## Test
    node --test tests/*.test.js
    python3 -m unittest discover tests

## Invite code
The default is `jerry-family`. Change it: pick a code, run the command below, and put the output in
`inviteHash` in `js/config.js`.

    python3 -c "import hashlib,getpass;print(hashlib.sha256(getpass.getpass('Code: ').encode()).hexdigest())"

In local mode this is a soft gate only. In the [shared game](docs/supabase.md) the code is set in the
database and checked there, and `inviteHash` is not used.

## Deploy to GitHub Pages
This folder is the repository; `.gitignore` keeps local files out. Push to `main`, set
**Settings > Pages > Source** to **GitHub Actions**, and the workflow in `.github/workflows/pages.yml`
publishes the site. It also fetches prices daily: see [docs/price-updates.md](docs/price-updates.md).

The workflow commits `data/prices.json`, so run `git pull --rebase` before you push.

## Game rules
- Orders fill at the close of the first trading day on or after the order date
  (after 15:30 IST, the next day). If a stock's close for that day is missing, the order waits
  up to 5 trading days for it, then takes the next close. Pending orders can be cancelled until 15:30 IST that day.
- Bitcoin is bought by rupee amount and sold in fractions. Its daily close is BTC/USD times USD/INR at
  the end of the UTC day (05:30 IST next morning), weekends included, with a 1% charge each way.
- Mutual funds (direct growth) are bought by rupee amount at that day's NAV and held in units. Stamp
  duty and STT are estimated; exit loads are ignored.
- Shares must be held 7 days before selling, oldest first.
- A buy cannot take any one holding (a stock, the gold ETF or bitcoin) above 25% of the portfolio. There are no
  limits per asset class.
- Others see your totals and split by asset class, not your holdings or trades (hidden on screen only).
- "Available to invest" is cash minus pending buys at the last close, with charges. It is an estimate.
- A buy that fails on cash or a limit at the closing price is rejected whole.
- Charges are estimates. Limits and rates are in `js/config.js`. Changing them recalculates past trades.

## Limitations
- Each device has its own data until you set up the [shared game](docs/supabase.md).
- Export/import screens are hidden: see [docs/later.md](docs/later.md).
- Local mode is an honour system: device clocks and player files can be edited.
- Splits, bonuses, dividends and demergers are not handled.
- Players who join later are ranked on total return against earlier players.
