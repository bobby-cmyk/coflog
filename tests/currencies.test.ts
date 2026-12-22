import { describe, expect, it, vi } from 'vitest'
import { getCurrencyOptions } from '../src/currencies'

describe('currency options', () => {
  it('includes additional currencies and preserves the current currency', () => {
    const options = getCurrencyOptions('XTS')
    expect(options.some(({ code }) => code === 'MYR')).toBe(true)
    expect(options.some(({ code }) => code === 'XTS')).toBe(true)
  })

  it('includes currency names on browsers without currency enumeration or display names', () => {
    vi.stubGlobal('Intl', {})
    try {
      const options = getCurrencyOptions('SGD')
      expect(options).toContainEqual({ code: 'SGD', name: 'Singapore Dollar' })
      expect(options).toContainEqual({ code: 'MYR', name: 'Malaysian Ringgit' })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
