import { describe, expect, it } from 'vitest'
import { initialData, type Brew, type CoffeeBean } from '../src/model'
import { onRequest } from '../functions/api/[[path]]'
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

  it('allows missing coffee bag price and inventory while keeping known weights consistent', () => {
    const { price: _price, weightG: _weightG, remainingG: _remainingG, ...sample } = validBean
    expect(isAppData({ ...initialData(), beans: [sample] })).toBe(true)
    expect(isAppData({ ...initialData(), beans: [{ ...sample, price: 0 }] })).toBe(true)
    expect(isAppData({ ...initialData(), beans: [{ ...sample, weightG: 10, remainingG: 10 }] })).toBe(true)
    expect(isAppData({ ...initialData(), beans: [{ ...sample, weightG: 10 }] })).toBe(false)
    expect(isAppData({ ...initialData(), beans: [{ ...sample, remainingG: 10 }] })).toBe(false)
    expect(isAppData({ ...initialData(), beans: [{ ...sample, price: '25' }] })).toBe(false)
    expect(isAppData({ ...initialData(), beans: [{ ...sample, weightG: null }] })).toBe(false)
  })

  describe('create-only journal saves', () => {
    it('creates a missing journal without overwriting an existing one', async () => {
      let storedJournal: string | null = null
      let version: number | null = null
      const db = {
        prepare(query: string) {
          let values: (string | number | null)[] = []
          return {
            bind(...args: (string | number | null)[]) {
              values = args
              return this
            },
            async first<T>(): Promise<T | null> {
              if (query.includes('FROM sessions')) return { id: 'user', email: 'test@example.com' } as T
              if (query.includes('FROM journals')) return (storedJournal ? { data_json: storedJournal, updated_at: version } : null) as T | null
              throw new Error(`Unexpected query: ${query}`)
            },
            async run() {
              if (query.includes('INSERT INTO journals')) {
                if (storedJournal !== null) return { success: true, meta: { changes: 0 } }
                storedJournal = String(values[1])
                version = Number(values[2])
              } else if (query.includes('UPDATE journals')) {
                if (storedJournal === null || values[3] !== version) return { success: true, meta: { changes: 0 } }
                storedJournal = String(values[0])
                version = Number(values[1])
              } else throw new Error(`Unexpected query: ${query}`)
              return { success: true, meta: { changes: 1 } }
            },
          }
        },
        async batch() {
          throw new Error('Unexpected batch')
        },
      }
      const save = (data: unknown, condition: Record<string, string>) => onRequest({
        request: new Request('https://coflog.example/api/journal', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Cookie': 'coflog_session=test',
            'Origin': 'https://coflog.example',
            ...condition,
          },
          body: JSON.stringify(data),
        }),
        env: { DB: db, APP_ORIGIN: 'https://coflog.example' },
      })
      const original = { ...initialData(), waters: [{ id: 'water', name: 'Existing water', description: 'Low mineral content' }] }
      const replacement = initialData()

      const missing = await onRequest({
        request: new Request('https://coflog.example/api/journal', { headers: { Cookie: 'coflog_session=test' } }),
        env: { DB: db, APP_ORIGIN: 'https://coflog.example' },
      })
      expect(await missing.json()).toEqual({ data: null, version: null })
      expect((await save(original, { 'If-Match': '1' })).status).toBe(412)
      const created = await save(original, { 'If-None-Match': '*' })
      expect(created.status).toBe(200)
      const originalVersion = (await created.json() as { version: number }).version
      expect((await save(replacement, { 'If-None-Match': '*' })).status).toBe(412)
      expect(JSON.parse(String(storedJournal))).toEqual(original)
      expect((await save(replacement, {})).status).toBe(428)
      expect((await save(replacement, { 'If-Match': 'not-a-version' })).status).toBe(428)
      const updated = await save(replacement, { 'If-Match': String(originalVersion) })
      expect(updated.status).toBe(200)
      expect((await updated.json() as { version: number }).version).toBeGreaterThan(originalVersion)
      expect(JSON.parse(String(storedJournal))).toEqual(replacement)
      expect((await save(original, { 'If-Match': String(originalVersion) })).status).toBe(412)
      expect(JSON.parse(String(storedJournal))).toEqual(replacement)
      const read = await onRequest({
        request: new Request('https://coflog.example/api/journal', { headers: { Cookie: 'coflog_session=test' } }),
        env: { DB: db, APP_ORIGIN: 'https://coflog.example' },
      })
      expect(await read.json()).toEqual({ data: replacement, version })
    })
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

  it('accepts unrated brews and any number of main tasting notes', () => {
    for (const notes of [[], ['Main Tastes: Sweet'], ['Main Tastes: Sweet', 'Main Tastes: Bitter', 'Main Tastes: Umami']]) {
      expect(isAppData({ ...initialData(), brews: [{ ...brewWithOptionalNotes, rating: 0, notes }] })).toBe(true)
    }
  })

  it('accepts water with or without a description, and rejects invalid descriptions', () => {
    const water = { id: 'water', name: 'Filtered water' }
    expect(isAppData({ ...initialData(), waters: [water] })).toBe(true)
    expect(isAppData({ ...initialData(), waters: [{ ...water, description: 'Filtered\nLow mineral content' }] })).toBe(true)
    expect(isAppData({ ...initialData(), waters: [{ ...water, description: 123 }] })).toBe(false)
  })

  it('accepts optional tasting detail and scores, and rejects out-of-range values', () => {
    const check = (extra: object) => isAppData({ ...initialData(), brews: [{ ...brewWithOptionalNotes, ...extra }] })
    expect(check({ score: 0, tasting: {} })).toBe(true)
    expect(check({ score: 7.5, tasting: { fragrance: { intensity: 1, quality: 5, note: 'Cocoa' }, body: { quality: 3 } } })).toBe(true)
    for (const score of [-1, 10.5, 7.2, '7', null]) expect(check({ score })).toBe(false)
    for (const body of [{ intensity: 0 }, { quality: 6 }, { quality: 2.5 }, { note: 1 }, null]) {
      expect(check({ tasting: { body } })).toBe(false)
    }
    expect(check({ tasting: [] })).toBe(false)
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
