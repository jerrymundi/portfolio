export const CONFIG = {
  startingCash: 10000000, // ₹1 crore
  // SHA-256 of the invite code (default "jerry-family", change it: see README).
  inviteHash: '420531f72bb7f7b5e285ffa1979c13f7bbc8f5b642f95f0462de61074efcf4e2',
  // Shared game: fill both in (docs/supabase.md). Empty = each device on its own.
  // Use the publishable/anon key only, never a secret or service_role key.
  supabase: { url: 'https://napydawmewbpaevkznyl.supabase.co', anonKey: 'sb_publishable_YbFNYBir3ZQ6_ql795LZmA_LdK4m4YV' },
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
