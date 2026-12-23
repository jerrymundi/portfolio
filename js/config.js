export const CONFIG = {
  startingCash: 10000000, // ₹1 crore
  // Shared game: fill both in (docs/supabase.md). Empty = each device on its own.
  // Use the publishable/anon key only, never a secret or service_role key.
  supabase: { url: 'https://napydawmewbpaevkznyl.supabase.co', anonKey: 'sb_publishable_YbFNYBir3ZQ6_ql795LZmA_LdK4m4YV' },
  // NSE weekday holidays, used only to tell players when an order should fill. 2027 is from NSE circular
  // CMTR/78111 (22 Dec 2026). Add each new year here and in the database (docs/supabase-holidays.sql).
  holidays: [
    '2026-12-25', '2027-01-26', '2027-03-10', '2027-03-22', '2027-03-26', '2027-04-14',
    '2027-04-15', '2027-04-19', '2027-05-17', '2027-06-16', '2027-10-29',
  ],
  // Sign-in tiles for the shared game: each must match a login name@example.com (docs/supabase.md).
  // This file is public, so initials or nicknames only.
  players: ['du', 'jp', 'bt', 'mp'],
  showFiles: false, // export/import screens, hidden for now (docs/later.md)
  minHoldDays: 7,
  maxWaitDays: 5, // trading days an order waits for a missing close before using the next one
  maxStockWeight: 0.25, // the most any one holding (stock, fund, gold ETF, bitcoin) can be, checked on buys
  // Asset classes. Symbols like MF123456 (AMFI scheme code) are mutual funds.
  classes: ['stocks', 'mf', 'gold', 'bitcoin'],
  assetClass: { GOLDBEES: 'gold', BTC: 'bitcoin' }, // any symbol not listed is a stock
  dailyClasses: ['bitcoin'], // priced every day, weekends included
  amountClasses: ['mf', 'bitcoin'], // bought by rupee amount, held and sold in fractions
  // Delivery-trade charges. An ESTIMATE: check current rates before relying on them.
  charges: {
    stt: 0.001,           // both sides
    exchange: 0.0000297,  // NSE transaction charge, both sides
    sebi: 0.000001,       // both sides
    stampBuy: 0.00015,    // buy only
    gst: 0.18,            // on exchange + SEBI (+ DP)
    dpSell: 13,           // rupees per stock per sell day, before GST
  },
  // Where a class differs from the rates above (also estimates).
  classCharges: {
    gold: { stt: 0 },
    // Stamp duty on buying, STT on selling equity funds. Exit loads are not modelled.
    mf: { stt: 0, sttSell: 0.00001, exchange: 0, sebi: 0, dpSell: 0, stampBuy: 0.00005 },
    // One flat conversion fee each way, in place of the stock charges.
    bitcoin: { stt: 0, exchange: 0, sebi: 0, stampBuy: 0, dpSell: 0, conversion: 0.01 },
  },
};
