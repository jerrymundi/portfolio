# Daily price update

`scripts/fetch_prices.py` appends closes for every stock in `data/symbols.json` (plus Nifty 50)
to `data/prices.json`. Run it by hand with `python3 scripts/fetch_prices.py`.

**Status:** first real fetch worked on 23 Dec 2026 IST (50 stocks and the index). At 02:43 IST the
close for 22 Dec was still empty, so the source can lag by many hours. Orders wait until it arrives.

Mutual fund NAVs come from api.mfapi.in (a free republisher of AMFI data), for symbols like
`MF120716` (the AMFI scheme code) in `symbols.json`. A fund or bitcoin that fails shows a warning on
the run and does not hold back the other prices.

## Behaviour
- Today's price is ignored until 16:00 IST.
- Stored dates are never overwritten (the source rescales history after splits).
  To correct a wrong close, edit `prices.json` by hand. This changes anyone's fills on that date.
- If any stock fails, nothing is written and the script exits non-zero.
- Each run looks back 3 months, so missed days are filled in, as long as the gap is shorter than that.

## Automate with GitHub Actions
`.github/workflows/pages.yml` fetches prices on a schedule (or **Actions > Run workflow**), commits
them and publishes the site in the same run. A push publishes without fetching.

Check after the first run:
- **Does the source answer from GitHub's servers?** Unofficial endpoints often rate-limit cloud IPs.
- Scheduled runs can start late, and GitHub disables schedules in repos with no activity for 60 days.

## Source
Yahoo's chart endpoint is unofficial and can change or block without notice. Spot-check a few
closes against NSE. NSE bhavcopy is the official alternative: write another
`fetch_*(ticker) -> {date: close}` function and pass it to `update()`.

## Index changes
Edit `data/symbols.json` when Nifty 50 changes. Stocks already in `prices.json` keep updating so
holders can still sell. Renames, delistings, splits, bonuses and demergers are not handled.
