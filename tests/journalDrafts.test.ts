import { describe, expect, it } from 'vitest'
import { readDrafts, writeDraft } from '../src/journalDrafts'
import { initialData } from '../src/model'

function memoryStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() { return entries.size },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => { entries.delete(key) },
    setItem: (key, value) => { entries.set(key, value) },
  }
}

describe('journal recovery copies', () => {
  it('keeps separate account and tab copies, with their original cloud versions', () => {
    const storage = memoryStorage()
    const first = { key: 'coflog.pending.user-one.first', data: initialData(), version: 5, savedAt: 1 }
    const second = { key: 'coflog.pending.user-one.second', data: { ...initialData(), waters: [{ id: 'w', name: 'Water' }] }, version: null, savedAt: 2 }
    const other = { key: 'coflog.pending.user-two.first', data: initialData(), version: 7, savedAt: 3 }
    writeDraft(storage, first)
    writeDraft(storage, second)
    writeDraft(storage, other)
    expect(readDrafts(storage, 'user-one')).toEqual([second, first])
    expect(readDrafts(storage, 'user-two')).toEqual([other])
  })

  it('reports an unreadable copy without deleting it', () => {
    const storage = memoryStorage()
    storage.setItem('coflog.pending.user.bad', '{"data":null}')
    expect(() => readDrafts(storage, 'user')).toThrow('could not be read')
    expect(storage.getItem('coflog.pending.user.bad')).toBe('{"data":null}')
  })
})
