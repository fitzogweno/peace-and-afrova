// Quote amounts are stored in MUR. The builder stores exchange_rate as MUR -> foreign (for example 0.021 for USD), so we multiply.
// Older quotes stored foreign -> MUR (above 1 for USD, EUR, GBP): those are divided. Without a usable rate we show MUR rather than a wrong figure.
export function formatQuoteMoney(amountInMUR: number, currency?: string | null, rate?: number | null): string {
  const curr = currency || 'MUR'
  if (curr === 'MUR' || !rate || rate <= 0) return `Rs ${Math.round(amountInMUR).toLocaleString('en-US')}`
  const legacy = ['USD', 'EUR', 'GBP'].includes(curr) && rate > 1
  const converted = legacy ? amountInMUR / rate : amountInMUR * rate
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: curr, maximumFractionDigits: 0 }).format(converted)
}
