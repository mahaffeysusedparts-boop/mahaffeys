const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** USD with the sign before the dollar sign, for example -$832.86. */
export function formatUsd(value: number): string {
  const amount = Number.isFinite(value) ? value : 0;
  return usd.format(amount);
}

export function moneyTone(value: number, otherwise = ""): string {
  return value < 0 ? "text-red-400" : otherwise;
}
