import { describe, expect, it } from 'vitest'
import { initialData, type Brew, type CoffeeBean } from '../src/model'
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

const brewWithOptionalNotes: Brew = {
  id: 'brew-1',
  brewedAt: '2026-12-01',
  beanId: 'bean-1',
  waterId: 'water-1',
  recipeId: 'recipe-1',
  profileId: 'profile-1',
  beansG: 15,
  waterG: 250,
  temperatureC: 92,
  drawdownSeconds: 180,
  grindSize: null,
  notes: [],
  comments: '',
  rating: 4,
  nextSteps: '',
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

  it('accepts brews with blank optional comments and next steps', () => {
    expect(isAppData({ ...initialData(), brews: [brewWithOptionalNotes] })).toBe(true)
  })

  it('accepts brews without a drawdown time', () => {
    expect(isAppData({
      ...initialData(),
      brews: [{ ...brewWithOptionalNotes, drawdownSeconds: null }],
    })).toBe(true)
  })

  it('accepts legacy and retired gear, but rejects invalid retirement values', () => {
    const gear = { id: 'grinder', type: 'Grinder', name: 'Grinder' }
    expect(isAppData({ ...initialData(), equipment: [gear] })).toBe(true)
    expect(isAppData({ ...initialData(), equipment: [{ ...gear, retired: true }] })).toBe(true)
    expect(isAppData({ ...initialData(), equipment: [{ ...gear, retired: 'true' }] })).toBe(false)
  })
})
