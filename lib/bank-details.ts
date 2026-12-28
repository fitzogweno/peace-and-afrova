// Where guests send money. One place, used by the payment panel and the reminder emails.
export const BANK = {
  bank: 'Mauritius Commercial Bank (MCB)',
  accountName: 'Peace and Afrova Group Company Ltd',
  accountNo: '000456908943',
  swift: 'MCBLMUMU',
  accountCurrency: 'USD',
} as const

export type PayType = 'Deposit' | 'Balance'
/** One reference per payment, so every bank statement line says exactly what it is for. */
export const payRef = (bookingRef: string, type: PayType) => `${bookingRef}-${type === 'Deposit' ? 'DEP' : 'BAL'}`
