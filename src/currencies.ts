const fallbackCurrencies: Record<string, string> = {
  AED: 'UAE Dirham', ARS: 'Argentine Peso', AUD: 'Australian Dollar', BDT: 'Bangladeshi Taka',
  BHD: 'Bahraini Dinar', BRL: 'Brazilian Real', CAD: 'Canadian Dollar', CHF: 'Swiss Franc',
  CLP: 'Chilean Peso', CNY: 'Chinese Yuan', COP: 'Colombian Peso', CZK: 'Czech Koruna',
  DKK: 'Danish Krone', EGP: 'Egyptian Pound', EUR: 'Euro', GBP: 'British Pound',
  HKD: 'Hong Kong Dollar', HUF: 'Hungarian Forint', IDR: 'Indonesian Rupiah', ILS: 'Israeli New Shekel',
  INR: 'Indian Rupee', ISK: 'Icelandic Króna', JPY: 'Japanese Yen', KES: 'Kenyan Shilling',
  KRW: 'South Korean Won', KWD: 'Kuwaiti Dinar', LKR: 'Sri Lankan Rupee', MAD: 'Moroccan Dirham',
  MXN: 'Mexican Peso', MYR: 'Malaysian Ringgit', NGN: 'Nigerian Naira', NOK: 'Norwegian Krone',
  NPR: 'Nepalese Rupee', NZD: 'New Zealand Dollar', PHP: 'Philippine Peso', PKR: 'Pakistani Rupee',
  PLN: 'Polish Zloty', QAR: 'Qatari Riyal', RON: 'Romanian Leu', SAR: 'Saudi Riyal',
  SEK: 'Swedish Krona', SGD: 'Singapore Dollar', THB: 'Thai Baht', TRY: 'Turkish Lira',
  TWD: 'New Taiwan Dollar', UAH: 'Ukrainian Hryvnia', USD: 'US Dollar', VND: 'Vietnamese Dong',
  ZAR: 'South African Rand',
}

export type CurrencyOption = { code: string; name: string }

export function getCurrencyOptions(currentCurrency: string): CurrencyOption[] {
  const codes = typeof Intl.supportedValuesOf === 'function' && typeof Intl.DisplayNames === 'function'
    ? Intl.supportedValuesOf('currency')
    : Object.keys(fallbackCurrencies)
  const names = typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'currency' })
    : null
  return [...new Set([...codes, currentCurrency])]
    .sort()
    .map((code) => ({ code, name: names?.of(code) ?? fallbackCurrencies[code] ?? code }))
}
