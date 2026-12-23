# Decide later

## Files screen (export/import): hidden 23 Dec 2026
Found confusing. The code is kept; `showFiles: true` in `js/config.js` brings it back.
While hidden there is no way to back up a player or move one to another device.
Once a shared backend exists, decide whether to delete it or keep it as "Backup".

## Bitcoin as a 24x7 market (TODO, asked 23 Dec 2026)
Today it fills at one daily close. Wanted: fill at the price when the order is placed, any time.
- The server must capture that price (database function or edge function); a browser could fake it.
- BTC/USD and USD/INR from several sources with fallback (e.g. CoinGecko, Binance).
- Engine: an order carrying its own price fills at once; the daily close stays for valuation.
