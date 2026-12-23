const round2 = (x) => Math.round(x * 100) / 100;

/** Estimated delivery charges in rupees. `dp` applies the per-stock sell-day DP fee. */
export function charges(side, value, rates, { dp = side === 'sell' } = {}) {
  const exchange = value * rates.exchange;
  const sebi = value * rates.sebi;
  const dpFee = dp ? rates.dpSell : 0;
  const stamp = side === 'buy' ? value * rates.stampBuy : 0;
  return round2(value * (rates.stt + (side === 'sell' ? rates.sttSell ?? 0 : 0)) + exchange + sebi + stamp + dpFee + value * (rates.conversion ?? 0) + rates.gst * (exchange + sebi + dpFee));
}
