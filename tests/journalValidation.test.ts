import { describe, expect, it } from 'vitest'
import { initialData, type CoffeeBean } from '../src/model'
import { isAppData } from '../functions/api/journalValidation'

const validBean: CoffeeBean = {
  id: 'bean-1',
  name: 'Washed Colombia',
  roaster: 'Roaster',
  country: 'Colombia',
  region: 'Huila',
  process: 'Washed',
  varietals: ['Caturra'],
  notes: ['Citrus'],
  farm: '',
  remarks: '',
  price: 25,
  weightG: 250,
  remainingG: 250,
  finished: false,
  storage: 'Airtight canister',
  roastedAt: '2026-12-01',
  color: 'green',
}

describe('isAppData', () => {
  it('accepts empty journals and valid coffee bag records', () => {
    expect(isAppData(initialData())).toBe(true)
    expect(isAppData({ ...initialData(), beans: [validBean] })).toBe(true)
  })

  it.each([
    ['beans', [null]],
    ['waters', [null]],
    ['recipes', [null]],
    ['equipment', [null]],
    ['profiles', [null]],
    ['brews', [null]],
  ] as const)('rejects non-record entries in %s', (collection, entries) => {
    expect(isAppData({ ...initialData(), [collection]: entries })).toBe(false)
  })

  it('rejects coffee bag records missing required collection fields', () => {
    const { notes: _notes, ...incompleteBean } = validBean
    expect(isAppData({ ...initialData(), beans: [incompleteBean] })).toBe(false)
  })
})
