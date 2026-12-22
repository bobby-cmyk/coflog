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

  describe('create-only journal saves', () => {
    it('creates a missing journal without overwriting an existing one', async () => {
      let storedJournal: string | null = null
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
              if (query.includes('FROM journals')) return (storedJournal ? { data_json: storedJournal } : null) as T | null
              throw new Error(`Unexpected query: ${query}`)
            },
            async run() {
              if (!query.includes('INSERT INTO journals')) throw new Error(`Unexpected query: ${query}`)
              if (query.includes('DO NOTHING') && storedJournal !== null) return { success: true, meta: { changes: 0 } }
              storedJournal = String(values[1])
              return { success: true, meta: { changes: 1 } }
            },
          }
        },
        async batch() {
          throw new Error('Unexpected batch')
        },
      }
      const save = (data: unknown, createOnly: boolean) => onRequest({
        request: new Request('https://coflog.example/api/journal', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Cookie': 'coflog_session=test',
            'Origin': 'https://coflog.example',
            ...(createOnly ? { 'If-None-Match': '*' } : {}),
          },
          body: JSON.stringify(data),
        }),
        env: { DB: db, APP_ORIGIN: 'https://coflog.example' },
      })
      const original = { ...initialData(), waters: [{ id: 'water', name: 'Existing water' }] }
      const replacement = initialData()

      expect((await save(original, true)).status).toBe(200)
      expect((await save(replacement, true)).status).toBe(412)
      expect(JSON.parse(String(storedJournal))).toEqual(original)
      expect((await save(replacement, false)).status).toBe(200)
      expect(JSON.parse(String(storedJournal))).toEqual(replacement)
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
