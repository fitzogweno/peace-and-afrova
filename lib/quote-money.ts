// Quote amounts are stored in MUR. The builder stores exchange_rate as MUR -> foreign (for example 0.021 for USD), so we multiply.
// Older quotes stored foreign -> MUR (above 1 for USD, EUR, GBP): those are divided. Without a usable rate we show MUR rather than a wrong figure.
/** The number behind the display: the amount in the quote's currency (MUR when there is no usable rate). */
export function toQuoteCurrency(amountInMUR: number, currency?: string | null, rate?: number | null): { amount: number; currency: string } {
  const curr = currency || 'MUR'
  if (curr === 'MUR' || !rate || rate <= 0) return { amount: amountInMUR, currency: 'MUR' }
  const legacy = ['USD', 'EUR', 'GBP'].includes(curr) && rate > 1
  return { amount: legacy ? amountInMUR / rate : amountInMUR * rate, currency: curr }
}

/** Formats an amount that is already in `currency` (not MUR-converted). */
export function formatMoney(amount: number, currency: string, decimals = 2): string {
  if (currency === 'MUR') return `Rs ${amount.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount)
}

export function formatQuoteMoney(amountInMUR: number, currency?: string | null, rate?: number | null, decimals = 0): string {
  const q = toQuoteCurrency(amountInMUR, currency, rate)
  return formatMoney(q.amount, q.currency, q.currency === 'MUR' ? 0 : decimals)
}
